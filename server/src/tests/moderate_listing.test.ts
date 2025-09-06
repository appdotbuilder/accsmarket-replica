import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable } from '../db/schema';
import { moderateListing } from '../handlers/moderate_listing';
import { eq } from 'drizzle-orm';

describe('moderateListing', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let testSeller: any;
  let testListing: any;

  beforeEach(async () => {
    // Create a test seller user
    const sellerResult = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashedpassword',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    testSeller = sellerResult[0];

    // Create a test listing
    const listingResult = await db.insert(listingsTable)
      .values({
        seller_id: testSeller.id,
        title: 'Test Instagram Account',
        description: 'A test listing that may need moderation',
        category: 'instagram',
        price: '25.99',
        encrypted_credentials: 'encrypted-creds-123',
        status: 'available',
        account_age_months: 12
      })
      .returning()
      .execute();

    testListing = listingResult[0];
  });

  it('should delist a listing when action is delist', async () => {
    const result = await moderateListing(testListing.id, 'delist');

    expect(result).toBe(true);

    // Verify the listing status was updated in the database
    const listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, testListing.id))
      .execute();

    expect(listings).toHaveLength(1);
    expect(listings[0].status).toBe('delisted');
    expect(listings[0].updated_at).toBeInstanceOf(Date);
  });

  it('should approve a listing when action is approve', async () => {
    // First delist the listing
    await db.update(listingsTable)
      .set({ status: 'delisted' })
      .where(eq(listingsTable.id, testListing.id))
      .execute();

    const result = await moderateListing(testListing.id, 'approve');

    expect(result).toBe(true);

    // Verify the listing status was updated in the database
    const listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, testListing.id))
      .execute();

    expect(listings).toHaveLength(1);
    expect(listings[0].status).toBe('available');
    expect(listings[0].updated_at).toBeInstanceOf(Date);
  });

  it('should return false when listing does not exist', async () => {
    const nonExistentId = 99999;
    const result = await moderateListing(nonExistentId, 'delist');

    expect(result).toBe(false);
  });

  it('should update the updated_at timestamp', async () => {
    const originalUpdatedAt = testListing.updated_at;
    
    // Wait a small amount to ensure timestamp difference
    await new Promise(resolve => setTimeout(resolve, 10));
    
    await moderateListing(testListing.id, 'delist');

    const updatedListings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, testListing.id))
      .execute();

    expect(updatedListings[0].updated_at.getTime()).toBeGreaterThan(originalUpdatedAt.getTime());
  });

  it('should handle multiple moderation actions on same listing', async () => {
    // Delist the listing
    let result = await moderateListing(testListing.id, 'delist');
    expect(result).toBe(true);

    let listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, testListing.id))
      .execute();
    expect(listings[0].status).toBe('delisted');

    // Approve the listing
    result = await moderateListing(testListing.id, 'approve');
    expect(result).toBe(true);

    listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, testListing.id))
      .execute();
    expect(listings[0].status).toBe('available');
  });

  it('should not affect other fields when moderating', async () => {
    const originalTitle = testListing.title;
    const originalPrice = testListing.price;
    const originalCategory = testListing.category;
    const originalSellerId = testListing.seller_id;

    await moderateListing(testListing.id, 'delist');

    const listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, testListing.id))
      .execute();

    const updatedListing = listings[0];
    expect(updatedListing.title).toBe(originalTitle);
    expect(updatedListing.price).toBe(originalPrice);
    expect(updatedListing.category).toBe(originalCategory);
    expect(updatedListing.seller_id).toBe(originalSellerId);
    expect(updatedListing.status).toBe('delisted'); // Only status should change
  });
});