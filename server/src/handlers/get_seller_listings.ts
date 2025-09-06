import { db } from '../db';
import { listingsTable } from '../db/schema';
import { type Listing } from '../schema';
import { eq, desc } from 'drizzle-orm';

export const getSellerListings = async (sellerId: number): Promise<Listing[]> => {
  try {
    // Fetch all listings for the seller, ordered by most recent first
    const results = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.seller_id, sellerId))
      .orderBy(desc(listingsTable.created_at))
      .execute();

    // Convert numeric fields back to numbers before returning
    return results.map(listing => ({
      ...listing,
      price: parseFloat(listing.price)
    }));
  } catch (error) {
    console.error('Failed to fetch seller listings:', error);
    throw error;
  }
};