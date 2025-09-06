import { db } from '../db';
import { cartItemsTable } from '../db/schema';
import { eq, and } from 'drizzle-orm';

export async function removeFromCart(buyerId: number, listingId: number): Promise<boolean> {
  try {
    // Remove the specific cart item for this buyer and listing
    const result = await db.delete(cartItemsTable)
      .where(
        and(
          eq(cartItemsTable.buyer_id, buyerId),
          eq(cartItemsTable.listing_id, listingId)
        )
      )
      .execute();

    // Check if any rows were deleted
    // The result should have a count property indicating affected rows
    return (result as any).rowCount > 0;
  } catch (error) {
    console.error('Remove from cart failed:', error);
    throw error;
  }
}