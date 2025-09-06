import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable } from '../db/schema';
import { type CreateListingInput } from '../schema';
import { createListing } from '../handlers/create_listing';
import { eq } from 'drizzle-orm';

// Test user data
const testUser = {
  email: 'seller@test.com',
  password_hash: 'hashedpassword123',
  role: 'seller' as const,
  full_name: 'Test Seller'
};

// Test listing input
const testInput: CreateListingInput = {
  seller_id: 1, // Will be set after creating user
  title: 'Test Instagram Account',
  description: 'A premium Instagram account with high engagement',
  category: 'instagram',
  price: 299.99,
  raw_credentials: 'username:testuser;password:secretpass123',
  account_age_months: 24
};

describe('createListing', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should create a listing with all fields', async () => {
    // Create test user first
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const userId = userResult[0].id;
    const inputWithUserId = { ...testInput, seller_id: userId };

    const result = await createListing(inputWithUserId);

    // Verify basic fields
    expect(result.seller_id).toEqual(userId);
    expect(result.title).toEqual('Test Instagram Account');
    expect(result.description).toEqual(testInput.description);
    expect(result.category).toEqual('instagram');
    expect(result.price).toEqual(299.99);
    expect(typeof result.price).toBe('number');
    expect(result.status).toEqual('available');
    expect(result.account_age_months).toEqual(24);
    expect(result.id).toBeDefined();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
    
    // Verify credentials are encrypted (not the raw value)
    expect(result.encrypted_credentials).toBeDefined();
    expect(result.encrypted_credentials).not.toEqual(testInput.raw_credentials);
    expect(result.encrypted_credentials.length).toBeGreaterThan(0);
  });

  it('should save listing to database correctly', async () => {
    // Create test user first
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const userId = userResult[0].id;
    const inputWithUserId = { ...testInput, seller_id: userId };

    const result = await createListing(inputWithUserId);

    // Query database to verify saved data
    const listings = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, result.id))
      .execute();

    expect(listings).toHaveLength(1);
    const savedListing = listings[0];
    
    expect(savedListing.seller_id).toEqual(userId);
    expect(savedListing.title).toEqual('Test Instagram Account');
    expect(savedListing.description).toEqual(testInput.description);
    expect(savedListing.category).toEqual('instagram');
    expect(parseFloat(savedListing.price)).toEqual(299.99);
    expect(savedListing.status).toEqual('available');
    expect(savedListing.account_age_months).toEqual(24);
    expect(savedListing.created_at).toBeInstanceOf(Date);
    expect(savedListing.updated_at).toBeInstanceOf(Date);
    
    // Verify credentials are stored as encrypted
    expect(savedListing.encrypted_credentials).toBeDefined();
    expect(savedListing.encrypted_credentials).not.toEqual(testInput.raw_credentials);
  });

  it('should handle listing with null account_age_months', async () => {
    // Create test user first
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const userId = userResult[0].id;
    const inputWithNullAge = {
      ...testInput,
      seller_id: userId,
      account_age_months: null
    };

    const result = await createListing(inputWithNullAge);

    expect(result.account_age_months).toBeNull();
    expect(result.seller_id).toEqual(userId);
    expect(result.title).toEqual(testInput.title);
    expect(result.price).toEqual(299.99);
  });

  it('should handle different categories correctly', async () => {
    // Create test user first
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    
    const userId = userResult[0].id;
    
    const gamingInput = {
      ...testInput,
      seller_id: userId,
      title: 'Gaming Account',
      category: 'gaming' as const,
      price: 150.50
    };

    const result = await createListing(gamingInput);

    expect(result.category).toEqual('gaming');
    expect(result.title).toEqual('Gaming Account');
    expect(result.price).toEqual(150.50);
    expect(typeof result.price).toBe('number');
  });

  it('should throw error when seller_id does not exist', async () => {
    const inputWithInvalidSeller = {
      ...testInput,
      seller_id: 999999 // Non-existent user ID
    };

    await expect(createListing(inputWithInvalidSeller)).rejects.toThrow(/violates foreign key constraint/i);
  });
});