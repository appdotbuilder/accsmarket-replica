import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable } from '../db/schema';
import { type SearchListingsInput } from '../schema';
import { getListings } from '../handlers/get_listings';

// Test data setup
const createTestUser = async (email: string, role: 'buyer' | 'seller' = 'seller') => {
  const result = await db.insert(usersTable)
    .values({
      email,
      password_hash: 'hashed_password',
      role,
      full_name: `Test User ${email.split('@')[0]}`
    })
    .returning()
    .execute();
  return result[0];
};

const createTestListing = async (
  sellerId: number, 
  overrides: Partial<{
    title: string;
    description: string;
    category: 'instagram' | 'facebook' | 'gaming' | 'twitter' | 'tiktok' | 'youtube' | 'other';
    price: number;
    status: 'available' | 'sold' | 'delisted';
    account_age_months: number | null;
  }> = {}
) => {
  const result = await db.insert(listingsTable)
    .values({
      seller_id: sellerId,
      title: overrides.title || 'Test Instagram Account',
      description: overrides.description || 'A great Instagram account for sale',
      category: overrides.category || 'instagram',
      price: (overrides.price || 99.99).toString(),
      encrypted_credentials: 'encrypted_test_credentials',
      status: overrides.status || 'available',
      account_age_months: overrides.account_age_months || 12
    })
    .returning()
    .execute();
  return result[0];
};

