import { db } from '../db';
import { cartItemsTable, listingsTable, usersTable } from '../db/schema';
import { type CartItem } from '../schema';
import { eq } from 'drizzle-orm';

export async function getCartItems(buyerId: number): Promise<CartItem[]> {
  try {
    // Query cart items with joined listing and seller details
    const results = await db.select()
      .from(cartItemsTable)
      .innerJoin(listingsTable, eq(cartItemsTable.listing_id, listingsTable.id))
      .innerJoin(usersTable, eq(listingsTable.seller_id, usersTable.id))
      .where(eq(cartItemsTable.buyer_id, buyerId))
      .execute();

    // Map results to CartItem format with listing details
    return results.map(result => ({
      id: result.cart_items.id,
      buyer_id: result.cart_items.buyer_id,
      listing_id: result.cart_items.listing_id,
      created_at: result.cart_items.created_at,
      // Include listing details for display
      listing: {
        id: result.listings.id,
        seller_id: result.listings.seller_id,
        title: result.listings.title,
        description: result.listings.description,
        category: result.listings.category,
        price: parseFloat(result.listings.price), // Convert numeric to number
        status: result.listings.status,
        account_age_months: result.listings.account_age_months,
        created_at: result.listings.created_at,
        updated_at: result.listings.updated_at,
        // Include seller info but exclude sensitive data
        seller: {
          id: result.users.id,
          email: result.users.email,
          role: result.users.role,
          full_name: result.users.full_name,
          created_at: result.users.created_at,
          updated_at: result.users.updated_at
        }
      }
    } as CartItem & { listing: any }));
  } catch (error) {
    console.error('Failed to fetch cart items:', error);
    throw error;
  }
}