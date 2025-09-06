import { db } from '../db';
import { withdrawalRequestsTable, transactionsTable, usersTable } from '../db/schema';
import { type CreateWithdrawalRequestInput, type WithdrawalRequest } from '../schema';
import { eq, and, sum } from 'drizzle-orm';

export async function createWithdrawalRequest(input: CreateWithdrawalRequestInput): Promise<WithdrawalRequest> {
  try {
    // First, verify the seller exists
    const seller = await db.select()
      .from(usersTable)
      .where(and(
        eq(usersTable.id, input.seller_id),
        eq(usersTable.role, 'seller')
      ))
      .execute();

    if (seller.length === 0) {
      throw new Error('Seller not found or invalid role');
    }

    // Calculate available balance for the seller
    // Available balance = sum of released transactions - sum of approved/completed withdrawals
    const releasedTransactions = await db.select({
      total: sum(transactionsTable.amount)
    })
      .from(transactionsTable)
      .where(and(
        eq(transactionsTable.seller_id, input.seller_id),
        eq(transactionsTable.status, 'released')
      ))
      .execute();

    const withdrawnAmount = await db.select({
      total: sum(withdrawalRequestsTable.amount)
    })
      .from(withdrawalRequestsTable)
      .where(and(
        eq(withdrawalRequestsTable.seller_id, input.seller_id),
        eq(withdrawalRequestsTable.status, 'completed')
      ))
      .execute();

    // Convert string amounts to numbers (numeric fields come back as strings)
    const totalReleased = releasedTransactions[0]?.total ? parseFloat(releasedTransactions[0].total) : 0;
    const totalWithdrawn = withdrawnAmount[0]?.total ? parseFloat(withdrawnAmount[0].total) : 0;
    const availableBalance = totalReleased - totalWithdrawn;

    // Check if seller has sufficient balance
    if (availableBalance < input.amount) {
      throw new Error(`Insufficient balance. Available: ${availableBalance}, Requested: ${input.amount}`);
    }

    // Create the withdrawal request
    const result = await db.insert(withdrawalRequestsTable)
      .values({
        seller_id: input.seller_id,
        amount: input.amount.toString(), // Convert number to string for numeric column
        status: 'pending'
      })
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const withdrawalRequest = result[0];
    return {
      ...withdrawalRequest,
      amount: parseFloat(withdrawalRequest.amount) // Convert string back to number
    };
  } catch (error) {
    console.error('Withdrawal request creation failed:', error);
    throw error;
  }
}