describe('getListings', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when no listings exist', async () => {
    const result = await getListings();
    expect(result).toEqual([]);
  });

  it('should return all available listings with seller info when no filters provided', async () => {
    // Create test user
    const seller = await createTestUser('seller@example.com');

    // Create test listings
    const listing1 = await createTestListing(seller.id, { title: 'Instagram Account 1' });
    const listing2 = await createTestListing(seller.id, { title: 'Facebook Account', category: 'facebook' });
    
    // Create a sold listing (should not appear in results)
    await createTestListing(seller.id, { title: 'Sold Account', status: 'sold' });

    const result = await getListings();

    expect(result).toHaveLength(2);
    
    // Verify first listing
    expect(result[0].id).toEqual(listing2.id); // Ordered by created_at desc, so listing2 is first
    expect(result[0].title).toEqual('Facebook Account');
    expect(result[0].category).toEqual('facebook');
    expect(result[0].price).toEqual(99.99); // Should be converted from string to number
    expect(result[0].status).toEqual('available');
    expect(result[0].seller.id).toEqual(seller.id);
    expect(result[0].seller.email).toEqual('seller@example.com');
    expect(result[0].seller.full_name).toEqual('Test User seller');
    expect('password_hash' in result[0].seller).toBe(false); // Should not include password_hash
    expect('encrypted_credentials' in result[0]).toBe(false); // Should not include encrypted_credentials

    // Verify second listing
    expect(result[1].id).toEqual(listing1.id);
    expect(result[1].title).toEqual('Instagram Account 1');
  });

  it('should filter by category', async () => {
    const seller = await createTestUser('seller@example.com');
    
    await createTestListing(seller.id, { category: 'instagram' });
    await createTestListing(seller.id, { category: 'facebook' });
    await createTestListing(seller.id, { category: 'gaming' });

    const input: SearchListingsInput = { category: 'facebook' };
    const result = await getListings(input);

    expect(result).toHaveLength(1);
    expect(result[0].category).toEqual('facebook');
  });

  it('should filter by price range', async () => {
    const seller = await createTestUser('seller@example.com');
    
    await createTestListing(seller.id, { price: 50 });
    await createTestListing(seller.id, { price: 100 });
    await createTestListing(seller.id, { price: 150 });
    await createTestListing(seller.id, { price: 200 });

    // Test minimum price filter
    const minPriceResult = await getListings({ min_price: 125 });
    expect(minPriceResult).toHaveLength(2);
    expect(minPriceResult.every(listing => listing.price >= 125)).toBe(true);

    // Test maximum price filter
    const maxPriceResult = await getListings({ max_price: 125 });
    expect(maxPriceResult).toHaveLength(2);
    expect(maxPriceResult.every(listing => listing.price <= 125)).toBe(true);

    // Test price range filter
    const rangeResult = await getListings({ min_price: 75, max_price: 175 });
    expect(rangeResult).toHaveLength(2);
    expect(rangeResult.every(listing => listing.price >= 75 && listing.price <= 175)).toBe(true);
  });

  it('should filter by minimum account age', async () => {
    const seller = await createTestUser('seller@example.com');
    
    // Create listings with specific account ages
    const listing1 = await createTestListing(seller.id, { account_age_months: 6, title: 'Young Account' });
    const listing2 = await createTestListing(seller.id, { account_age_months: 12, title: 'Mature Account' });
    const listing3 = await createTestListing(seller.id, { account_age_months: 24, title: 'Old Account' });
    
    // Create listing with null account age using direct DB insert
    await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'No Age Account',
        description: 'Account with no age specified',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: 'encrypted_test_credentials',
        status: 'available',
        account_age_months: null
      })
      .execute();

    const result = await getListings({ min_account_age: 12 });

    // Should only return listings with account_age_months >= 12 (and not null)
    expect(result).toHaveLength(2); // listing2 (12 months) and listing3 (24 months)
    expect(result.every(listing => 
      listing.account_age_months !== null && listing.account_age_months >= 12
    )).toBe(true);
    
    // Verify specific listings are included
    const titles = result.map(l => l.title);
    expect(titles).toContain('Mature Account');
    expect(titles).toContain('Old Account');
    expect(titles).not.toContain('Young Account');
    expect(titles).not.toContain('No Age Account');
  });

  it('should filter by search term in title and description', async () => {
    const seller = await createTestUser('seller@example.com');
    
    await createTestListing(seller.id, { 
      title: 'Premium Instagram Account', 
      description: 'High engagement account'
    });
    await createTestListing(seller.id, { 
      title: 'Facebook Business Page', 
      description: 'Perfect for marketing campaigns'
    });
    await createTestListing(seller.id, { 
      title: 'Gaming Channel', 
      description: 'Popular Instagram gaming content'
    });

    // Search in title
    const titleResult = await getListings({ search_term: 'Premium' });
    expect(titleResult).toHaveLength(1);
    expect(titleResult[0].title).toEqual('Premium Instagram Account');

    // Search in description
    const descResult = await getListings({ search_term: 'marketing' });
    expect(descResult).toHaveLength(1);
    expect(descResult[0].title).toEqual('Facebook Business Page');

    // Search term present in both title and description
    const bothResult = await getListings({ search_term: 'Instagram' });
    expect(bothResult).toHaveLength(2); // Should find both Premium account and Gaming channel

    // Case insensitive search
    const caseResult = await getListings({ search_term: 'GAMING' });
    expect(caseResult).toHaveLength(1);
    expect(caseResult[0].title).toEqual('Gaming Channel');
  });

  it('should filter by status', async () => {
    const seller = await createTestUser('seller@example.com');
    
    await createTestListing(seller.id, { status: 'available' });
    await createTestListing(seller.id, { status: 'sold' });
    await createTestListing(seller.id, { status: 'delisted' });

    // Explicitly search for sold listings
    const soldResult = await getListings({ status: 'sold' });
    expect(soldResult).toHaveLength(1);
    expect(soldResult[0].status).toEqual('sold');

    // Explicitly search for available listings
    const availableResult = await getListings({ status: 'available' });
    expect(availableResult).toHaveLength(1);
    expect(availableResult[0].status).toEqual('available');
  });

  it('should combine multiple filters', async () => {
    const seller = await createTestUser('seller@example.com');
    
    // Create listings that match some but not all criteria
    await createTestListing(seller.id, { 
      category: 'instagram', 
      price: 150, 
      account_age_months: 18,
      title: 'Premium Account'
    });
    await createTestListing(seller.id, { 
      category: 'facebook', 
      price: 120, 
      account_age_months: 24,
      title: 'Premium Page'
    });
    await createTestListing(seller.id, { 
      category: 'instagram', 
      price: 80, 
      account_age_months: 20,
      title: 'Basic Account'
    });

    const input: SearchListingsInput = {
      category: 'instagram',
      min_price: 100,
      min_account_age: 15,
      search_term: 'Premium'
    };

    const result = await getListings(input);

    expect(result).toHaveLength(1);
    expect(result[0].category).toEqual('instagram');
    expect(result[0].price).toBeGreaterThanOrEqual(100);
    expect(result[0].account_age_months).toBeGreaterThanOrEqual(15);
    expect(result[0].title).toContain('Premium');
  });

  it('should return listings ordered by creation date (newest first)', async () => {
    const seller = await createTestUser('seller@example.com');
    
    // Create listings with slight delays to ensure different timestamps
    const listing1 = await createTestListing(seller.id, { title: 'First Listing' });
    await new Promise(resolve => setTimeout(resolve, 10)); // Small delay
    const listing2 = await createTestListing(seller.id, { title: 'Second Listing' });
    await new Promise(resolve => setTimeout(resolve, 10)); // Small delay
    const listing3 = await createTestListing(seller.id, { title: 'Third Listing' });

    const result = await getListings();

    expect(result).toHaveLength(3);
    
    // Should be ordered by created_at descending (newest first)
    expect(result[0].id).toEqual(listing3.id);
    expect(result[1].id).toEqual(listing2.id);
    expect(result[2].id).toEqual(listing1.id);
  });

  it('should handle edge cases and empty filters', async () => {
    const seller = await createTestUser('seller@example.com');
    await createTestListing(seller.id);

    // Empty search term should return all available listings
    const emptySearchResult = await getListings({ search_term: '' });
    expect(emptySearchResult).toHaveLength(1);

    // Non-existent search term should return empty array
    const noMatchResult = await getListings({ search_term: 'nonexistent_term_xyz' });
    expect(noMatchResult).toHaveLength(0);

    // Zero minimum price should include all listings
    const zeroPriceResult = await getListings({ min_price: 0 });
    expect(zeroPriceResult).toHaveLength(1);

    // Zero minimum account age should include all listings
    const zeroAgeResult = await getListings({ min_account_age: 0 });
    expect(zeroAgeResult).toHaveLength(1);
  });

  it('should properly convert numeric fields', async () => {
    const seller = await createTestUser('seller@example.com');
    const listing = await createTestListing(seller.id, { 
      price: 123.45,
      account_age_months: 18 
    });

    const result = await getListings();

    expect(result).toHaveLength(1);
    expect(typeof result[0].price).toBe('number');
    expect(result[0].price).toEqual(123.45);
    expect(typeof result[0].account_age_months).toBe('number');
    expect(result[0].account_age_months).toEqual(18);
  });

  it('should handle null account_age_months correctly', async () => {
    const seller = await createTestUser('seller@example.com');
    
    // Explicitly create listing with null account_age_months by passing undefined to the database
    const result = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Test Account',
        description: 'A test account',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: 'encrypted_test_credentials',
        status: 'available',
        account_age_months: null // Explicitly null
      })
      .returning()
      .execute();

    const listings = await getListings();

    expect(listings).toHaveLength(1);
    expect(listings[0].account_age_months).toBeNull();
  });
});