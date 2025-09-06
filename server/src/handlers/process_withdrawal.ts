import { db } from '../db';
import { withdrawalRequestsTable } from '../db/schema';
import { type UpdateWithdrawalRequestInput, type WithdrawalRequest } from '../schema';
import { eq } from 'drizzle-orm';

export const processWithdrawal = async (input: UpdateWithdrawalRequestInput): Promise<WithdrawalRequest> => {
  try {
    // First, verify the withdrawal request exists
    const existingRequests = await db.select()
      .from(withdrawalRequestsTable)
      .where(eq(withdrawalRequestsTable.id, input.id))
      .execute();

    if (existingRequests.length === 0) {
      throw new Error(`Withdrawal request with id ${input.id} not found`);
    }

    const existingRequest = existingRequests[0];

    // Prevent updating already processed requests (approved, completed, or rejected)
    if (existingRequest.status !== 'pending') {
      throw new Error(`Cannot update withdrawal request with status '${existingRequest.status}'. Only pending requests can be processed.`);
    }

    // Update the withdrawal request status
    const result = await db.update(withdrawalRequestsTable)
      .set({ 
        status: input.status,
        updated_at: new Date()
      })
      .where(eq(withdrawalRequestsTable.id, input.id))
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const updatedRequest = result[0];
    return {
      ...updatedRequest,
      amount: parseFloat(updatedRequest.amount) // Convert string back to number
    };
  } catch (error) {
    console.error('Withdrawal request processing failed:', error);
    throw error;
  }
};