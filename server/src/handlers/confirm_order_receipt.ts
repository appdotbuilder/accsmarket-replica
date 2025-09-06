import { db } from '../db';
import { ordersTable, transactionsTable } from '../db/schema';
import { eq, and } from 'drizzle-orm';

export async function confirmOrderReceipt(orderId: number, buyerId: number): Promise<boolean> {
  try {
    // Start a transaction to ensure atomicity
    return await db.transaction(async (tx) => {
      // First, verify the order exists and belongs to the buyer
      const orders = await tx.select()
        .from(ordersTable)
        .where(and(
          eq(ordersTable.id, orderId),
          eq(ordersTable.buyer_id, buyerId)
        ))
        .execute();

      if (orders.length === 0) {
        throw new Error('Order not found or unauthorized');
      }

      const order = orders[0];

      // Check if order is in a valid state for completion
      if (order.status !== 'delivered') {
        throw new Error(`Cannot confirm receipt for order with status: ${order.status}`);
      }

      // Update order status to 'completed'
      await tx.update(ordersTable)
        .set({ 
          status: 'completed',
          updated_at: new Date()
        })
        .where(eq(ordersTable.id, orderId))
        .execute();

      // Release all escrow transactions for this order
      await tx.update(transactionsTable)
        .set({
          status: 'released',
          updated_at: new Date()
        })
        .where(and(
          eq(transactionsTable.order_id, orderId),
          eq(transactionsTable.status, 'held')
        ))
        .execute();

      return true;
    });
  } catch (error) {
    console.error('Order receipt confirmation failed:', error);
    throw error;
  }
}