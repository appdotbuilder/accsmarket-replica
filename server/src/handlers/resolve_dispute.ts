import { db } from '../db';
import { ordersTable, transactionsTable } from '../db/schema';
import { eq, and } from 'drizzle-orm';

export async function resolveDispute(orderId: number, resolution: 'refund' | 'release'): Promise<boolean> {
  try {
    // Start transaction to ensure atomicity
    const result = await db.transaction(async (tx) => {
      // Check if order exists and is in disputed status
      const orders = await tx.select()
        .from(ordersTable)
        .where(eq(ordersTable.id, orderId))
        .execute();

      if (orders.length === 0) {
        throw new Error('Order not found');
      }

      const order = orders[0];
      if (order.status !== 'disputed') {
        throw new Error('Order is not in disputed status');
      }

      // Find associated transaction
      const transactions = await tx.select()
        .from(transactionsTable)
        .where(
          and(
            eq(transactionsTable.order_id, orderId),
            eq(transactionsTable.status, 'held')
          )
        )
        .execute();

      if (transactions.length === 0) {
        throw new Error('No held transaction found for this order');
      }

      // Update transaction status based on resolution
      const transactionStatus = resolution === 'refund' ? 'refunded' : 'released';
      await tx.update(transactionsTable)
        .set({
          status: transactionStatus,
          updated_at: new Date()
        })
        .where(eq(transactionsTable.order_id, orderId))
        .execute();

      // Update order status based on resolution
      const orderStatus = resolution === 'refund' ? 'cancelled' : 'completed';
      await tx.update(ordersTable)
        .set({
          status: orderStatus,
          updated_at: new Date()
        })
        .where(eq(ordersTable.id, orderId))
        .execute();

      return true;
    });

    return result;
  } catch (error) {
    console.error('Dispute resolution failed:', error);
    return false;
  }
}