import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, ordersTable, transactionsTable, listingsTable } from '../db/schema';
import { resolveDispute } from '../handlers/resolve_dispute';
import { eq } from 'drizzle-orm';

describe('resolveDispute', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Helper to create test data
  const createTestData = async () => {
    // Create users
    const [buyer, seller] = await db.insert(usersTable)
      .values([
        {
          email: 'buyer@test.com',
          password_hash: 'hashed_password',
          role: 'buyer',
          full_name: 'Test Buyer'
        },
        {
          email: 'seller@test.com',
          password_hash: 'hashed_password',
          role: 'seller',
          full_name: 'Test Seller'
        }
      ])
      .returning()
      .execute();

    // Create listing
    const [listing] = await db.insert(listingsTable)
      .values({
        seller_id: seller.id,
        title: 'Test Listing',
        description: 'Test description',
        category: 'instagram',
        price: '99.99',
        encrypted_credentials: 'encrypted_creds',
        status: 'sold'
      })
      .returning()
      .execute();

    // Create disputed order
    const [order] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '99.99',
        status: 'disputed'
      })
      .returning()
      .execute();

    // Create held transaction
    const [transaction] = await db.insert(transactionsTable)
      .values({
        order_id: order.id,
        seller_id: seller.id,
        amount: '99.99',
        status: 'held'
      })
      .returning()
      .execute();

    return { buyer, seller, listing, order, transaction };
  };

  it('should successfully refund a disputed order', async () => {
    const { order } = await createTestData();

    const result = await resolveDispute(order.id, 'refund');

    expect(result).toBe(true);

    // Verify order status updated to cancelled
    const updatedOrders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, order.id))
      .execute();

    expect(updatedOrders[0].status).toBe('cancelled');
    expect(updatedOrders[0].updated_at).toBeInstanceOf(Date);

    // Verify transaction status updated to refunded
    const updatedTransactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, order.id))
      .execute();

    expect(updatedTransactions[0].status).toBe('refunded');
    expect(updatedTransactions[0].updated_at).toBeInstanceOf(Date);
  });

  it('should successfully release funds to seller for disputed order', async () => {
    const { order } = await createTestData();

    const result = await resolveDispute(order.id, 'release');

    expect(result).toBe(true);

    // Verify order status updated to completed
    const updatedOrders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, order.id))
      .execute();

    expect(updatedOrders[0].status).toBe('completed');
    expect(updatedOrders[0].updated_at).toBeInstanceOf(Date);

    // Verify transaction status updated to released
    const updatedTransactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, order.id))
      .execute();

    expect(updatedTransactions[0].status).toBe('released');
    expect(updatedTransactions[0].updated_at).toBeInstanceOf(Date);
  });

  it('should return false when order does not exist', async () => {
    const result = await resolveDispute(999, 'refund');

    expect(result).toBe(false);
  });

  it('should return false when order is not in disputed status', async () => {
    const { buyer } = await createTestData();

    // Create order with pending status
    const [pendingOrder] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '50.00',
        status: 'pending'
      })
      .returning()
      .execute();

    const result = await resolveDispute(pendingOrder.id, 'refund');

    expect(result).toBe(false);
  });

  it('should return false when no held transaction exists for order', async () => {
    const { buyer, seller } = await createTestData();

    // Create disputed order without held transaction
    const [orderWithoutTransaction] = await db.insert(ordersTable)
      .values({
        buyer_id: buyer.id,
        total_amount: '75.00',
        status: 'disputed'
      })
      .returning()
      .execute();

    // Create transaction with different status
    await db.insert(transactionsTable)
      .values({
        order_id: orderWithoutTransaction.id,
        seller_id: seller.id,
        amount: '75.00',
        status: 'released' // Not held
      })
      .execute();

    const result = await resolveDispute(orderWithoutTransaction.id, 'release');

    expect(result).toBe(false);
  });

  it('should handle transaction atomicity - no partial updates on failure', async () => {
    const { order } = await createTestData();

    // Remove the transaction to cause failure after order check
    await db.delete(transactionsTable)
      .where(eq(transactionsTable.order_id, order.id))
      .execute();

    const result = await resolveDispute(order.id, 'refund');

    expect(result).toBe(false);

    // Verify order status remains unchanged
    const unchangedOrders = await db.select()
      .from(ordersTable)
      .where(eq(ordersTable.id, order.id))
      .execute();

    expect(unchangedOrders[0].status).toBe('disputed'); // Should still be disputed
  });

  it('should handle multiple held transactions correctly', async () => {
    const { buyer, seller, order } = await createTestData();

    // Add another held transaction for same order
    await db.insert(transactionsTable)
      .values({
        order_id: order.id,
        seller_id: seller.id,
        amount: '25.00',
        status: 'held'
      })
      .execute();

    const result = await resolveDispute(order.id, 'release');

    expect(result).toBe(true);

    // Verify all held transactions for this order are updated
    const updatedTransactions = await db.select()
      .from(transactionsTable)
      .where(eq(transactionsTable.order_id, order.id))
      .execute();

    updatedTransactions.forEach(transaction => {
      expect(transaction.status).toBe('released');
    });
  });
});