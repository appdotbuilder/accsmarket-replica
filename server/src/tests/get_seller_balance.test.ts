import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, ordersTable, transactionsTable, withdrawalRequestsTable } from '../db/schema';
import { getSellerBalance } from '../handlers/get_seller_balance';
import type { NewUser, NewOrder, NewTransaction, NewWithdrawalRequest } from '../db/schema';

// Test data
const testSeller: NewUser = {
  email: 'seller@test.com',
  password_hash: 'hashed_password',
  role: 'seller',
  full_name: 'Test Seller'
};

const testBuyer: NewUser = {
  email: 'buyer@test.com',
  password_hash: 'hashed_password',
  role: 'buyer',
  full_name: 'Test Buyer'
};

describe('getSellerBalance', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return 0 for seller with no transactions', async () => {
    // Create seller
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();
    const sellerId = sellerResult[0].id;

    const balance = await getSellerBalance(sellerId);

    expect(balance).toEqual(0);
  });

  it('should return 0 for seller with only held transactions', async () => {
    // Create seller and buyer
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();
    const sellerId = sellerResult[0].id;

    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();
    const buyerId = buyerResult[0].id;

    // Create order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '100.00',
        status: 'pending'
      } as NewOrder)
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    // Create held transaction
    await db.insert(transactionsTable)
      .values({
        order_id: orderId,
        seller_id: sellerId,
        amount: '100.00',
        status: 'held'
      } as NewTransaction)
      .execute();

    const balance = await getSellerBalance(sellerId);

    expect(balance).toEqual(0);
  });

  it('should calculate balance from released transactions', async () => {
    // Create seller and buyer
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();
    const sellerId = sellerResult[0].id;

    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();
    const buyerId = buyerResult[0].id;

    // Create order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '150.00',
        status: 'completed'
      } as NewOrder)
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    // Create released transactions
    await db.insert(transactionsTable)
      .values([
        {
          order_id: orderId,
          seller_id: sellerId,
          amount: '100.00',
          status: 'released'
        } as NewTransaction,
        {
          order_id: orderId,
          seller_id: sellerId,
          amount: '50.00',
          status: 'released'
        } as NewTransaction
      ])
      .execute();

    const balance = await getSellerBalance(sellerId);

    expect(balance).toEqual(150);
  });

  it('should subtract completed withdrawals from balance', async () => {
    // Create seller and buyer
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();
    const sellerId = sellerResult[0].id;

    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();
    const buyerId = buyerResult[0].id;

    // Create order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '200.00',
        status: 'completed'
      } as NewOrder)
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    // Create released transaction
    await db.insert(transactionsTable)
      .values({
        order_id: orderId,
        seller_id: sellerId,
        amount: '200.00',
        status: 'released'
      } as NewTransaction)
      .execute();

    // Create completed withdrawals
    await db.insert(withdrawalRequestsTable)
      .values([
        {
          seller_id: sellerId,
          amount: '75.00',
          status: 'completed'
        } as NewWithdrawalRequest,
        {
          seller_id: sellerId,
          amount: '25.00',
          status: 'completed'
        } as NewWithdrawalRequest
      ])
      .execute();

    const balance = await getSellerBalance(sellerId);

    expect(balance).toEqual(100); // 200 - 75 - 25 = 100
  });

  it('should not include pending or rejected withdrawals', async () => {
    // Create seller and buyer
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();
    const sellerId = sellerResult[0].id;

    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();
    const buyerId = buyerResult[0].id;

    // Create order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '100.00',
        status: 'completed'
      } as NewOrder)
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    // Create released transaction
    await db.insert(transactionsTable)
      .values({
        order_id: orderId,
        seller_id: sellerId,
        amount: '100.00',
        status: 'released'
      } as NewTransaction)
      .execute();

    // Create non-completed withdrawals (should not affect balance)
    await db.insert(withdrawalRequestsTable)
      .values([
        {
          seller_id: sellerId,
          amount: '30.00',
          status: 'pending'
        } as NewWithdrawalRequest,
        {
          seller_id: sellerId,
          amount: '20.00',
          status: 'rejected'
        } as NewWithdrawalRequest,
        {
          seller_id: sellerId,
          amount: '10.00',
          status: 'approved'
        } as NewWithdrawalRequest
      ])
      .execute();

    const balance = await getSellerBalance(sellerId);

    expect(balance).toEqual(100); // Only completed withdrawals should be subtracted
  });

  it('should return 0 when withdrawals exceed released funds', async () => {
    // Create seller and buyer
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();
    const sellerId = sellerResult[0].id;

    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();
    const buyerId = buyerResult[0].id;

    // Create order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '50.00',
        status: 'completed'
      } as NewOrder)
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    // Create released transaction
    await db.insert(transactionsTable)
      .values({
        order_id: orderId,
        seller_id: sellerId,
        amount: '50.00',
        status: 'released'
      } as NewTransaction)
      .execute();

    // Create completed withdrawal exceeding released funds
    await db.insert(withdrawalRequestsTable)
      .values({
        seller_id: sellerId,
        amount: '75.00',
        status: 'completed'
      } as NewWithdrawalRequest)
      .execute();

    const balance = await getSellerBalance(sellerId);

    expect(balance).toEqual(0); // Should not return negative balance
  });

  it('should only include transactions for the specific seller', async () => {
    // Create two sellers and a buyer
    const seller1Result = await db.insert(usersTable)
      .values({
        ...testSeller,
        email: 'seller1@test.com'
      })
      .returning()
      .execute();
    const seller1Id = seller1Result[0].id;

    const seller2Result = await db.insert(usersTable)
      .values({
        ...testSeller,
        email: 'seller2@test.com'
      })
      .returning()
      .execute();
    const seller2Id = seller2Result[0].id;

    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();
    const buyerId = buyerResult[0].id;

    // Create orders
    const order1Result = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '100.00',
        status: 'completed'
      } as NewOrder)
      .returning()
      .execute();
    const order1Id = order1Result[0].id;

    const order2Result = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '200.00',
        status: 'completed'
      } as NewOrder)
      .returning()
      .execute();
    const order2Id = order2Result[0].id;

    // Create released transactions for both sellers
    await db.insert(transactionsTable)
      .values([
        {
          order_id: order1Id,
          seller_id: seller1Id,
          amount: '100.00',
          status: 'released'
        } as NewTransaction,
        {
          order_id: order2Id,
          seller_id: seller2Id,
          amount: '200.00',
          status: 'released'
        } as NewTransaction
      ])
      .execute();

    // Create withdrawals for both sellers
    await db.insert(withdrawalRequestsTable)
      .values([
        {
          seller_id: seller1Id,
          amount: '25.00',
          status: 'completed'
        } as NewWithdrawalRequest,
        {
          seller_id: seller2Id,
          amount: '50.00',
          status: 'completed'
        } as NewWithdrawalRequest
      ])
      .execute();

    const balance1 = await getSellerBalance(seller1Id);
    const balance2 = await getSellerBalance(seller2Id);

    expect(balance1).toEqual(75); // 100 - 25 = 75
    expect(balance2).toEqual(150); // 200 - 50 = 150
  });

  it('should handle decimal amounts correctly', async () => {
    // Create seller and buyer
    const sellerResult = await db.insert(usersTable)
      .values(testSeller)
      .returning()
      .execute();
    const sellerId = sellerResult[0].id;

    const buyerResult = await db.insert(usersTable)
      .values(testBuyer)
      .returning()
      .execute();
    const buyerId = buyerResult[0].id;

    // Create order
    const orderResult = await db.insert(ordersTable)
      .values({
        buyer_id: buyerId,
        total_amount: '99.99',
        status: 'completed'
      } as NewOrder)
      .returning()
      .execute();
    const orderId = orderResult[0].id;

    // Create released transaction with decimal
    await db.insert(transactionsTable)
      .values({
        order_id: orderId,
        seller_id: sellerId,
        amount: '99.99',
        status: 'released'
      } as NewTransaction)
      .execute();

    // Create completed withdrawal with decimal
    await db.insert(withdrawalRequestsTable)
      .values({
        seller_id: sellerId,
        amount: '49.99',
        status: 'completed'
      } as NewWithdrawalRequest)
      .execute();

    const balance = await getSellerBalance(sellerId);

    expect(balance).toEqual(50); // 99.99 - 49.99 = 50.00
  });
});