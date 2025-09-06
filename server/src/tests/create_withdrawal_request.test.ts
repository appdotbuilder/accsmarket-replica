import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, withdrawalRequestsTable, transactionsTable, ordersTable } from '../db/schema';
import { type CreateWithdrawalRequestInput } from '../schema';
import { createWithdrawalRequest } from '../handlers/create_withdrawal_request';
import { eq } from 'drizzle-orm';

// Test input
const testInput: CreateWithdrawalRequestInput = {
  seller_id: 1,
  amount: 50.00
};

describe('createWithdrawalRequest', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Helper function to create a seller user
  const createSeller = async (id: number = 1) => {
    await db.insert(usersTable)
      .values({
        id,
        email: `seller${id}@test.com`,
        password_hash: 'hashedpassword',
        role: 'seller',
        full_name: `Test Seller ${id}`
      })
      .execute();
  };

  // Helper function to create a buyer user
  const createBuyer = async (id: number = 2) => {
    await db.insert(usersTable)
      .values({
        id,
        email: `buyer${id}@test.com`,
        password_hash: 'hashedpassword',
        role: 'buyer',
        full_name: `Test Buyer ${id}`
      })
      .execute();
  };

  // Helper function to create released transactions (simulate available balance)
  const createReleasedTransaction = async (sellerId: number, amount: number, orderId: number = 1) => {
    // Create an order first (required for foreign key)
    await createBuyer();
    await db.insert(ordersTable)
      .values({
        id: orderId,
        buyer_id: 2,
        total_amount: amount.toString(),
        status: 'completed'
      })
      .execute();

    await db.insert(transactionsTable)
      .values({
        order_id: orderId,
        seller_id: sellerId,
        amount: amount.toString(),
        status: 'released'
      })
      .execute();
  };

  // Helper function to create completed withdrawal request (simulate withdrawn balance)
  const createCompletedWithdrawal = async (sellerId: number, amount: number) => {
    await db.insert(withdrawalRequestsTable)
      .values({
        seller_id: sellerId,
        amount: amount.toString(),
        status: 'completed'
      })
      .execute();
  };

  it('should create a withdrawal request successfully', async () => {
    await createSeller();
    await createReleasedTransaction(1, 100.00); // Create available balance

    const result = await createWithdrawalRequest(testInput);

    // Verify basic fields
    expect(result.seller_id).toEqual(1);
    expect(result.amount).toEqual(50.00);
    expect(result.status).toEqual('pending');
    expect(result.id).toBeDefined();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
    expect(typeof result.amount).toBe('number');
  });

  it('should save withdrawal request to database', async () => {
    await createSeller();
    await createReleasedTransaction(1, 100.00);

    const result = await createWithdrawalRequest(testInput);

    // Query database to verify insertion
    const withdrawalRequests = await db.select()
      .from(withdrawalRequestsTable)
      .where(eq(withdrawalRequestsTable.id, result.id))
      .execute();

    expect(withdrawalRequests).toHaveLength(1);
    expect(withdrawalRequests[0].seller_id).toEqual(1);
    expect(parseFloat(withdrawalRequests[0].amount)).toEqual(50.00);
    expect(withdrawalRequests[0].status).toEqual('pending');
    expect(withdrawalRequests[0].created_at).toBeInstanceOf(Date);
    expect(withdrawalRequests[0].updated_at).toBeInstanceOf(Date);
  });

  it('should throw error when seller does not exist', async () => {
    await expect(createWithdrawalRequest(testInput))
      .rejects.toThrow(/seller not found/i);
  });

  it('should throw error when user is not a seller', async () => {
    // Create a buyer instead of seller
    await createBuyer(1);

    await expect(createWithdrawalRequest(testInput))
      .rejects.toThrow(/seller not found.*invalid role/i);
  });

  it('should throw error when insufficient balance', async () => {
    await createSeller();
    await createReleasedTransaction(1, 30.00); // Only $30 available

    const largeWithdrawalInput: CreateWithdrawalRequestInput = {
      seller_id: 1,
      amount: 50.00 // Requesting more than available
    };

    await expect(createWithdrawalRequest(largeWithdrawalInput))
      .rejects.toThrow(/insufficient balance.*available.*30.*requested.*50/i);
  });

  it('should calculate available balance correctly with multiple transactions', async () => {
    await createSeller();
    await createBuyer(); // Create buyer once for all transactions
    
    // Create multiple released transactions with different order IDs
    await db.insert(ordersTable)
      .values([
        { id: 1, buyer_id: 2, total_amount: '100.00', status: 'completed' },
        { id: 2, buyer_id: 2, total_amount: '75.00', status: 'completed' },
        { id: 3, buyer_id: 2, total_amount: '25.00', status: 'completed' }
      ])
      .execute();

    await db.insert(transactionsTable)
      .values([
        { order_id: 1, seller_id: 1, amount: '100.00', status: 'released' },
        { order_id: 2, seller_id: 1, amount: '75.00', status: 'released' },
        { order_id: 3, seller_id: 1, amount: '25.00', status: 'released' }
      ])
      .execute();
    // Total released: $200

    // Create some completed withdrawals
    await createCompletedWithdrawal(1, 80.00);
    await createCompletedWithdrawal(1, 20.00);
    // Total withdrawn: $100

    // Available balance should be $200 - $100 = $100
    const withdrawalInput: CreateWithdrawalRequestInput = {
      seller_id: 1,
      amount: 100.00 // Should be exactly the available balance
    };

    const result = await createWithdrawalRequest(withdrawalInput);
    expect(result.amount).toEqual(100.00);
  });

  it('should allow withdrawal when balance is exactly sufficient', async () => {
    await createSeller();
    await createReleasedTransaction(1, 50.00); // Exactly $50 available

    const exactWithdrawalInput: CreateWithdrawalRequestInput = {
      seller_id: 1,
      amount: 50.00 // Exactly matches available balance
    };

    const result = await createWithdrawalRequest(exactWithdrawalInput);
    expect(result.amount).toEqual(50.00);
    expect(result.status).toEqual('pending');
  });

  it('should handle zero available balance correctly', async () => {
    await createSeller();
    // No released transactions = $0 available balance

    const withdrawalInput: CreateWithdrawalRequestInput = {
      seller_id: 1,
      amount: 10.00
    };

    await expect(createWithdrawalRequest(withdrawalInput))
      .rejects.toThrow(/insufficient balance.*available.*0.*requested.*10/i);
  });

  it('should ignore pending/held transactions when calculating balance', async () => {
    await createSeller();
    await createBuyer();

    // Create order for foreign key constraint
    await db.insert(ordersTable)
      .values({
        id: 1,
        buyer_id: 2,
        total_amount: '100.00',
        status: 'pending'
      })
      .execute();

    // Create held transaction (should not count towards available balance)
    await db.insert(transactionsTable)
      .values({
        order_id: 1,
        seller_id: 1,
        amount: '100.00',
        status: 'held'
      })
      .execute();

    const withdrawalInput: CreateWithdrawalRequestInput = {
      seller_id: 1,
      amount: 10.00
    };

    await expect(createWithdrawalRequest(withdrawalInput))
      .rejects.toThrow(/insufficient balance.*available.*0.*requested.*10/i);
  });
});