import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, withdrawalRequestsTable } from '../db/schema';
import { getSellerWithdrawals } from '../handlers/get_seller_withdrawals';
import { eq } from 'drizzle-orm';

describe('getSellerWithdrawals', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when seller has no withdrawals', async () => {
    // Create a seller user first
    const seller = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const result = await getSellerWithdrawals(seller[0].id);

    expect(result).toEqual([]);
  });

  it('should return withdrawal requests for specific seller', async () => {
    // Create two seller users
    const users = await db.insert(usersTable)
      .values([
        {
          email: 'seller1@test.com',
          password_hash: 'hashed_password',
          role: 'seller',
          full_name: 'Seller One'
        },
        {
          email: 'seller2@test.com',
          password_hash: 'hashed_password',
          role: 'seller',
          full_name: 'Seller Two'
        }
      ])
      .returning()
      .execute();

    const sellerId1 = users[0].id;
    const sellerId2 = users[1].id;

    // Create withdrawal requests for both sellers
    await db.insert(withdrawalRequestsTable)
      .values([
        {
          seller_id: sellerId1,
          amount: '100.50',
          status: 'pending'
        },
        {
          seller_id: sellerId1,
          amount: '250.00',
          status: 'approved'
        },
        {
          seller_id: sellerId2,
          amount: '75.25',
          status: 'completed'
        }
      ])
      .execute();

    const result = await getSellerWithdrawals(sellerId1);

    expect(result).toHaveLength(2);
    expect(result[0].seller_id).toEqual(sellerId1);
    expect(result[1].seller_id).toEqual(sellerId1);
    
    // Verify numeric conversion
    expect(typeof result[0].amount).toBe('number');
    expect(typeof result[1].amount).toBe('number');
    
    // Check that amounts are correctly converted
    const amounts = result.map(w => w.amount).sort();
    expect(amounts).toEqual([100.5, 250]);
  });

  it('should return withdrawals ordered by created_at descending', async () => {
    // Create seller user
    const seller = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = seller[0].id;

    // Create withdrawals with different timestamps
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Insert in non-chronological order to test sorting
    await db.insert(withdrawalRequestsTable)
      .values([
        {
          seller_id: sellerId,
          amount: '50.00',
          status: 'pending',
          created_at: yesterday
        },
        {
          seller_id: sellerId,
          amount: '150.00',
          status: 'approved',
          created_at: tomorrow
        },
        {
          seller_id: sellerId,
          amount: '100.00',
          status: 'completed',
          created_at: now
        }
      ])
      .execute();

    const result = await getSellerWithdrawals(sellerId);

    expect(result).toHaveLength(3);
    
    // Should be ordered by created_at descending (most recent first)
    expect(result[0].created_at >= result[1].created_at).toBe(true);
    expect(result[1].created_at >= result[2].created_at).toBe(true);
    
    // Check specific order
    expect(result[0].amount).toEqual(150); // tomorrow
    expect(result[1].amount).toEqual(100); // now
    expect(result[2].amount).toEqual(50);  // yesterday
  });

  it('should handle different withdrawal statuses', async () => {
    // Create seller user
    const seller = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = seller[0].id;

    // Create withdrawals with all possible statuses
    await db.insert(withdrawalRequestsTable)
      .values([
        {
          seller_id: sellerId,
          amount: '100.00',
          status: 'pending'
        },
        {
          seller_id: sellerId,
          amount: '200.00',
          status: 'approved'
        },
        {
          seller_id: sellerId,
          amount: '300.00',
          status: 'completed'
        },
        {
          seller_id: sellerId,
          amount: '150.00',
          status: 'rejected'
        }
      ])
      .execute();

    const result = await getSellerWithdrawals(sellerId);

    expect(result).toHaveLength(4);
    
    const statuses = result.map(w => w.status).sort();
    expect(statuses).toEqual(['approved', 'completed', 'pending', 'rejected']);
  });

  it('should save withdrawal requests to database correctly', async () => {
    // Create seller user
    const seller = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashed_password',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();

    const sellerId = seller[0].id;

    // Create a withdrawal request
    const insertedWithdrawal = await db.insert(withdrawalRequestsTable)
      .values({
        seller_id: sellerId,
        amount: '299.99',
        status: 'approved'
      })
      .returning()
      .execute();

    // Verify data was saved correctly in database
    const dbWithdrawals = await db.select()
      .from(withdrawalRequestsTable)
      .where(eq(withdrawalRequestsTable.id, insertedWithdrawal[0].id))
      .execute();

    expect(dbWithdrawals).toHaveLength(1);
    expect(dbWithdrawals[0].seller_id).toEqual(sellerId);
    expect(parseFloat(dbWithdrawals[0].amount)).toEqual(299.99);
    expect(dbWithdrawals[0].status).toEqual('approved');
    expect(dbWithdrawals[0].created_at).toBeInstanceOf(Date);
    expect(dbWithdrawals[0].updated_at).toBeInstanceOf(Date);

    // Now test the handler returns the same data
    const result = await getSellerWithdrawals(sellerId);
    
    expect(result).toHaveLength(1);
    expect(result[0].id).toEqual(insertedWithdrawal[0].id);
    expect(result[0].amount).toEqual(299.99);
    expect(result[0].status).toEqual('approved');
  });

  it('should handle non-existent seller gracefully', async () => {
    const result = await getSellerWithdrawals(99999);
    
    expect(result).toEqual([]);
  });
});