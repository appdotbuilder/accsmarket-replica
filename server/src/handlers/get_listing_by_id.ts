import { db } from '../db';
import { listingsTable, usersTable } from '../db/schema';
import { type ListingWithSeller } from '../schema';
import { eq } from 'drizzle-orm';

export async function getListingById(id: number): Promise<ListingWithSeller | null> {
  try {
    // Query listing with seller information using join
    const results = await db.select({
      // Listing fields (excluding encrypted_credentials)
      id: listingsTable.id,
      seller_id: listingsTable.seller_id,
      title: listingsTable.title,
      description: listingsTable.description,
      category: listingsTable.category,
      price: listingsTable.price,
      status: listingsTable.status,
      account_age_months: listingsTable.account_age_months,
      created_at: listingsTable.created_at,
      updated_at: listingsTable.updated_at,
      // Seller fields (excluding password_hash)
      seller_id_ref: usersTable.id,
      seller_email: usersTable.email,
      seller_role: usersTable.role,
      seller_full_name: usersTable.full_name,
      seller_created_at: usersTable.created_at,
      seller_updated_at: usersTable.updated_at
    })
    .from(listingsTable)
    .innerJoin(usersTable, eq(listingsTable.seller_id, usersTable.id))
    .where(eq(listingsTable.id, id))
    .execute();

    if (results.length === 0) {
      return null;
    }

    const result = results[0];
    
    // Transform the joined result into ListingWithSeller format
    return {
      id: result.id,
      seller_id: result.seller_id,
      title: result.title,
      description: result.description,
      category: result.category,
      price: parseFloat(result.price), // Convert numeric field to number
      status: result.status,
      account_age_months: result.account_age_months,
      created_at: result.created_at,
      updated_at: result.updated_at,
      seller: {
        id: result.seller_id_ref,
        email: result.seller_email,
        role: result.seller_role,
        full_name: result.seller_full_name,
        created_at: result.seller_created_at,
        updated_at: result.seller_updated_at
      }
    };
  } catch (error) {
    console.error('Failed to get listing by ID:', error);
    throw error;
  }
}