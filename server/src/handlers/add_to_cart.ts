import { db } from '../db';
import { cartItemsTable, listingsTable, usersTable } from '../db/schema';
import { type AddToCartInput, type CartItem } from '../schema';
import { eq, and } from 'drizzle-orm';

export async function addToCart(input: AddToCartInput): Promise<CartItem> {
  try {
    // Verify buyer exists
    const buyer = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, input.buyer_id))
      .execute();

    if (buyer.length === 0) {
      throw new Error('Buyer not found');
    }

    // Verify listing exists and is available
    const listing = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, input.listing_id))
      .execute();

    if (listing.length === 0) {
      throw new Error('Listing not found');
    }

    if (listing[0].status !== 'available') {
      throw new Error('Listing is not available');
    }

    // Check if item is already in cart
    const existingCartItem = await db.select()
      .from(cartItemsTable)
      .where(and(
        eq(cartItemsTable.buyer_id, input.buyer_id),
        eq(cartItemsTable.listing_id, input.listing_id)
      ))
      .execute();

    if (existingCartItem.length > 0) {
      throw new Error('Item already in cart');
    }

    // Add item to cart
    const result = await db.insert(cartItemsTable)
      .values({
        buyer_id: input.buyer_id,
        listing_id: input.listing_id
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Add to cart failed:', error);
    throw error;
  }
}