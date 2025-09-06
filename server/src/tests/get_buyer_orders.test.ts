import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, ordersTable, orderItemsTable, listingsTable } from '../db/schema';
import { getBuyerOrders } from '../handlers/get_buyer_orders';

describe('getBuyerOrders', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Create test users
  async function createTestUsers() {
    const users = await db.insert(usersTable)
      .values([
        {
          email: 'buyer1@test.com',
          password_hash: 'hashedpassword',
          role: 'buyer',
          full_name: 'Test Buyer'
        },
        {
          email: 'seller1@test.com',
          password_hash: 'hashedpassword',
          role: 'seller',
          full_name: 'Test Seller'
        },
        {
          email: 'buyer2@test.com',
          password_hash: 'hashedpassword',
          role: 'buyer',
          full_name: 'Another Buyer'
        }
      ])
      .returning()
      .execute();

    return {
      buyer1: users[0],
      seller1: users[1],
      buyer2: users[2]
    };
  }

  // Create test listings
  async function createTestListings(sellerId: number) {
    const listings = await db.insert(listingsTable)
      .values([
        {
          seller_id: sellerId,
          title: 'Instagram Account 1',
          description: 'Premium Instagram account',
          category: 'instagram',
          price: '50.00',
          encrypted_credentials: 'encrypted_data_1',
          status: 'available',
          account_age_months: 12
        },
        {
          seller_id: sellerId,
          title: 'Facebook Account 1',
          description: 'Business Facebook account',
          category: 'facebook',
          price: '75.00',
          encrypted_credentials: 'encrypted_data_2',
          status: 'available',
          account_age_months: 24
        }
      ])
      .returning()
      .execute();

    return {
      listing1: listings[0],
      listing2: listings[1]
    };
  }

  it('should return empty array when buyer has no orders', async () => {
    const users = await createTestUsers();
    
    const result = await getBuyerOrders(users.buyer1.id);
    
    expect(result).toHaveLength(0);
    expect(Array.isArray(result)).toBe(true);
  });

  it('should fetch orders with items and listing details for a specific buyer', async () => {
    const users = await createTestUsers();
    const listings = await createTestListings(users.seller1.id);

    // Create order for buyer1
    const order = await db.insert(ordersTable)
      .values({
        buyer_id: users.buyer1.id,
        total_amount: '125.00',
        status: 'completed'
      })
      .returning()
      .execute();

    // Create order items
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: order[0].id,
          listing_id: listings.listing1.id,
          price: '50.00',
          delivered_credentials: 'username:pass1'
        },
        {
          order_id: order[0].id,
          listing_id: listings.listing2.id,
          price: '75.00',
          delivered_credentials: 'username:pass2'
        }
      ])
      .execute();

    const result = await getBuyerOrders(users.buyer1.id);

    expect(result).toHaveLength(1);
    
    const orderResult = result[0];
    expect(orderResult.id).toBe(order[0].id);
    expect(orderResult.buyer_id).toBe(users.buyer1.id);
    expect(typeof orderResult.total_amount).toBe('number');
    expect(orderResult.total_amount).toBe(125.00);
    expect(orderResult.status).toBe('completed');
    expect(orderResult.created_at).toBeInstanceOf(Date);

    // Verify order items
    expect(orderResult.items).toHaveLength(2);
    
    const item1 = orderResult.items.find(item => item.listing.title === 'Instagram Account 1');
    const item2 = orderResult.items.find(item => item.listing.title === 'Facebook Account 1');
    
    expect(item1).toBeDefined();
    expect(item2).toBeDefined();
    
    // Verify numeric conversions
    expect(typeof item1!.price).toBe('number');
    expect(item1!.price).toBe(50.00);
    expect(typeof item1!.listing.price).toBe('number');
    expect(item1!.listing.price).toBe(50.00);
    
    // Verify delivered credentials are included
    expect(item1!.delivered_credentials).toBe('username:pass1');
    expect(item2!.delivered_credentials).toBe('username:pass2');
    
    // Verify encrypted_credentials are NOT included in listing data
    expect((item1!.listing as any).encrypted_credentials).toBeUndefined();
    expect((item2!.listing as any).encrypted_credentials).toBeUndefined();
  });

  it('should only return orders for the specified buyer', async () => {
    const users = await createTestUsers();
    const listings = await createTestListings(users.seller1.id);

    // Create orders for different buyers
    const order1 = await db.insert(ordersTable)
      .values({
        buyer_id: users.buyer1.id,
        total_amount: '50.00',
        status: 'completed'
      })
      .returning()
      .execute();

    const order2 = await db.insert(ordersTable)
      .values({
        buyer_id: users.buyer2.id,
        total_amount: '75.00',
        status: 'pending'
      })
      .returning()
      .execute();

    // Create order items for both orders
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: order1[0].id,
          listing_id: listings.listing1.id,
          price: '50.00'
        },
        {
          order_id: order2[0].id,
          listing_id: listings.listing2.id,
          price: '75.00'
        }
      ])
      .execute();

    // Fetch orders for buyer1 only
    const result = await getBuyerOrders(users.buyer1.id);

    expect(result).toHaveLength(1);
    expect(result[0].buyer_id).toBe(users.buyer1.id);
    expect(result[0].total_amount).toBe(50.00);
  });

  it('should handle multiple orders and sort by created_at descending', async () => {
    const users = await createTestUsers();
    const listings = await createTestListings(users.seller1.id);

    // Create two orders with a small delay to ensure different timestamps
    const order1 = await db.insert(ordersTable)
      .values({
        buyer_id: users.buyer1.id,
        total_amount: '50.00',
        status: 'completed'
      })
      .returning()
      .execute();

    // Small delay to ensure different timestamps
    await new Promise(resolve => setTimeout(resolve, 10));

    const order2 = await db.insert(ordersTable)
      .values({
        buyer_id: users.buyer1.id,
        total_amount: '75.00',
        status: 'pending'
      })
      .returning()
      .execute();

    // Create order items
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: order1[0].id,
          listing_id: listings.listing1.id,
          price: '50.00'
        },
        {
          order_id: order2[0].id,
          listing_id: listings.listing2.id,
          price: '75.00'
        }
      ])
      .execute();

    const result = await getBuyerOrders(users.buyer1.id);

    expect(result).toHaveLength(2);
    
    // Verify orders are sorted by created_at descending (most recent first)
    expect(result[0].created_at.getTime()).toBeGreaterThan(result[1].created_at.getTime());
    expect(result[0].total_amount).toBe(75.00); // order2 should be first
    expect(result[1].total_amount).toBe(50.00); // order1 should be second
  });

  it('should handle orders with multiple items correctly', async () => {
    const users = await createTestUsers();
    const listings = await createTestListings(users.seller1.id);

    // Create order
    const order = await db.insert(ordersTable)
      .values({
        buyer_id: users.buyer1.id,
        total_amount: '125.00',
        status: 'completed'
      })
      .returning()
      .execute();

    // Create multiple order items for the same order
    await db.insert(orderItemsTable)
      .values([
        {
          order_id: order[0].id,
          listing_id: listings.listing1.id,
          price: '50.00',
          delivered_credentials: 'instagram_creds'
        },
        {
          order_id: order[0].id,
          listing_id: listings.listing2.id,
          price: '75.00',
          delivered_credentials: 'facebook_creds'
        }
      ])
      .execute();

    const result = await getBuyerOrders(users.buyer1.id);

    expect(result).toHaveLength(1);
    expect(result[0].items).toHaveLength(2);
    
    // Verify both items are properly associated with the order
    const instagramItem = result[0].items.find(item => item.listing.category === 'instagram');
    const facebookItem = result[0].items.find(item => item.listing.category === 'facebook');
    
    expect(instagramItem).toBeDefined();
    expect(facebookItem).toBeDefined();
    expect(instagramItem!.delivered_credentials).toBe('instagram_creds');
    expect(facebookItem!.delivered_credentials).toBe('facebook_creds');
  });

  it('should handle orders with null delivered_credentials', async () => {
    const users = await createTestUsers();
    const listings = await createTestListings(users.seller1.id);

    // Create pending order
    const order = await db.insert(ordersTable)
      .values({
        buyer_id: users.buyer1.id,
        total_amount: '50.00',
        status: 'pending'
      })
      .returning()
      .execute();

    // Create order item without delivered_credentials (pending order)
    await db.insert(orderItemsTable)
      .values({
        order_id: order[0].id,
        listing_id: listings.listing1.id,
        price: '50.00',
        delivered_credentials: null
      })
      .execute();

    const result = await getBuyerOrders(users.buyer1.id);

    expect(result).toHaveLength(1);
    expect(result[0].items).toHaveLength(1);
    expect(result[0].items[0].delivered_credentials).toBeNull();
    expect(result[0].status).toBe('pending');
  });
});