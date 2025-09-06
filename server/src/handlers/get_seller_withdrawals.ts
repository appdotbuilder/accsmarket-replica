import { db } from '../db';
import { withdrawalRequestsTable } from '../db/schema';
import { type WithdrawalRequest } from '../schema';
import { eq, desc } from 'drizzle-orm';

export async function getSellerWithdrawals(sellerId: number): Promise<WithdrawalRequest[]> {
  try {
    // Query withdrawal requests for the seller, ordered by most recent first
    const results = await db.select()
      .from(withdrawalRequestsTable)
      .where(eq(withdrawalRequestsTable.seller_id, sellerId))
      .orderBy(desc(withdrawalRequestsTable.created_at))
      .execute();

    // Convert numeric fields back to numbers before returning
    return results.map(withdrawal => ({
      ...withdrawal,
      amount: parseFloat(withdrawal.amount) // Convert string back to number
    }));
  } catch (error) {
    console.error('Failed to fetch seller withdrawals:', error);
    throw error;
  }
}