import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable, ordersTable, orderItemsTable } from '../db/schema';
import { getAllOrders } from '../handlers/get_all_orders';
import { type RegisterUserInput, type CreateListingInput, type CreateOrderInput } from '../schema';

// Test data
const testBuyer: RegisterUserInput = {
  email: 'buyer@test.com',
  password: 'password123',
  role: 'buyer' as const,
  full_name: 'Test Buyer'
};

const testSeller: RegisterUserInput = {
  email: 'seller@test.com',
  password: 'password123',
  role: 'seller' as const,
  full_name: 'Test Seller'
};

describe('getAllOrders', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when no orders exist', async () => {
    const result = await getAllOrders();
    expect(result).toEqual([]);
  });

  it('should fetch all orders with items and listings', async () => {
    // Create test users
    const [buyer] = await db.insert(usersTable)
      .values({
        email: testBuyer.email,
        password_hash: 'hashed_password',
        role: testBuyer.role,
        full_name: testBuyer.full_name
      })
      .returning()
      .execute();

    const [seller] = await db.insert(usersTable)
      .values({
        email: testSeller.email,
        password_hash: 'hashed_password',
        role: testSeller.role,
        full_name: testSeller.full_name
      })
      .returning()
      .execute();

    // Create test listings
    const [listing1] = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Instagram Account 1',
        description: 'Premium Instagram account',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: 'encrypted_creds_1'
      })
      .returning()
      .execute();

    const [listing2] = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Facebook Page',
        description: 'Popular Facebook page',
        category: 'facebook',
        price: '149.99',
        encrypted_credentials: 'encrypted_creds_2'
      })
      .returning()
      .execute();

    // Create test orders
    const [order1] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '99.99',
        status: 'pending'
      })
      .returning()
      .execute();

    const [order2] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '249.98',
        status: 'completed'
      })
      .returning()
      .execute();

    // Create order items
    await db.insert(orderItemsTable)
      .values({
        order_id: order1.id,
        listing_id: listing1.id,
        price: '99.99'
      })
      .execute();

    await db.insert(orderItemsTable)
      .values([
        {
          order_id: order2.id,
          listing_id: listing1.id,
          price: '99.99'
        },
        {
          order_id: order2.id,
          listing_id: listing2.id,
          price: '149.99'
        }
      ])
      .execute();

    const result = await getAllOrders();

    // Should return 2 orders
    expect(result).toHaveLength(2);

    // Check first order (should be newest first)
    const firstOrder = result[0];
    expect(firstOrder.id).toEqual(order2.id);
    expect(firstOrder.buyer_id).toEqual(buyer.id);
    expect(typeof firstOrder.total_amount).toBe('number');
    expect(firstOrder.total_amount).toEqual(249.98);
    expect(firstOrder.status).toEqual('completed');
    expect(firstOrder.items).toHaveLength(2);

    // Check order items
    const item1 = firstOrder.items.find(item => item.listing.category === 'instagram');
    const item2 = firstOrder.items.find(item => item.listing.category === 'facebook');

    expect(item1).toBeDefined();
    expect(item1!.listing.title).toEqual('Instagram Account 1');
    expect(typeof item1!.price).toBe('number');
    expect(item1!.price).toEqual(99.99);
    expect(typeof item1!.listing.price).toBe('number');
    expect(item1!.listing.price).toEqual(99.99);

    expect(item2).toBeDefined();
    expect(item2!.listing.title).toEqual('Facebook Page');
    expect(typeof item2!.price).toBe('number');
    expect(item2!.price).toEqual(149.99);

    // Check second order
    const secondOrder = result[1];
    expect(secondOrder.id).toEqual(order1.id);
    expect(secondOrder.items).toHaveLength(1);
    expect(typeof secondOrder.total_amount).toBe('number');
    expect(secondOrder.total_amount).toEqual(99.99);
  });

  it('should return orders sorted by creation date descending', async () => {
    // Create test user
    const [buyer] = await db.insert(usersTable)
      .values({
        email: testBuyer.email,
        password_hash: 'hashed_password',
        role: testBuyer.role,
        full_name: testBuyer.full_name
      })
      .returning()
      .execute();

    const [seller] = await db.insert(usersTable)
      .values({
        email: testSeller.email,
        password_hash: 'hashed_password',
        role: testSeller.role,
        full_name: testSeller.full_name
      })
      .returning()
      .execute();

    // Create test listing
    const [listing] = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Test Listing',
        description: 'Test description',
        category: 'gaming',
        price: '50.00',
        encrypted_credentials: 'encrypted_creds'
      })
      .returning()
      .execute();

    // Create orders with slight delay to ensure different timestamps
    const [oldOrder] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '50.00',
        status: 'completed'
      })
      .returning()
      .execute();

    // Small delay to ensure different created_at timestamps
    await new Promise(resolve => setTimeout(resolve, 10));

    const [newOrder] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '50.00',
        status: 'pending'
      })
      .returning()
      .execute();

    // Create order items
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: oldOrder.id,
          listing_id: listing.id,
          price: '50.00'
        },
        {
          order_id: newOrder.id,
          listing_id: listing.id,
          price: '50.00'
        }
      ])
      .execute();

    const result = await getAllOrders();

    expect(result).toHaveLength(2);
    
    // Should be sorted by creation date descending (newest first)
    expect(result[0].id).toEqual(newOrder.id);
    expect(result[1].id).toEqual(oldOrder.id);
    expect(new Date(result[0].created_at).getTime()).toBeGreaterThan(
      new Date(result[1].created_at).getTime()
    );
  });

  it('should handle orders with different statuses', async () => {
    // Create test users
    const [buyer] = await db.insert(usersTable)
      .values({
        email: testBuyer.email,
        password_hash: 'hashed_password',
        role: testBuyer.role,
        full_name: testBuyer.full_name
      })
      .returning()
      .execute();

    const [seller] = await db.insert(usersTable)
      .values({
        email: testSeller.email,
        password_hash: 'hashed_password',
        role: testSeller.role,
        full_name: testSeller.full_name
      })
      .returning()
      .execute();

    // Create test listing
    const [listing] = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Test Listing',
        description: 'Test description',
        category: 'youtube',
        price: '75.50',
        encrypted_credentials: 'encrypted_creds'
      })
      .returning()
      .execute();

    // Create orders with different statuses
    const statuses = ['pending', 'paid', 'delivered', 'completed', 'disputed', 'cancelled'] as const;
    const createdOrders = [];

    for (const status of statuses) {
      const [order] = await db.insert(ordersTable)
        .values({
          buyer_id: buyer.id,
          total_amount: '75.50',
          status: status
        })
        .returning()
        .execute();

      await db.insert(orderItemsTable)
        .values({
          order_id: order.id,
          listing_id: listing.id,
          price: '75.50'
        })
        .execute();

      createdOrders.push(order);
    }

    const result = await getAllOrders();

    expect(result).toHaveLength(6);
    
    // Verify all different statuses are returned
    const resultStatuses = result.map(order => order.status).sort();
    expect(resultStatuses).toEqual(statuses.slice().sort());

    // Verify numeric conversions for all orders
    result.forEach(order => {
      expect(typeof order.total_amount).toBe('number');
      expect(order.total_amount).toEqual(75.50);
      expect(order.items).toHaveLength(1);
      expect(typeof order.items[0].price).toBe('number');
      expect(order.items[0].price).toEqual(75.50);
    });
  });

  it('should properly handle listings without encrypted_credentials in response', async () => {
    // Create test users
    const [buyer] = await db.insert(usersTable)
      .values({
        email: testBuyer.email,
        password_hash: 'hashed_password',
        role: testBuyer.role,
        full_name: testBuyer.full_name
      })
      .returning()
      .execute();

    const [seller] = await db.insert(usersTable)
      .values({
        email: testSeller.email,
        password_hash: 'hashed_password',
        role: testSeller.role,
        full_name: testSeller.full_name
      })
      .returning()
      .execute();

    // Create test listing
    const [listing] = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Secure Listing',
        description: 'Listing with encrypted credentials',
        category: 'tiktok',
        price: '120.00',
        encrypted_credentials: 'super_secret_encrypted_data'
      })
      .returning()
      .execute();

    // Create order
    const [order] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '120.00',
        status: 'paid'
      })
      .returning()
      .execute();

    // Create order item
    await db.insert(orderItemsTable)
      .values({
        order_id: order.id,
        listing_id: listing.id,
        price: '120.00'
      })
      .execute();

    const result = await getAllOrders();

    expect(result).toHaveLength(1);
    
    const orderResult = result[0];
    expect(orderResult.items).toHaveLength(1);
    
    const listingResult = orderResult.items[0].listing;
    expect(listingResult.title).toEqual('Secure Listing');
    expect(listingResult.category).toEqual('tiktok');
    
    // The listing should NOT include encrypted_credentials field to match OrderWithItems schema
    expect(listingResult).not.toHaveProperty('encrypted_credentials');
    
    // But should have all other listing properties
    expect(listingResult.id).toEqual(listing.id);
    expect(listingResult.seller_id).toEqual(seller.id);
    expect(listingResult.description).toEqual('Listing with encrypted credentials');
    expect(typeof listingResult.price).toBe('number');
    expect(listingResult.price).toEqual(120.00);
  });
});