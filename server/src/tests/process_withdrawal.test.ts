import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, withdrawalRequestsTable } from '../db/schema';
import { type UpdateWithdrawalRequestInput } from '../schema';
import { processWithdrawal } from '../handlers/process_withdrawal';
import { eq } from 'drizzle-orm';

describe('processWithdrawal', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let sellerId: number;
  let withdrawalRequestId: number;

  beforeEach(async () => {
    // Create a seller user
    const sellerResult = await db.insert(usersTable)
      .values({
        email: 'seller@example.com',
        password_hash: 'hashedpassword',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    sellerId = sellerResult[0].id;

    // Create a pending withdrawal request
    const withdrawalResult = await db.insert(withdrawalRequestsTable)
      .values({
        seller_id: sellerId,
        amount: '150.00',
        status: 'pending'
      })
      .returning()
      .execute();

    withdrawalRequestId = withdrawalResult[0].id;
  });

  it('should approve a pending withdrawal request', async () => {
    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'approved'
    };

    const result = await processWithdrawal(input);

    expect(result.id).toEqual(withdrawalRequestId);
    expect(result.seller_id).toEqual(sellerId);
    expect(result.amount).toEqual(150.00);
    expect(typeof result.amount).toEqual('number');
    expect(result.status).toEqual('approved');
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should complete a pending withdrawal request', async () => {
    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'completed'
    };

    const result = await processWithdrawal(input);

    expect(result.status).toEqual('completed');
    expect(result.amount).toEqual(150.00);
    expect(typeof result.amount).toEqual('number');
  });

  it('should reject a pending withdrawal request', async () => {
    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'rejected'
    };

    const result = await processWithdrawal(input);

    expect(result.status).toEqual('rejected');
    expect(result.amount).toEqual(150.00);
    expect(typeof result.amount).toEqual('number');
  });

  it('should update withdrawal request in database', async () => {
    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'approved'
    };

    await processWithdrawal(input);

    // Verify the update was persisted to the database
    const updatedRequests = await db.select()
      .from(withdrawalRequestsTable)
      .where(eq(withdrawalRequestsTable.id, withdrawalRequestId))
      .execute();

    expect(updatedRequests).toHaveLength(1);
    expect(updatedRequests[0].status).toEqual('approved');
    expect(parseFloat(updatedRequests[0].amount)).toEqual(150.00);
    expect(updatedRequests[0].updated_at).toBeInstanceOf(Date);
  });

  it('should throw error for non-existent withdrawal request', async () => {
    const input: UpdateWithdrawalRequestInput = {
      id: 99999,
      status: 'approved'
    };

    await expect(processWithdrawal(input)).rejects.toThrow(/withdrawal request with id 99999 not found/i);
  });

  it('should throw error when trying to update already approved request', async () => {
    // First approve the request
    await db.update(withdrawalRequestsTable)
      .set({ status: 'approved' })
      .where(eq(withdrawalRequestsTable.id, withdrawalRequestId))
      .execute();

    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'completed'
    };

    await expect(processWithdrawal(input)).rejects.toThrow(/cannot update withdrawal request with status 'approved'/i);
  });

  it('should throw error when trying to update already completed request', async () => {
    // First mark the request as completed
    await db.update(withdrawalRequestsTable)
      .set({ status: 'completed' })
      .where(eq(withdrawalRequestsTable.id, withdrawalRequestId))
      .execute();

    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'rejected'
    };

    await expect(processWithdrawal(input)).rejects.toThrow(/cannot update withdrawal request with status 'completed'/i);
  });

  it('should throw error when trying to update already rejected request', async () => {
    // First reject the request
    await db.update(withdrawalRequestsTable)
      .set({ status: 'rejected' })
      .where(eq(withdrawalRequestsTable.id, withdrawalRequestId))
      .execute();

    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'approved'
    };

    await expect(processWithdrawal(input)).rejects.toThrow(/cannot update withdrawal request with status 'rejected'/i);
  });

  it('should handle different withdrawal amounts correctly', async () => {
    // Create another withdrawal request with a different amount
    const largeWithdrawalResult = await db.insert(withdrawalRequestsTable)
      .values({
        seller_id: sellerId,
        amount: '999.99',
        status: 'pending'
      })
      .returning()
      .execute();

    const input: UpdateWithdrawalRequestInput = {
      id: largeWithdrawalResult[0].id,
      status: 'approved'
    };

    const result = await processWithdrawal(input);

    expect(result.amount).toEqual(999.99);
    expect(typeof result.amount).toEqual('number');
    expect(result.status).toEqual('approved');
  });

  it('should preserve all other fields when updating status', async () => {
    const input: UpdateWithdrawalRequestInput = {
      id: withdrawalRequestId,
      status: 'approved'
    };

    // Get original request details
    const originalRequest = await db.select()
      .from(withdrawalRequestsTable)
      .where(eq(withdrawalRequestsTable.id, withdrawalRequestId))
      .execute();

    const result = await processWithdrawal(input);

    // All fields except status and updated_at should remain the same
    expect(result.seller_id).toEqual(originalRequest[0].seller_id);
    expect(result.amount).toEqual(parseFloat(originalRequest[0].amount));
    expect(result.created_at).toEqual(originalRequest[0].created_at);
    expect(result.status).toEqual('approved'); // This should change
    expect(result.updated_at.getTime()).toBeGreaterThan(originalRequest[0].updated_at.getTime()); // This should be updated
  });
});