import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable } from '../db/schema';
import { getListingById } from '../handlers/get_listing_by_id';
import { eq } from 'drizzle-orm';

// Test data
const testUser = {
  email: 'seller@test.com',
  password_hash: 'hashedpassword123',
  role: 'seller' as const,
  full_name: 'John Seller'
};

const testListing = {
  title: 'Instagram Account for Sale',
  description: 'Premium Instagram account with 10k followers',
  category: 'instagram' as const,
  price: 299.99,
  encrypted_credentials: 'encrypted_data_here',
  status: 'available' as const,
  account_age_months: 24
};

describe('getListingById', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return listing with seller information when found', async () => {
    // Create test user first
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const createdUser = userResult[0];

    // Create test listing
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: createdUser.id,
        price: testListing.price.toString() // Convert to string for numeric column
      })
      .returning()
      .execute();
    
    const createdListing = listingResult[0];

    // Test the handler
    const result = await getListingById(createdListing.id);

    // Verify result structure and data
    expect(result).not.toBeNull();
    expect(result!.id).toEqual(createdListing.id);
    expect(result!.title).toEqual('Instagram Account for Sale');
    expect(result!.description).toEqual(testListing.description);
    expect(result!.category).toEqual('instagram');
    expect(result!.price).toEqual(299.99);
    expect(typeof result!.price).toBe('number'); // Verify numeric conversion
    expect(result!.status).toEqual('available');
    expect(result!.account_age_months).toEqual(24);
    expect(result!.seller_id).toEqual(createdUser.id);
    expect(result!.created_at).toBeInstanceOf(Date);
    expect(result!.updated_at).toBeInstanceOf(Date);

    // Verify seller information is included
    expect(result!.seller).toBeDefined();
    expect(result!.seller.id).toEqual(createdUser.id);
    expect(result!.seller.email).toEqual('seller@test.com');
    expect(result!.seller.role).toEqual('seller');
    expect(result!.seller.full_name).toEqual('John Seller');
    expect(result!.seller.created_at).toBeInstanceOf(Date);
    expect(result!.seller.updated_at).toBeInstanceOf(Date);

    // Verify encrypted_credentials are NOT included in result
    expect('encrypted_credentials' in result!).toBe(false);
    expect('password_hash' in result!.seller).toBe(false);
  });

  it('should return null when listing is not found', async () => {
    const result = await getListingById(999);
    expect(result).toBeNull();
  });

  it('should handle listings with null account_age_months', async () => {
    // Create test user
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const createdUser = userResult[0];

    // Create listing with null account_age_months
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: createdUser.id,
        price: testListing.price.toString(),
        account_age_months: null
      })
      .returning()
      .execute();
    
    const createdListing = listingResult[0];

    const result = await getListingById(createdListing.id);

    expect(result).not.toBeNull();
    expect(result!.account_age_months).toBeNull();
    expect(result!.seller).toBeDefined();
  });

  it('should handle different categories and statuses correctly', async () => {
    // Create test user
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const createdUser = userResult[0];

    // Create listing with different category and status
    const listingResult = await db.insert(listingsTable)
      .values({
        title: 'Gaming Account',
        description: 'Rare gaming account with achievements',
        category: 'gaming' as const,
        price: '150.50',
        encrypted_credentials: 'gaming_creds_encrypted',
        status: 'sold' as const,
        account_age_months: 12,
        seller_id: createdUser.id
      })
      .returning()
      .execute();
    
    const createdListing = listingResult[0];

    const result = await getListingById(createdListing.id);

    expect(result).not.toBeNull();
    expect(result!.category).toEqual('gaming');
    expect(result!.status).toEqual('sold');
    expect(result!.price).toEqual(150.5);
    expect(typeof result!.price).toBe('number');
  });

  it('should verify listing exists in database after retrieval', async () => {
    // Create test user and listing
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const createdUser = userResult[0];

    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: createdUser.id,
        price: testListing.price.toString()
      })
      .returning()
      .execute();
    
    const createdListing = listingResult[0];

    // Get listing through handler
    const handlerResult = await getListingById(createdListing.id);

    // Verify it exists in database with direct query
    const dbResults = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, createdListing.id))
      .execute();

    expect(dbResults).toHaveLength(1);
    expect(handlerResult).not.toBeNull();
    expect(handlerResult!.id).toEqual(dbResults[0].id);
    expect(handlerResult!.title).toEqual(dbResults[0].title);
  });

  it('should handle different user roles correctly', async () => {
    // Create admin user
    const adminUser = {
      email: 'admin@test.com',
      password_hash: 'adminpass123',
      role: 'admin' as const,
      full_name: 'Admin User'
    };

    const userResult = await db.insert(usersTable)
      .values(adminUser)
      .returning()
      .execute();
    
    const createdUser = userResult[0];

    // Create listing by admin
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: createdUser.id,
        price: testListing.price.toString()
      })
      .returning()
      .execute();
    
    const createdListing = listingResult[0];

    const result = await getListingById(createdListing.id);

    expect(result).not.toBeNull();
    expect(result!.seller.role).toEqual('admin');
    expect(result!.seller.email).toEqual('admin@test.com');
    expect(result!.seller.full_name).toEqual('Admin User');
  });
});