import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { cartItemsTable, usersTable, listingsTable } from '../db/schema';
import { removeFromCart } from '../handlers/remove_from_cart';
import { eq, and } from 'drizzle-orm';

describe('removeFromCart', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let buyerId: number;
  let sellerId: number;
  let listingId1: number;
  let listingId2: number;

  beforeEach(async () => {
    // Create test users
    const buyers = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hashed_password',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();

    const sellers = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    buyerId = buyers[0].id;
    sellerId = sellers[0].id;

    // Create test listings
    const listings1 = await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'Test Listing 1',
        description: 'A test listing',
        category: 'instagram',
        price: '19.99',
        encrypted_credentials: 'encrypted_creds_1',
        account_age_months: 12
      })
      .returning()
      .execute();

    const listings2 = await db.insert(listingsTable)
      .values({
        seller_id: sellerId,
        title: 'Test Listing 2',
        description: 'Another test listing',
        category: 'facebook',
        price: '29.99',
        encrypted_credentials: 'encrypted_creds_2',
        account_age_months: 6
      })
      .returning()
      .execute();

    listingId1 = listings1[0].id;
    listingId2 = listings2[0].id;
  });

  it('should remove item from cart when it exists', async () => {
    // Add item to cart first
    await db.insert(cartItemsTable)
      .values({
        buyer_id: buyerId,
        listing_id: listingId1
      })
      .execute();

    // Verify item was added
    const cartItemsBefore = await db.select()
      .from(cartItemsTable)
      .where(
        and(
          eq(cartItemsTable.buyer_id, buyerId),
          eq(cartItemsTable.listing_id, listingId1)
        )
      )
      .execute();

    expect(cartItemsBefore).toHaveLength(1);

    // Remove item from cart
    const result = await removeFromCart(buyerId, listingId1);

    expect(result).toBe(true);

    // Verify item was removed
    const cartItemsAfter = await db.select()
      .from(cartItemsTable)
      .where(
        and(
          eq(cartItemsTable.buyer_id, buyerId),
          eq(cartItemsTable.listing_id, listingId1)
        )
      )
      .execute();

    expect(cartItemsAfter).toHaveLength(0);
  });

  it('should return false when item does not exist in cart', async () => {
    // Try to remove item that was never added to cart
    const result = await removeFromCart(buyerId, listingId1);

    expect(result).toBe(false);
  });

  it('should only remove specific item for specific buyer', async () => {
    // Create another buyer
    const anotherBuyers = await db.insert(usersTable)
      .values({
        email: 'buyer2@test.com',
        password_hash: 'hashed_password',
        role: 'buyer',
        full_name: 'Another Buyer'
      })
      .returning()
      .execute();

    const anotherBuyerId = anotherBuyers[0].id;

    // Add same listing to both buyers' carts
    await db.insert(cartItemsTable)
      .values([
        {
          buyer_id: buyerId,
          listing_id: listingId1
        },
        {
          buyer_id: anotherBuyerId,
          listing_id: listingId1
        }
      ])
      .execute();

    // Remove item from first buyer's cart
    const result = await removeFromCart(buyerId, listingId1);

    expect(result).toBe(true);

    // Verify only first buyer's item was removed
    const buyer1Cart = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.buyer_id, buyerId))
      .execute();

    const buyer2Cart = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.buyer_id, anotherBuyerId))
      .execute();

    expect(buyer1Cart).toHaveLength(0);
    expect(buyer2Cart).toHaveLength(1);
    expect(buyer2Cart[0].listing_id).toBe(listingId1);
  });

  it('should only remove specific listing from buyer cart', async () => {
    // Add multiple items to cart
    await db.insert(cartItemsTable)
      .values([
        {
          buyer_id: buyerId,
          listing_id: listingId1
        },
        {
          buyer_id: buyerId,
          listing_id: listingId2
        }
      ])
      .execute();

    // Remove only one item
    const result = await removeFromCart(buyerId, listingId1);

    expect(result).toBe(true);

    // Verify only specific item was removed
    const remainingItems = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.buyer_id, buyerId))
      .execute();

    expect(remainingItems).toHaveLength(1);
    expect(remainingItems[0].listing_id).toBe(listingId2);
  });

  it('should handle non-existent buyer gracefully', async () => {
    const nonExistentBuyerId = 99999;

    const result = await removeFromCart(nonExistentBuyerId, listingId1);

    expect(result).toBe(false);
  });

  it('should handle non-existent listing gracefully', async () => {
    const nonExistentListingId = 99999;

    const result = await removeFromCart(buyerId, nonExistentListingId);

    expect(result).toBe(false);
  });

  it('should maintain cart data integrity after removal', async () => {
    // Add item to cart
    const cartItems = await db.insert(cartItemsTable)
      .values({
        buyer_id: buyerId,
        listing_id: listingId1
      })
      .returning()
      .execute();

    const originalCreatedAt = cartItems[0].created_at;

    // Remove item
    await removeFromCart(buyerId, listingId1);

    // Add same item back
    const newCartItems = await db.insert(cartItemsTable)
      .values({
        buyer_id: buyerId,
        listing_id: listingId1
      })
      .returning()
      .execute();

    // Verify it's a new record with different created_at
    expect(newCartItems[0].id).not.toBe(cartItems[0].id);
    expect(newCartItems[0].created_at > originalCreatedAt).toBe(true);
  });
});