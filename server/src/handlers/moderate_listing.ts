import { db } from '../db';
import { listingsTable } from '../db/schema';
import { eq } from 'drizzle-orm';

export async function moderateListing(listingId: number, action: 'delist' | 'approve'): Promise<boolean> {
  try {
    // Determine the new status based on the action
    const newStatus = action === 'delist' ? 'delisted' : 'available';
    
    // Update the listing status
    const result = await db.update(listingsTable)
      .set({ 
        status: newStatus,
        updated_at: new Date()
      })
      .where(eq(listingsTable.id, listingId))
      .returning()
      .execute();

    // Return true if the update was successful (at least one row affected)
    return result.length > 0;
  } catch (error) {
    console.error('Listing moderation failed:', error);
    throw error;
  }
}