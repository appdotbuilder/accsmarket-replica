import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, ordersTable, transactionsTable, listingsTable } from '../db/schema';
import { confirmOrderReceipt } from '../handlers/confirm_order_receipt';
import { eq, and } from 'drizzle-orm';

describe('confirmOrderReceipt', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let testBuyer: any;
  let testSeller: any;
  let testListing: any;
  let testOrder: any;
  let testTransaction: any;

  beforeEach(async () => {
    // Create test buyer
    const buyers = await db.insert(usersTable)
      .values({
        email: 'buyer@test.com',
        password_hash: 'hashedpassword',
        role: 'buyer',
        full_name: 'Test Buyer'
      })
      .returning()
      .execute();
    testBuyer = buyers[0];

    // Create test seller
    const sellers = await db.insert(usersTable)
      .values({
        email: 'seller@test.com',
        password_hash: 'hashedpassword',
        role: 'seller',
        full_name: 'Test Seller'
      })
      .returning()
      .execute();
    testSeller = sellers[0];

    // Create test listing
    const listings = await db.insert(listingsTable)
      .values({
        seller_id: testSeller.id,
        title: 'Test Account',
        description: 'A test account',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: 'encrypted_data',
        status: 'sold'
      })
      .returning()
      .execute();
    testListing = listings[0];

    // Create test order in 'delivered' status
    const orders = await db.insert(ordersTable)
      .values({
        buyer_id: testBuyer.id,
        total_amount: '99.99',
        status: 'delivered'
      })
      .returning()
      .execute();
    testOrder = orders[0];

    // Create test transaction in 'held' status
    const transactions = await db.insert(transactionsTable)
      .values({
        order_id: testOrder.id,
        seller_id: testSeller.id,
        amount: '99.99',
        status: 'held'
      })
      .returning()
      .execute();
    testTransaction = transactions[0];
  });

  it('should confirm order receipt and complete order', async () => {
    const result = await confirmOrderReceipt(testOrder.id, testBuyer.id);

    expect(result).toBe(true);

    // Verify order status is updated to 'completed'
    const orders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, testOrder.id))
      .execute();

    expect(orders).toHaveLength(1);
    expect(orders[0].status).toEqual('completed');
    expect(orders[0].updated_at).toBeInstanceOf(Date);
    expect(orders[0].updated_at > testOrder.updated_at).toBe(true);
  });

  it('should release escrow transactions', async () => {
    await confirmOrderReceipt(testOrder.id, testBuyer.id);

    // Verify transaction status is updated to 'released'
    const transactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, testOrder.id))
      .execute();

    expect(transactions).toHaveLength(1);
    expect(transactions[0].status).toEqual('released');
    expect(transactions[0].updated_at).toBeInstanceOf(Date);
    expect(transactions[0].updated_at > testTransaction.updated_at).toBe(true);
  });

  it('should throw error for non-existent order', async () => {
    const nonExistentOrderId = 99999;

    await expect(confirmOrderReceipt(nonExistentOrderId, testBuyer.id))
      .rejects.toThrow(/order not found or unauthorized/i);
  });

  it('should throw error for unauthorized buyer', async () => {
    // Create another buyer
    const otherBuyers = await db.insert(usersTable)
      .values({
        email: 'other@test.com',
        password_hash: 'hashedpassword',
        role: 'buyer',
        full_name: 'Other Buyer'
      })
      .returning()
      .execute();
    const otherBuyer = otherBuyers[0];

    await expect(confirmOrderReceipt(testOrder.id, otherBuyer.id))
      .rejects.toThrow(/order not found or unauthorized/i);
  });

  it('should throw error for order not in delivered status', async () => {
    // Update order to 'pending' status
    await db.update(ordersTable)
      .set({ status: 'pending' })
      .where(eq(ordersTable.id, testOrder.id))
      .execute();

    await expect(confirmOrderReceipt(testOrder.id, testBuyer.id))
      .rejects.toThrow(/cannot confirm receipt for order with status: pending/i);
  });

  it('should handle order with multiple transactions correctly', async () => {
    // Create additional transaction for the same order
    await db.insert(transactionsTable)
      .values({
        order_id: testOrder.id,
        seller_id: testSeller.id,
        amount: '50.00',
        status: 'held'
      })
      .execute();

    const result = await confirmOrderReceipt(testOrder.id, testBuyer.id);

    expect(result).toBe(true);

    // Verify all held transactions for the order are released
    const transactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, testOrder.id))
      .execute();

    expect(transactions).toHaveLength(2);
    transactions.forEach(transaction => {
      expect(transaction.status).toEqual('released');
      expect(parseFloat(transaction.amount)).toBeGreaterThan(0);
    });
  });

  it('should not affect already released transactions', async () => {
    // Create a transaction that is already released
    await db.insert(transactionsTable)
      .values({
        order_id: testOrder.id,
        seller_id: testSeller.id,
        amount: '25.00',
        status: 'released'
      })
      .execute();

    const result = await confirmOrderReceipt(testOrder.id, testBuyer.id);

    expect(result).toBe(true);

    // Verify only held transactions were updated
    const transactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, testOrder.id))
      .execute();

    expect(transactions).toHaveLength(2);
    
    // All should be released now
    transactions.forEach(transaction => {
      expect(transaction.status).toEqual('released');
    });
  });

  it('should handle order with no held transactions', async () => {
    // Update existing transaction to already be released
    await db.update(transactionsTable)
      .set({ status: 'released' })
      .where(eq(transactionsTable.id, testTransaction.id))
      .execute();

    const result = await confirmOrderReceipt(testOrder.id, testBuyer.id);

    expect(result).toBe(true);

    // Verify order is still completed
    const orders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, testOrder.id))
      .execute();

    expect(orders[0].status).toEqual('completed');
  });
});