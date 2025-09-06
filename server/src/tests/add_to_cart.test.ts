import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable, cartItemsTable } from '../db/schema';
import { type AddToCartInput } from '../schema';
import { addToCart } from '../handlers/add_to_cart';
import { eq, and } from 'drizzle-orm';

// Test data
const testBuyer = {
  email: 'buyer@test.com',
  password_hash: 'hashedpassword123',
  role: 'buyer' as const,
  full_name: 'Test Buyer'
};

const testSeller = {
  email: 'seller@test.com',
  password_hash: 'hashedpassword456',
  role: 'seller' as const,
  full_name: 'Test Seller'
};

const testListing = {
  title: 'Instagram Account',
  description: 'Premium Instagram account for sale',
  category: 'instagram' as const,
  price: '99.99',
  encrypted_credentials: 'encrypted_data_here',
  status: 'available' as const,
  account_age_months: 24
};

describe('addToCart', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should successfully add item to cart', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();

    // Create test listing
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: sellerResult[0].id
      })
      .returning()
      .execute();

    const input: AddToCartInput = {
      buyer_id: buyerResult[0].id,
      listing_id: listingResult[0].id
    };

    // Add to cart
    const result = await addToCart(input);

    // Verify result
    expect(result.id).toBeDefined();
    expect(result.buyer_id).toEqual(buyerResult[0].id);
    expect(result.listing_id).toEqual(listingResult[0].id);
    expect(result.created_at).toBeInstanceOf(Date);
  });

  it('should save cart item to database', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();

    // Create test listing
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: sellerResult[0].id
      })
      .returning()
      .execute();

    const input: AddToCartInput = {
      buyer_id: buyerResult[0].id,
      listing_id: listingResult[0].id
    };

    // Add to cart
    const result = await addToCart(input);

    // Query database to verify cart item was saved
    const cartItems = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.id, result.id))
      .execute();

    expect(cartItems).toHaveLength(1);
    expect(cartItems[0].buyer_id).toEqual(buyerResult[0].id);
    expect(cartItems[0].listing_id).toEqual(listingResult[0].id);
    expect(cartItems[0].created_at).toBeInstanceOf(Date);
  });

  it('should throw error if buyer does not exist', async () => {
    // Create seller and listing but no buyer
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();

    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: sellerResult[0].id
      })
      .returning()
      .execute();

    const input: AddToCartInput = {
      buyer_id: 99999, // Non-existent buyer
      listing_id: listingResult[0].id
    };

    await expect(addToCart(input)).rejects.toThrow(/buyer not found/i);
  });

  it('should throw error if listing does not exist', async () => {
    // Create buyer but no listing
    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();

    const input: AddToCartInput = {
      buyer_id: buyerResult[0].id,
      listing_id: 99999 // Non-existent listing
    };

    await expect(addToCart(input)).rejects.toThrow(/listing not found/i);
  });

  it('should throw error if listing is not available', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();

    // Create sold listing
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: sellerResult[0].id,
        status: 'sold'
      })
      .returning()
      .execute();

    const input: AddToCartInput = {
      buyer_id: buyerResult[0].id,
      listing_id: listingResult[0].id
    };

    await expect(addToCart(input)).rejects.toThrow(/listing is not available/i);
  });

  it('should throw error if item already in cart', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();

    // Create test listing
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: sellerResult[0].id
      })
      .returning()
      .execute();

    const input: AddToCartInput = {
      buyer_id: buyerResult[0].id,
      listing_id: listingResult[0].id
    };

    // Add to cart first time
    await addToCart(input);

    // Try to add same item again
    await expect(addToCart(input)).rejects.toThrow(/item already in cart/i);
  });

  it('should allow different buyers to add the same listing', async () => {
    // Create test users
    const buyer1Result = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();

    const buyer2Result = await db.insert(usersTable)
      .values({
        ...testBuyer,
        email: 'buyer2@test.com'
      })
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();

    // Create test listing
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: sellerResult[0].id
      })
      .returning()
      .execute();

    // Both buyers add the same listing
    const input1: AddToCartInput = {
      buyer_id: buyer1Result[0].id,
      listing_id: listingResult[0].id
    };

    const input2: AddToCartInput = {
      buyer_id: buyer2Result[0].id,
      listing_id: listingResult[0].id
    };

    const result1 = await addToCart(input1);
    const result2 = await addToCart(input2);

    // Both should succeed
    expect(result1.buyer_id).toEqual(buyer1Result[0].id);
    expect(result2.buyer_id).toEqual(buyer2Result[0].id);
    expect(result1.listing_id).toEqual(listingResult[0].id);
    expect(result2.listing_id).toEqual(listingResult[0].id);

    // Verify both items are in database
    const cartItems = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.listing_id, listingResult[0].id))
      .execute();

    expect(cartItems).toHaveLength(2);
  });

  it('should handle delisted listings as unavailable', async () => {
    // Create test users
    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();

    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();

    // Create delisted listing
    const listingResult = await db.insert(listingsTable)
      .values({
        ...testListing,
        seller_id: sellerResult[0].id,
        status: 'delisted'
      })
      .returning()
      .execute();

    const input: AddToCartInput = {
      buyer_id: buyerResult[0].id,
      listing_id: listingResult[0].id
    };

    await expect(addToCart(input)).rejects.toThrow(/listing is not available/i);
  });
});