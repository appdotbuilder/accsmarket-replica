import { db } from '../db';
import { ordersTable, orderItemsTable, listingsTable, transactionsTable } from '../db/schema';
import { type OrderWithItems } from '../schema';
import { eq } from 'drizzle-orm';

// Simple encryption/decryption functions for demo purposes
// In production, use proper encryption libraries like crypto-js or node:crypto
function simpleDecrypt(encrypted: string): string {
  // This is a placeholder - in production use proper decryption
  return Buffer.from(encrypted, 'base64').toString('utf8');
}

export async function processPayment(orderId: number): Promise<OrderWithItems> {
  try {
    // Start transaction to ensure data consistency
    return await db.transaction(async (tx) => {
      // 1. Get order with items and listings
      const orderResult = await tx.select()
        .from(ordersTable)
        .where(eq(ordersTable.id, orderId))
        .execute();

      if (orderResult.length === 0) {
        throw new Error('Order not found');
      }

      const order = orderResult[0];

      // Verify order is in pending status
      if (order.status !== 'pending') {
        throw new Error(`Cannot process payment for order with status: ${order.status}`);
      }

      // Get order items with listing details
      const orderItemsResult = await tx.select({
        id: orderItemsTable.id,
        order_id: orderItemsTable.order_id,
        listing_id: orderItemsTable.listing_id,
        price: orderItemsTable.price,
        delivered_credentials: orderItemsTable.delivered_credentials,
        created_at: orderItemsTable.created_at,
        listing: {
          id: listingsTable.id,
          seller_id: listingsTable.seller_id,
          title: listingsTable.title,
          description: listingsTable.description,
          category: listingsTable.category,
          price: listingsTable.price,
          status: listingsTable.status,
          account_age_months: listingsTable.account_age_months,
          created_at: listingsTable.created_at,
          updated_at: listingsTable.updated_at,
          encrypted_credentials: listingsTable.encrypted_credentials
        }
      })
        .from(orderItemsTable)
        .innerJoin(listingsTable, eq(orderItemsTable.listing_id, listingsTable.id))
        .where(eq(orderItemsTable.order_id, orderId))
        .execute();

      if (orderItemsResult.length === 0) {
        throw new Error('No items found for order');
      }

      // Verify all listings are still available
      const unavailableListings = orderItemsResult.filter(
        item => item.listing.status !== 'available'
      );

      if (unavailableListings.length > 0) {
        throw new Error('Some items are no longer available');
      }

      // 2. Update order status to 'paid'
      await tx.update(ordersTable)
        .set({ 
          status: 'paid',
          updated_at: new Date()
        })
        .where(eq(ordersTable.id, orderId))
        .execute();

      // 3. Process each order item
      const processedItems = [];
      const sellerTransactions = new Map<number, number>(); // seller_id -> total_amount

      for (const item of orderItemsResult) {
        // Decrypt and deliver credentials
        const decryptedCredentials = simpleDecrypt(item.listing.encrypted_credentials);
        
        // Update order item with delivered credentials
        await tx.update(orderItemsTable)
          .set({ delivered_credentials: decryptedCredentials })
          .where(eq(orderItemsTable.id, item.id))
          .execute();

        // Mark listing as sold
        await tx.update(listingsTable)
          .set({ 
            status: 'sold',
            updated_at: new Date()
          })
          .where(eq(listingsTable.id, item.listing.id))
          .execute();

        // Accumulate seller transaction amounts
        const sellerId = item.listing.seller_id;
        const itemPrice = parseFloat(item.price);
        const currentAmount = sellerTransactions.get(sellerId) || 0;
        sellerTransactions.set(sellerId, currentAmount + itemPrice);

        // Prepare processed item for response (without credentials in listing)
        processedItems.push({
          id: item.id,
          order_id: item.order_id,
          listing_id: item.listing_id,
          price: parseFloat(item.price),
          delivered_credentials: decryptedCredentials,
          created_at: item.created_at,
          listing: {
            id: item.listing.id,
            seller_id: item.listing.seller_id,
            title: item.listing.title,
            description: item.listing.description,
            category: item.listing.category,
            price: parseFloat(item.listing.price),
            status: 'sold' as const,
            account_age_months: item.listing.account_age_months,
            created_at: item.listing.created_at,
            updated_at: new Date()
          }
        });
      }

      // 4. Create escrow transactions for each seller
      for (const [sellerId, amount] of sellerTransactions.entries()) {
        await tx.insert(transactionsTable)
          .values({
            order_id: orderId,
            seller_id: sellerId,
            amount: amount.toString(), // Convert to string for numeric column
            status: 'held'
          })
          .execute();
      }

      // Return the processed order with items
      return {
        id: order.id,
        buyer_id: order.buyer_id,
        total_amount: parseFloat(order.total_amount),
        status: 'paid' as const,
        created_at: order.created_at,
        updated_at: new Date(),
        items: processedItems
      };
    });
  } catch (error) {
    console.error('Payment processing failed:', error);
    throw error;
  }
}