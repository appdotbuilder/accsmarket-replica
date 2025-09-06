import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable, ordersTable, orderItemsTable, transactionsTable } from '../db/schema';
import { processPayment } from '../handlers/process_payment';
import { eq } from 'drizzle-orm';

// Simple encryption function for test data (matches decryption in handler)
function simpleEncrypt(data: string): string {
  return Buffer.from(data, 'utf8').toString('base64');
}

describe('processPayment', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should process payment for single item order', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hash123',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hash456',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const buyer = buyerResult[0];
    const seller = sellerResult[0];

    // Create test listing
    const listingResult = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Instagram Account',
        description: 'Premium account',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: simpleEncrypt('username:password123'),
        status: 'available',
        account_age_months: 12
      })
      .returning()
      .execute();

    const listing = listingResult[0];

    // Create test order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '99.99',
        status: 'pending'
      })
      .returning()
      .execute();

    const order = orderResult[0];

    // Create order item
    await db.insert(orderItemsTable)
      .values({
        order_id: order.id,
        listing_id: listing.id,
        price: '99.99'
      })
      .execute();

    // Process payment
    const result = await processPayment(order.id);

    // Verify order details
    expect(result.id).toBe(order.id);
    expect(result.buyer_id).toBe(buyer.id);
    expect(result.total_amount).toBe(99.99);
    expect(result.status).toBe('paid');
    expect(result.items).toHaveLength(1);

    // Verify item details
    const item = result.items[0];
    expect(item.listing_id).toBe(listing.id);
    expect(item.price).toBe(99.99);
    expect(item.delivered_credentials).toBe('username:password123');
    expect(item.listing.status).toBe('sold');
    expect(item.listing.title).toBe('Instagram Account');

    // Verify database state - order status updated
    const updatedOrders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, order.id))
      .execute();

    expect(updatedOrders[0].status).toBe('paid');

    // Verify listing marked as sold
    const updatedListings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id))
      .execute();

    expect(updatedListings[0].status).toBe('sold');

    // Verify escrow transaction created
    const transactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, order.id))
      .execute();

    expect(transactions).toHaveLength(1);
    expect(transactions[0].seller_id).toBe(seller.id);
    expect(parseFloat(transactions[0].amount)).toBe(99.99);
    expect(transactions[0].status).toBe('held');
  });

  it('should process payment for multi-item order from same seller', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hash123',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hash456',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const buyer = buyerResult[0];
    const seller = sellerResult[0];

    // Create multiple listings
    const listing1Result = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Instagram Account 1',
        description: 'Premium account 1',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: simpleEncrypt('user1:pass1'),
        status: 'available'
      })
      .returning()
      .execute();

    const listing2Result = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Facebook Account',
        description: 'Business account',
        category: 'facebook',
        price: '149.99',
        encrypted_credentials: simpleEncrypt('user2:pass2'),
        status: 'available'
      })
      .returning()
      .execute();

    const listing1 = listing1Result[0];
    const listing2 = listing2Result[0];

    // Create test order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '249.98',
        status: 'pending'
      })
      .returning()
      .execute();

    const order = orderResult[0];

    // Create order items
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: order.id,
          listing_id: listing1.id,
          price: '99.99'
        },
        {
          order_id: order.id,
          listing_id: listing2.id,
          price: '149.99'
        }
      ])
      .execute();

    // Process payment
    const result = await processPayment(order.id);

    // Verify order details
    expect(result.status).toBe('paid');
    expect(result.items).toHaveLength(2);
    expect(result.total_amount).toBe(249.98);

    // Verify both items processed
    const credentials = result.items.map(item => item.delivered_credentials);
    expect(credentials).toContain('user1:pass1');
    expect(credentials).toContain('user2:pass2');

    // Verify single transaction for same seller (amounts combined)
    const transactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, order.id))
      .execute();

    expect(transactions).toHaveLength(1);
    expect(parseFloat(transactions[0].amount)).toBe(249.98);
    expect(transactions[0].seller_id).toBe(seller.id);
  });

  it('should process payment for multi-seller order', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hash123',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const seller1Result = await db.insert(usersTable)
      .values({
        email: 'seller1@test.com',
        password_hash: 'hash456',
        role: 'seller',
        full_name: 'Test Seller 1'
      })
      .returning()
      .execute();

    const seller2Result = await db.insert(usersTable)
      .values({
        email: 'seller2@test.com',
        password_hash: 'hash789',
        role: 'seller',
        full_name: 'Test Seller 2'
      })
      .returning()
      .execute();

    const buyer = buyerResult[0];
    const seller1 = seller1Result[0];
    const seller2 = seller2Result[0];

    // Create listings from different sellers
    const listing1Result = await db.insert(listingsTable)
      .values({
        seller_id: seller1.id,
        title: 'Instagram Account',
        description: 'Premium account',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: simpleEncrypt('insta:pass123'),
        status: 'available'
      })
      .returning()
      .execute();

    const listing2Result = await db.insert(listingsTable)
      .values({
        seller_id: seller2.id,
        title: 'Gaming Account',
        description: 'Epic account',
        category: 'gaming',
        price: '199.99',
        encrypted_credentials: simpleEncrypt('gamer:pass456'),
        status: 'available'
      })
      .returning()
      .execute();

    const listing1 = listing1Result[0];
    const listing2 = listing2Result[0];

    // Create test order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '299.98',
        status: 'pending'
      })
      .returning()
      .execute();

    const order = orderResult[0];

    // Create order items
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: order.id,
          listing_id: listing1.id,
          price: '99.99'
        },
        {
          order_id: order.id,
          listing_id: listing2.id,
          price: '199.99'
        }
      ])
      .execute();

    // Process payment
    const result = await processPayment(order.id);

    // Verify order processed
    expect(result.status).toBe('paid');
    expect(result.items).toHaveLength(2);

    // Verify separate transactions for different sellers
    const transactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, order.id))
      .execute();

    expect(transactions).toHaveLength(2);

    const seller1Transaction = transactions.find(t => t.seller_id === seller1.id);
    const seller2Transaction = transactions.find(t => t.seller_id === seller2.id);

    expect(seller1Transaction).toBeDefined();
    expect(seller2Transaction).toBeDefined();
    expect(parseFloat(seller1Transaction!.amount)).toBe(99.99);
    expect(parseFloat(seller2Transaction!.amount)).toBe(199.99);
  });

  it('should fail when order not found', async () => {
    expect(processPayment(99999)).rejects.toThrow(/order not found/i);
  });

  it('should fail when order is not in pending status', async () => {
    // Create test user and order
    const buyerResult = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hash123',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerResult[0].id,
        total_amount: '99.99',
        status: 'completed' // Not pending
      })
      .returning()
      .execute();

    expect(processPayment(orderResult[0].id)).rejects.toThrow(/cannot process payment/i);
  });

  it('should fail when listing is no longer available', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hash123',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hash456',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const buyer = buyerResult[0];
    const seller = sellerResult[0];

    // Create sold listing
    const listingResult = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Instagram Account',
        description: 'Premium account',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: simpleEncrypt('username:password123'),
        status: 'sold' // Already sold
      })
      .returning()
      .execute();

    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '99.99',
        status: 'pending'
      })
      .returning()
      .execute();

    await db.insert(orderItemsTable)
      .values({
        order_id: orderResult[0].id,
        listing_id: listingResult[0].id,
        price: '99.99'
      })
      .execute();

    expect(processPayment(orderResult[0].id)).rejects.toThrow(/no longer available/i);
  });

  it('should fail when order has no items', async () => {
    // Create test user and empty order
    const buyerResult = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hash123',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerResult[0].id,
        total_amount: '0.00',
        status: 'pending'
      })
      .returning()
      .execute();

    expect(processPayment(orderResult[0].id)).rejects.toThrow(/no items found/i);
  });

  it('should verify credentials are properly decrypted', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hash123',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hash456',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const originalCredentials = 'special_username:complex_password_123!@#';

    // Create listing with encrypted credentials
    const listingResult = await db.insert(listingsTable)
      .values({
        seller_id: sellerResult[0].id,
        title: 'Test Account',
        description: 'Account for testing',
        category: 'twitter',
        price: '49.99',
        encrypted_credentials: simpleEncrypt(originalCredentials),
        status: 'available'
      })
      .returning()
      .execute();

    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerResult[0].id,
        total_amount: '49.99',
        status: 'pending'
      })
      .returning()
      .execute();

    await db.insert(orderItemsTable)
      .values({
        order_id: orderResult[0].id,
        listing_id: listingResult[0].id,
        price: '49.99'
      })
      .execute();

    // Process payment
    const result = await processPayment(orderResult[0].id);

    // Verify credentials were properly decrypted
    expect(result.items[0].delivered_credentials).toBe(originalCredentials);

    // Verify credentials stored in database
    const orderItems = await db.select()
      .from(orderItemsTable)
      .where(eq(orderItemsTable.order_id, orderResult[0].id))
      .execute();

    expect(orderItems[0].delivered_credentials).toBe(originalCredentials);
  });
});