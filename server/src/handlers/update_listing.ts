import { db } from '../db';
import { listingsTable } from '../db/schema';
import { type UpdateListingInput, type Listing } from '../schema';
import { eq, and } from 'drizzle-orm';

export const updateListing = async (input: UpdateListingInput): Promise<Listing> => {
  try {
    // First, check if the listing exists
    const existingListing = await db.select()
      .from(listingsTable)
      .where(eq(listingsTable.id, input.id))
      .execute();

    if (existingListing.length === 0) {
      throw new Error(`Listing with id ${input.id} not found`);
    }

    // Build update object with only provided fields
    const updateData: any = {
      updated_at: new Date() // Always update timestamp
    };

    if (input.title !== undefined) {
      updateData.title = input.title;
    }

    if (input.description !== undefined) {
      updateData.description = input.description;
    }

    if (input.category !== undefined) {
      updateData.category = input.category;
    }

    if (input.price !== undefined) {
      updateData.price = input.price.toString(); // Convert number to string for numeric column
    }

    if (input.status !== undefined) {
      updateData.status = input.status;
    }

    if (input.account_age_months !== undefined) {
      updateData.account_age_months = input.account_age_months;
    }

    // Perform the update
    const result = await db.update(listingsTable)
      .set(updateData)
      .where(eq(listingsTable.id, input.id))
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const listing = result[0];
    return {
      ...listing,
      price: parseFloat(listing.price) // Convert string back to number
    };
  } catch (error) {
    console.error('Listing update failed:', error);
    throw error;
  }
};