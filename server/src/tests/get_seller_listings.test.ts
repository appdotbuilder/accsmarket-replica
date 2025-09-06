import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable } from '../db/schema';
import { getSellerListings } from '../handlers/get_seller_listings';

describe('getSellerListings', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when seller has no listings', async () => {
    // Create a seller user
    const users = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = users[0].id;

    const result = await getSellerListings(sellerId);

    expect(result).toEqual([]);
  });

  it('should return listings for specific seller', async () => {
    // Create two sellers
    const users = await db.insert(usersTable)
      .values([
        {
          email: 'seller1@test.com',
          password_hash: 'hashed_password',
          role: 'seller',
          full_name: 'Test Seller 1'
        },
        {
          email: 'seller2@test.com',
          password_hash: 'hashed_password',
          role: 'seller',
          full_name: 'Test Seller 2'
        }
      ])
      .returning()
      .execute();

    const seller1Id = users[0].id;
    const seller2Id = users[1].id;

    // Create listings for both sellers
    await db.insert(listingsTable)
      .values([
        {
          seller_id: seller1Id,
          title: 'Instagram Account 1',
          description: 'High quality Instagram account',
          category: 'instagram',
          price: '199.99',
          encrypted_credentials: 'encrypted_data_1',
          status: 'available',
          account_age_months: 12
        },
        {
          seller_id: seller1Id,
          title: 'Gaming Account',
          description: 'Premium gaming account',
          category: 'gaming',
          price: '299.50',
          encrypted_credentials: 'encrypted_data_2',
          status: 'sold',
          account_age_months: 24
        },
        {
          seller_id: seller2Id,
          title: 'Facebook Page',
          description: 'Popular Facebook page',
          category: 'facebook',
          price: '150.00',
          encrypted_credentials: 'encrypted_data_3',
          status: 'available',
          account_age_months: 6
        }
      ])
      .execute();

    const result = await getSellerListings(seller1Id);

    // Should only return listings for seller1
    expect(result).toHaveLength(2);
    
    // Verify all listings belong to the correct seller
    result.forEach(listing => {
      expect(listing.seller_id).toBe(seller1Id);
    });

    // Verify field types and content
    const instagramListing = result.find(l => l.title === 'Instagram Account 1');
    const gamingListing = result.find(l => l.title === 'Gaming Account');

    expect(instagramListing).toBeDefined();
    expect(instagramListing!.price).toBe(199.99);
    expect(typeof instagramListing!.price).toBe('number');
    expect(instagramListing!.category).toBe('instagram');
    expect(instagramListing!.status).toBe('available');
    expect(instagramListing!.encrypted_credentials).toBe('encrypted_data_1');
    expect(instagramListing!.account_age_months).toBe(12);

    expect(gamingListing).toBeDefined();
    expect(gamingListing!.price).toBe(299.5);
    expect(typeof gamingListing!.price).toBe('number');
    expect(gamingListing!.category).toBe('gaming');
    expect(gamingListing!.status).toBe('sold');
  });

  it('should return listings ordered by creation date (newest first)', async () => {
    // Create a seller
    const users = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = users[0].id;

    // Create listings with slight delays to ensure different timestamps
    await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'First Listing',
        description: 'Created first',
        category: 'instagram',
        price: '100.00',
        encrypted_credentials: 'encrypted_data_1',
        status: 'available'
      })
      .execute();

    // Small delay to ensure different timestamps
    await new Promise(resolve => setTimeout(resolve, 10));

    await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'Second Listing',
        description: 'Created second',
        category: 'facebook',
        price: '200.00',
        encrypted_credentials: 'encrypted_data_2',
        status: 'available'
      })
      .execute();

    await new Promise(resolve => setTimeout(resolve, 10));

    await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'Third Listing',
        description: 'Created third',
        category: 'gaming',
        price: '300.00',
        encrypted_credentials: 'encrypted_data_3',
        status: 'available'
      })
      .execute();

    const result = await getSellerListings(sellerId);

    expect(result).toHaveLength(3);
    
    // Should be ordered by creation date (newest first)
    expect(result[0].title).toBe('Third Listing');
    expect(result[1].title).toBe('Second Listing');
    expect(result[2].title).toBe('First Listing');

    // Verify timestamps are in descending order
    expect(result[0].created_at >= result[1].created_at).toBe(true);
    expect(result[1].created_at >= result[2].created_at).toBe(true);
  });

  it('should include encrypted credentials for seller ownership', async () => {
    // Create a seller
    const users = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = users[0].id;

    // Create a listing with encrypted credentials
    await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'Test Listing',
        description: 'Test description',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: 'encrypted_sensitive_data',
        status: 'available',
        account_age_months: 8
      })
      .execute();

    const result = await getSellerListings(sellerId);

    expect(result).toHaveLength(1);
    expect(result[0].encrypted_credentials).toBe('encrypted_sensitive_data');
    expect(result[0].encrypted_credentials).toBeDefined();
  });

  it('should handle all listing statuses', async () => {
    // Create a seller
    const users = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = users[0].id;

    // Create listings with different statuses
    await db.insert(listingsTable)
      .values([
        {
          seller_id: sellerId,
          title: 'Available Listing',
          description: 'Available for purchase',
          category: 'instagram',
          price: '100.00',
          encrypted_credentials: 'encrypted_data_1',
          status: 'available'
        },
        {
          seller_id: sellerId,
          title: 'Sold Listing',
          description: 'Already sold',
          category: 'facebook',
          price: '200.00',
          encrypted_credentials: 'encrypted_data_2',
          status: 'sold'
        },
        {
          seller_id: sellerId,
          title: 'Delisted Listing',
          description: 'Removed from sale',
          category: 'gaming',
          price: '300.00',
          encrypted_credentials: 'encrypted_data_3',
          status: 'delisted'
        }
      ])
      .execute();

    const result = await getSellerListings(sellerId);

    expect(result).toHaveLength(3);
    
    const statuses = result.map(listing => listing.status);
    expect(statuses).toContain('available');
    expect(statuses).toContain('sold');
    expect(statuses).toContain('delisted');
  });

  it('should handle listings with null account_age_months', async () => {
    // Create a seller
    const users = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = users[0].id;

    // Create a listing without account age
    await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'New Account',
        description: 'Brand new account',
        category: 'twitter',
        price: '50.00',
        encrypted_credentials: 'encrypted_data',
        status: 'available',
        account_age_months: null
      })
      .execute();

    const result = await getSellerListings(sellerId);

    expect(result).toHaveLength(1);
    expect(result[0].account_age_months).toBeNull();
    expect(result[0].title).toBe('New Account');
  });
});