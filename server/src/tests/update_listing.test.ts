import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable } from '../db/schema';
import { type UpdateListingInput, type RegisterUserInput, type CreateListingInput } from '../schema';
import { updateListing } from '../handlers/update_listing';
import { eq } from 'drizzle-orm';

// Test user data
const testSeller: RegisterUserInput = {
  email: 'seller@test.com',
  password: 'password123',
  role: 'seller',
  full_name: 'Test Seller'
};

// Test listing data
const testListing: CreateListingInput = {
  seller_id: 1, // Will be updated after user creation
  title: 'Instagram Account',
  description: 'Premium Instagram account with 10k followers',
  category: 'instagram',
  price: 299.99,
  raw_credentials: 'username:password',
  account_age_months: 24
};

describe('updateListing', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Helper to create a test user
  async function createTestUser(): Promise<number> {
    const result = await db.insert(usersTable)
      .values({
        email: testSeller.email,
        password_hash: 'hashed_password',
        role: testSeller.role,
        full_name: testSeller.full_name
      })
      .returning()
      .execute();
    return result[0].id;
  }

  // Helper to create a test listing
  async function createTestListing(sellerId: number): Promise<number> {
    const result = await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: testListing.title,
        description: testListing.description,
        category: testListing.category,
        price: testListing.price.toString(),
        encrypted_credentials: 'encrypted_credentials',
        account_age_months: testListing.account_age_months
      })
      .returning()
      .execute();
    return result[0].id;
  }

  it('should update a listing with all fields', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    const updateInput: UpdateListingInput = {
      id: listingId,
      title: 'Updated Instagram Account',
      description: 'Updated premium Instagram account with 15k followers',
      category: 'facebook',
      price: 399.99,
      status: 'sold',
      account_age_months: 36
    };

    const result = await updateListing(updateInput);

    // Verify all fields were updated
    expect(result.id).toBe(listingId);
    expect(result.seller_id).toBe(sellerId);
    expect(result.title).toBe('Updated Instagram Account');
    expect(result.description).toBe('Updated premium Instagram account with 15k followers');
    expect(result.category).toBe('facebook');
    expect(result.price).toBe(399.99);
    expect(result.status).toBe('sold');
    expect(result.account_age_months).toBe(36);
    expect(result.updated_at).toBeInstanceOf(Date);

    // Verify numeric type conversion
    expect(typeof result.price).toBe('number');
  });

  it('should update listing with partial fields', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    const updateInput: UpdateListingInput = {
      id: listingId,
      title: 'Partially Updated Title',
      price: 199.99
    };

    const result = await updateListing(updateInput);

    // Verify only specified fields were updated
    expect(result.title).toBe('Partially Updated Title');
    expect(result.price).toBe(199.99);
    expect(result.description).toBe(testListing.description); // Should remain unchanged
    expect(result.category).toBe(testListing.category); // Should remain unchanged
    expect(result.status).toBe('available'); // Should remain unchanged (default)
    expect(result.account_age_months).toBe(testListing.account_age_months); // Should remain unchanged
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should update listing status only', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    const updateInput: UpdateListingInput = {
      id: listingId,
      status: 'delisted'
    };

    const result = await updateListing(updateInput);

    // Verify only status was updated
    expect(result.status).toBe('delisted');
    expect(result.title).toBe(testListing.title); // Should remain unchanged
    expect(result.price).toBe(testListing.price); // Should remain unchanged
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should update account_age_months to null', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    const updateInput: UpdateListingInput = {
      id: listingId,
      account_age_months: null
    };

    const result = await updateListing(updateInput);

    // Verify account_age_months was set to null
    expect(result.account_age_months).toBe(null);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should save updated listing to database', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    const updateInput: UpdateListingInput = {
      id: listingId,
      title: 'Database Updated Title',
      price: 159.99,
      status: 'sold'
    };

    await updateListing(updateInput);

    // Verify changes were persisted to database
    const listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listingId))
      .execute();

    expect(listings).toHaveLength(1);
    expect(listings[0].title).toBe('Database Updated Title');
    expect(parseFloat(listings[0].price)).toBe(159.99);
    expect(listings[0].status).toBe('sold');
    expect(listings[0].updated_at).toBeInstanceOf(Date);
  });

  it('should throw error when listing does not exist', async () => {
    const updateInput: UpdateListingInput = {
      id: 999999, // Non-existent listing ID
      title: 'Updated Title'
    };

    await expect(updateListing(updateInput))
      .rejects.toThrow(/Listing with id 999999 not found/i);
  });

  it('should handle numeric precision correctly', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    const updateInput: UpdateListingInput = {
      id: listingId,
      price: 123.456789 // Test precision handling
    };

    const result = await updateListing(updateInput);

    // Verify numeric precision is handled correctly (rounded to 2 decimal places)
    expect(result.price).toBe(123.46);
    expect(typeof result.price).toBe('number');

    // Verify database storage (should be rounded to 2 decimal places)
    const listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listingId))
      .execute();

    expect(parseFloat(listings[0].price)).toBe(123.46); // Rounded to 2 decimal places
  });

  it('should update with zero price', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    const updateInput: UpdateListingInput = {
      id: listingId,
      price: 0
    };

    const result = await updateListing(updateInput);

    expect(result.price).toBe(0);
    expect(typeof result.price).toBe('number');
  });

  it('should preserve unchanged fields during partial update', async () => {
    // Setup: Create user and listing
    const sellerId = await createTestUser();
    const listingId = await createTestListing(sellerId);

    // Get original listing data
    const originalListing = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listingId))
      .execute();

    const updateInput: UpdateListingInput = {
      id: listingId,
      description: 'Only description updated'
    };

    const result = await updateListing(updateInput);

    // Verify only description changed
    expect(result.description).toBe('Only description updated');
    expect(result.title).toBe(originalListing[0].title);
    expect(result.category).toBe(originalListing[0].category);
    expect(result.price).toBe(parseFloat(originalListing[0].price));
    expect(result.status).toBe(originalListing[0].status);
    expect(result.account_age_months).toBe(originalListing[0].account_age_months);
    expect(result.encrypted_credentials).toBe(originalListing[0].encrypted_credentials);
  });
});