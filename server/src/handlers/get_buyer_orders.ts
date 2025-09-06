import { db } from '../db';
import { ordersTable, orderItemsTable, listingsTable } from '../db/schema';
import { type OrderWithItems } from '../schema';
import { eq } from 'drizzle-orm';

export async function getBuyerOrders(buyerId: number): Promise<OrderWithItems[]> {
  try {
    // Fetch orders with order items and listing details in a single query
    const results = await db.select()
      .from(ordersTable)
      .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.order_id))
      .innerJoin(listingsTable, eq(orderItemsTable.listing_id, listingsTable.id))
      .where(eq(ordersTable.buyer_id, buyerId))
      .execute();

    // Group results by order ID to build the nested structure
    const ordersMap = new Map<number, OrderWithItems>();

    results.forEach(result => {
      const order = result.orders;
      const orderItem = result.order_items;
      const listing = result.listings;

      // Convert numeric fields from strings to numbers
      const processedOrder = {
        ...order,
        total_amount: parseFloat(order.total_amount)
      };

      // Remove encrypted_credentials from listing for security and convert price
      const { encrypted_credentials, ...listingWithoutCredentials } = listing;
      
      const processedOrderItem = {
        ...orderItem,
        price: parseFloat(orderItem.price),
        listing: {
          ...listingWithoutCredentials,
          price: parseFloat(listingWithoutCredentials.price)
        }
      };

      if (ordersMap.has(order.id)) {
        // Add item to existing order
        ordersMap.get(order.id)!.items.push(processedOrderItem);
      } else {
        // Create new order entry
        ordersMap.set(order.id, {
          ...processedOrder,
          items: [processedOrderItem]
        });
      }
    });

    // Convert map to array and sort by created_at descending (most recent first)
    return Array.from(ordersMap.values()).sort((a, b) => 
      b.created_at.getTime() - a.created_at.getTime()
    );
  } catch (error) {
    console.error('Failed to fetch buyer orders:', error);
    throw error;
  }
}