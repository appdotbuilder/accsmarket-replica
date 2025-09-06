import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable, ordersTable, orderItemsTable, cartItemsTable, transactionsTable } from '../db/schema';
import { type CreateOrderInput } from '../schema';
import { createOrder } from '../handlers/create_order';
import { eq, and } from 'drizzle-orm';

describe('createOrder', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let buyerId: number;
  let sellerId: number;
  let otherSellerId: number;
  let listing1Id: number;
  let listing2Id: number;
  let unavailableListing: number;

  beforeEach(async () => {
    // Create test users
    const buyers = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hashedpassword',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();
    buyerId = buyers[0].id;

    const sellers = await db.insert(usersTable)
      .values([
        {
          email: 'seller1@test.com',
          password_hash: 'hashedpassword',
          role: 'seller',
          full_name: 'Test Seller 1'
        },
        {
          email: 'seller2@test.com',
          password_hash: 'hashedpassword',
          role: 'seller',
          full_name: 'Test Seller 2'
        }
      ])
      .returning()
      .execute();
    sellerId = sellers[0].id;
    otherSellerId = sellers[1].id;

    // Create test listings
    const listings = await db.insert(listingsTable)
      .values([
        {
          seller_id: sellerId,
          title: 'Instagram Account 1',
          description: 'Test account 1',
          category: 'instagram',
          price: '50.00',
          encrypted_credentials: 'encrypted_creds_1',
          status: 'available',
          account_age_months: 12
        },
        {
          seller_id: otherSellerId,
          title: 'Facebook Account',
          description: 'Test account 2',
          category: 'facebook',
          price: '75.50',
          encrypted_credentials: 'encrypted_creds_2',
          status: 'available',
          account_age_months: 6
        },
        {
          seller_id: sellerId,
          title: 'Sold Account',
          description: 'Already sold',
          category: 'twitter',
          price: '30.00',
          encrypted_credentials: 'encrypted_creds_3',
          status: 'sold'
        }
      ])
      .returning()
      .execute();
    listing1Id = listings[0].id;
    listing2Id = listings[1].id;
    unavailableListing = listings[2].id;

    // Add items to cart
    await db.insert(cartItemsTable)
      .values([
        { buyer_id: buyerId, listing_id: listing1Id },
        { buyer_id: buyerId, listing_id: listing2Id }
      ])
      .execute();
  });

  it('should create order with single listing', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [listing1Id]
    };

    const result = await createOrder(input);

    expect(result.buyer_id).toBe(buyerId);
    expect(result.total_amount).toBe(50.00);
    expect(result.status).toBe('pending');
    expect(result.items).toHaveLength(1);
    expect(result.items[0].listing_id).toBe(listing1Id);
    expect(result.items[0].price).toBe(50.00);
    expect(result.items[0].listing.title).toBe('Instagram Account 1');
    expect(result.id).toBeDefined();
    expect(result.created_at).toBeInstanceOf(Date);
  });

  it('should create order with multiple listings from different sellers', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [listing1Id, listing2Id]
    };

    const result = await createOrder(input);

    expect(result.buyer_id).toBe(buyerId);
    expect(result.total_amount).toBe(125.50); // 50.00 + 75.50
    expect(result.status).toBe('pending');
    expect(result.items).toHaveLength(2);
    
    const item1 = result.items.find(item => item.listing_id === listing1Id);
    const item2 = result.items.find(item => item.listing_id === listing2Id);
    
    expect(item1?.price).toBe(50.00);
    expect(item2?.price).toBe(75.50);
    expect(item1?.listing.title).toBe('Instagram Account 1');
    expect(item2?.listing.title).toBe('Facebook Account');
  });

  it('should save order to database correctly', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [listing1Id, listing2Id]
    };

    const result = await createOrder(input);

    // Check order was saved
    const orders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, result.id))
      .execute();

    expect(orders).toHaveLength(1);
    expect(orders[0].buyer_id).toBe(buyerId);
    expect(parseFloat(orders[0].total_amount)).toBe(125.50);
    expect(orders[0].status).toBe('pending');

    // Check order items were saved
    const orderItems = await db.select()
      .from(orderItemsTable)
      .where(eq(orderItemsTable.order_id, result.id))
      .execute();

    expect(orderItems).toHaveLength(2);
    orderItems.forEach(item => {
      expect([listing1Id, listing2Id]).toContain(item.listing_id);
      expect(item.delivered_credentials).toBeNull();
    });
  });

  it('should create escrow transactions for sellers', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [listing1Id, listing2Id]
    };

    const result = await createOrder(input);

    // Check transactions were created
    const transactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, result.id))
      .execute();

    expect(transactions).toHaveLength(2); // One for each seller

    const seller1Transaction = transactions.find(t => t.seller_id === sellerId);
    const seller2Transaction = transactions.find(t => t.seller_id === otherSellerId);

    expect(seller1Transaction).toBeDefined();
    expect(seller2Transaction).toBeDefined();
    expect(parseFloat(seller1Transaction!.amount)).toBe(50.00);
    expect(parseFloat(seller2Transaction!.amount)).toBe(75.50);
    expect(seller1Transaction!.status).toBe('held');
    expect(seller2Transaction!.status).toBe('held');
  });

  it('should remove items from cart after successful order creation', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [listing1Id, listing2Id]
    };

    // Verify cart items exist before order
    const cartItemsBefore = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.buyer_id, buyerId))
      .execute();
    
    expect(cartItemsBefore).toHaveLength(2);

    await createOrder(input);

    // Verify cart items were removed
    const cartItemsAfter = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.buyer_id, buyerId))
      .execute();

    expect(cartItemsAfter).toHaveLength(0);
  });

  it('should throw error for non-existent buyer', async () => {
    const input: CreateOrderInput = {
      buyer_id: 99999,
      listing_ids: [listing1Id]
    };

    await expect(createOrder(input)).rejects.toThrow(/buyer not found/i);
  });

  it('should throw error for empty listing array', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: []
    };

    // This should be caught by Zod validation, but if it passes through:
    await expect(createOrder(input)).rejects.toThrow(/no available listings/i);
  });

  it('should throw error for non-existent listings', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [99999]
    };

    await expect(createOrder(input)).rejects.toThrow(/no available listings/i);
  });

  it('should throw error for unavailable listings', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [unavailableListing]
    };

    await expect(createOrder(input)).rejects.toThrow(/no available listings/i);
  });

  it('should throw error for mix of available and unavailable listings', async () => {
    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [listing1Id, unavailableListing]
    };

    await expect(createOrder(input)).rejects.toThrow(/some listings are not available/i);
  });

  it('should throw error when buyer tries to purchase own listing', async () => {
    // Create a listing owned by the buyer
    const ownListing = await db.insert(listingsTable)
      .values({
        seller_id: buyerId,
        title: 'Own Listing',
        description: 'My own listing',
        category: 'gaming',
        price: '25.00',
        encrypted_credentials: 'own_creds',
        status: 'available'
      })
      .returning()
      .execute();

    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [ownListing[0].id]
    };

    await expect(createOrder(input)).rejects.toThrow(/cannot purchase your own listings/i);
  });

  it('should handle single seller with multiple listings correctly', async () => {
    // Create another listing from the same seller
    const anotherListing = await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'Another Instagram Account',
        description: 'Second account from same seller',
        category: 'instagram',
        price: '40.00',
        encrypted_credentials: 'encrypted_creds_4',
        status: 'available'
      })
      .returning()
      .execute();

    const input: CreateOrderInput = {
      buyer_id: buyerId,
      listing_ids: [listing1Id, anotherListing[0].id]
    };

    const result = await createOrder(input);

    expect(result.total_amount).toBe(90.00); // 50.00 + 40.00
    expect(result.items).toHaveLength(2);

    // Should create only one transaction for the seller (combined amount)
    const transactions = await db.select()
      .from(transactionsTable)
      .where(
        and(
          eq(transactionsTable.order_id, result.id),
          eq(transactionsTable.seller_id, sellerId)
        )
      )
      .execute();

    expect(transactions).toHaveLength(1);
    expect(parseFloat(transactions[0].amount)).toBe(90.00);
  });
});