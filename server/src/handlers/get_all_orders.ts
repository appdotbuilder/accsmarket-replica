import { db } from '../db';
import { ordersTable, orderItemsTable, listingsTable } from '../db/schema';
import { type OrderWithItems } from '../schema';
import { eq } from 'drizzle-orm';

export const getAllOrders = async (): Promise<OrderWithItems[]> => {
  try {
    // Get all orders with their items and listings
    const results = await db.select()
      .from(ordersTable)
      .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.order_id))
      .innerJoin(listingsTable, eq(orderItemsTable.listing_id, listingsTable.id))
      .execute();

    // Group order items by order ID
    const ordersMap = new Map<number, OrderWithItems>();

    for (const result of results) {
      const orderId = result.orders.id;
      
      // Convert numeric fields back to numbers
      const orderData = {
        ...result.orders,
        total_amount: parseFloat(result.orders.total_amount)
      };

      const orderItem = {
        ...result.order_items,
        price: parseFloat(result.order_items.price),
        listing: {
          ...result.listings,
          price: parseFloat(result.listings.price)
        }
      };

      // Remove encrypted_credentials from listing to match OrderWithItems schema
      delete (orderItem.listing as any).encrypted_credentials;

      if (ordersMap.has(orderId)) {
        // Add item to existing order
        ordersMap.get(orderId)!.items.push(orderItem);
      } else {
        // Create new order with first item
        ordersMap.set(orderId, {
          ...orderData,
          items: [orderItem]
        });
      }
    }

    // Return orders sorted by creation date (newest first)
    return Array.from(ordersMap.values()).sort((a, b) => 
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  } catch (error) {
    console.error('Failed to fetch all orders:', error);
    throw error;
  }
};