import { db } from '../db';
import { ordersTable, orderItemsTable, listingsTable, cartItemsTable, transactionsTable, usersTable } from '../db/schema';
import { type CreateOrderInput, type OrderWithItems } from '../schema';
import { eq, inArray, and } from 'drizzle-orm';

export async function createOrder(input: CreateOrderInput): Promise<OrderWithItems> {
  try {
    // Verify buyer exists
    const buyer = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, input.buyer_id))
      .execute();
    
    if (buyer.length === 0) {
      throw new Error('Buyer not found');
    }

    // Get all requested listings that are available
    const listings = await db.select()
      .from(listingsTable)
      .where(
        and(
          inArray(listingsTable.id, input.listing_ids),
          eq(listingsTable.status, 'available')
        )
      )
      .execute();

    if (listings.length === 0) {
      throw new Error('No available listings found');
    }

    // Check if all requested listings are available
    if (listings.length !== input.listing_ids.length) {
      const foundIds = listings.map(l => l.id);
      const missingIds = input.listing_ids.filter(id => !foundIds.includes(id));
      throw new Error(`Some listings are not available or not found: ${missingIds.join(', ')}`);
    }

    // Verify buyer doesn't own any of these listings
    const ownedListings = listings.filter(listing => listing.seller_id === input.buyer_id);
    if (ownedListings.length > 0) {
      throw new Error('Cannot purchase your own listings');
    }

    // Calculate total amount
    const totalAmount = listings.reduce((sum, listing) => sum + parseFloat(listing.price), 0);

    // Create the order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: input.buyer_id,
        total_amount: totalAmount.toString(),
        status: 'pending'
      })
      .returning()
      .execute();

    const order = orderResult[0];

    // Create order items
    const orderItemsData = listings.map(listing => ({
      order_id: order.id,
      listing_id: listing.id,
      price: listing.price
    }));

    const orderItemsResult = await db.insert(orderItemsTable)
      .values(orderItemsData)
      .returning()
      .execute();

    // Create escrow transactions for each seller
    const sellerTransactions = new Map<number, number>();
    
    // Group listings by seller and sum amounts
    listings.forEach(listing => {
      const sellerId = listing.seller_id;
      const currentAmount = sellerTransactions.get(sellerId) || 0;
      sellerTransactions.set(sellerId, currentAmount + parseFloat(listing.price));
    });

    // Create transactions for each seller
    const transactionPromises = Array.from(sellerTransactions.entries()).map(([sellerId, amount]) =>
      db.insert(transactionsTable)
        .values({
          order_id: order.id,
          seller_id: sellerId,
          amount: amount.toString(),
          status: 'held'
        })
        .execute()
    );

    await Promise.all(transactionPromises);

    // Remove items from cart if they exist
    if (input.listing_ids.length > 0) {
      await db.delete(cartItemsTable)
        .where(
          and(
            eq(cartItemsTable.buyer_id, input.buyer_id),
            inArray(cartItemsTable.listing_id, input.listing_ids)
          )
        )
        .execute();
    }

    // Build response with order items and listing details
    const orderItems = orderItemsResult.map(item => {
      const listing = listings.find(l => l.id === item.listing_id)!;
      return {
        ...item,
        price: parseFloat(item.price),
        listing: {
          ...listing,
          price: parseFloat(listing.price)
        }
      };
    });

    return {
      ...order,
      total_amount: parseFloat(order.total_amount),
      items: orderItems
    };
  } catch (error) {
    console.error('Order creation failed:', error);
    throw error;
  }
}