import { db } from '../db';
import { listingsTable, usersTable } from '../db/schema';
import { type SearchListingsInput, type ListingWithSeller } from '../schema';
import { eq, and, gte, lte, ilike, desc, or, isNotNull, SQL } from 'drizzle-orm';

export async function getListings(input?: SearchListingsInput): Promise<ListingWithSeller[]> {
  try {
    // Build conditions array for filtering
    const conditions: SQL<unknown>[] = [];

    if (input) {
      // Filter by category
      if (input.category) {
        conditions.push(eq(listingsTable.category, input.category));
      }

      // Filter by minimum price
      if (input.min_price !== undefined) {
        conditions.push(gte(listingsTable.price, input.min_price.toString()));
      }

      // Filter by maximum price
      if (input.max_price !== undefined) {
        conditions.push(lte(listingsTable.price, input.max_price.toString()));
      }

      // Filter by minimum account age (only consider non-null values)
      if (input.min_account_age !== undefined) {
        conditions.push(
          and(
            isNotNull(listingsTable.account_age_months),
            gte(listingsTable.account_age_months, input.min_account_age)
          )!
        );
      }

      // Filter by search term (search in title and description)
      if (input.search_term) {
        const searchPattern = `%${input.search_term}%`;
        conditions.push(
          or(
            ilike(listingsTable.title, searchPattern),
            ilike(listingsTable.description, searchPattern)
          )!
        );
      }

      // Filter by listing status (default to 'available' if not specified)
      if (input.status) {
        conditions.push(eq(listingsTable.status, input.status));
      } else {
        // Default to only available listings for public browsing
        conditions.push(eq(listingsTable.status, 'available'));
      }
    } else {
      // If no input provided, default to available listings only
      conditions.push(eq(listingsTable.status, 'available'));
    }

    // Build the complete query with conditions
    const whereCondition = conditions.length === 1 ? conditions[0] : and(...conditions)!;
    
    const results = await db.select({
      // Select listing fields (excluding encrypted_credentials for security)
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
      // Select seller fields (excluding password_hash)
      seller: {
        id: usersTable.id,
        email: usersTable.email,
        role: usersTable.role,
        full_name: usersTable.full_name,
        created_at: usersTable.created_at,
        updated_at: usersTable.updated_at
      }
    })
    .from(listingsTable)
    .innerJoin(usersTable, eq(listingsTable.seller_id, usersTable.id))
    .where(whereCondition)
    .orderBy(desc(listingsTable.created_at))
    .execute();

    // Transform results to match ListingWithSeller schema
    return results.map(result => ({
      id: result.id,
      seller_id: result.seller_id,
      title: result.title,
      description: result.description,
      category: result.category,
      price: parseFloat(result.price), // Convert numeric string to number
      status: result.status,
      account_age_months: result.account_age_months,
      created_at: result.created_at,
      updated_at: result.updated_at,
      seller: result.seller
    }));

  } catch (error) {
    console.error('Failed to get listings:', error);
    throw error;
  }
}