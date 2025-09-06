import { db } from '../db';
import { transactionsTable, withdrawalRequestsTable } from '../db/schema';
import { eq, sum, and } from 'drizzle-orm';

export async function getSellerBalance(sellerId: number): Promise<number> {
  try {
    // Calculate total released funds from transactions
    const releasedFundsResult = await db
      .select({ total: sum(transactionsTable.amount) })
      .from(transactionsTable)
      .where(
        and(
          eq(transactionsTable.seller_id, sellerId),
          eq(transactionsTable.status, 'released')
        )
      )
      .execute();

    const releasedFunds = releasedFundsResult[0]?.total || '0';

    // Calculate total completed withdrawals
    const withdrawnFundsResult = await db
      .select({ total: sum(withdrawalRequestsTable.amount) })
      .from(withdrawalRequestsTable)
      .where(
        and(
          eq(withdrawalRequestsTable.seller_id, sellerId),
          eq(withdrawalRequestsTable.status, 'completed')
        )
      )
      .execute();

    const withdrawnFunds = withdrawnFundsResult[0]?.total || '0';

    // Calculate available balance (released funds - withdrawn funds)
    const availableBalance = parseFloat(releasedFunds) - parseFloat(withdrawnFunds);

    // Round to 2 decimal places to handle floating point precision issues
    const roundedBalance = Math.round(availableBalance * 100) / 100;

    // Ensure balance is never negative
    return Math.max(0, roundedBalance);
  } catch (error) {
    console.error('Failed to calculate seller balance:', error);
    throw error;
  }
}