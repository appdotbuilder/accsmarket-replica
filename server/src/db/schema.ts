import { serial, text, pgTable, timestamp, numeric, integer, pgEnum } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Enums
export const userRoleEnum = pgEnum('user_role', ['buyer', 'seller', 'admin']);
export const categoryEnum = pgEnum('category', ['instagram', 'facebook', 'gaming', 'twitter', 'tiktok', 'youtube', 'other']);
export const listingStatusEnum = pgEnum('listing_status', ['available', 'sold', 'delisted']);
export const orderStatusEnum = pgEnum('order_status', ['pending', 'paid', 'delivered', 'completed', 'disputed', 'cancelled']);
export const transactionStatusEnum = pgEnum('transaction_status', ['held', 'released', 'refunded']);
export const withdrawalStatusEnum = pgEnum('withdrawal_status', ['pending', 'approved', 'completed', 'rejected']);

// Users table
export const usersTable = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  role: userRoleEnum('role').notNull(),
  full_name: text('full_name').notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Listings table
export const listingsTable = pgTable('listings', {
  id: serial('id').primaryKey(),
  seller_id: integer('seller_id').notNull().references(() => usersTable.id),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: categoryEnum('category').notNull(),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  encrypted_credentials: text('encrypted_credentials').notNull(), // Encrypted account credentials
  status: listingStatusEnum('status').notNull().default('available'),
  account_age_months: integer('account_age_months'), // Nullable
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Orders table
export const ordersTable = pgTable('orders', {
  id: serial('id').primaryKey(),
  buyer_id: integer('buyer_id').notNull().references(() => usersTable.id),
  total_amount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
  status: orderStatusEnum('status').notNull().default('pending'),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Order items table
export const orderItemsTable = pgTable('order_items', {
  id: serial('id').primaryKey(),
  order_id: integer('order_id').notNull().references(() => ordersTable.id),
  listing_id: integer('listing_id').notNull().references(() => listingsTable.id),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  delivered_credentials: text('delivered_credentials'), // Nullable - decrypted credentials after successful payment
  created_at: timestamp('created_at').defaultNow().notNull()
});

// Shopping cart table
export const cartItemsTable = pgTable('cart_items', {
  id: serial('id').primaryKey(),
  buyer_id: integer('buyer_id').notNull().references(() => usersTable.id),
  listing_id: integer('listing_id').notNull().references(() => listingsTable.id),
  created_at: timestamp('created_at').defaultNow().notNull()
});

// Transactions table for escrow system
export const transactionsTable = pgTable('transactions', {
  id: serial('id').primaryKey(),
  order_id: integer('order_id').notNull().references(() => ordersTable.id),
  seller_id: integer('seller_id').notNull().references(() => usersTable.id),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  status: transactionStatusEnum('status').notNull().default('held'),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Withdrawal requests table
export const withdrawalRequestsTable = pgTable('withdrawal_requests', {
  id: serial('id').primaryKey(),
  seller_id: integer('seller_id').notNull().references(() => usersTable.id),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  status: withdrawalStatusEnum('status').notNull().default('pending'),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull()
});

// Relations
export const usersRelations = relations(usersTable, ({ many }) => ({
  listings: many(listingsTable),
  orders: many(ordersTable),
  cartItems: many(cartItemsTable),
  transactions: many(transactionsTable),
  withdrawalRequests: many(withdrawalRequestsTable)
}));

export const listingsRelations = relations(listingsTable, ({ one, many }) => ({
  seller: one(usersTable, {
    fields: [listingsTable.seller_id],
    references: [usersTable.id]
  }),
  orderItems: many(orderItemsTable),
  cartItems: many(cartItemsTable)
}));

export const ordersRelations = relations(ordersTable, ({ one, many }) => ({
  buyer: one(usersTable, {
    fields: [ordersTable.buyer_id],
    references: [usersTable.id]
  }),
  items: many(orderItemsTable),
  transactions: many(transactionsTable)
}));

export const orderItemsRelations = relations(orderItemsTable, ({ one }) => ({
  order: one(ordersTable, {
    fields: [orderItemsTable.order_id],
    references: [ordersTable.id]
  }),
  listing: one(listingsTable, {
    fields: [orderItemsTable.listing_id],
    references: [listingsTable.id]
  })
}));

export const cartItemsRelations = relations(cartItemsTable, ({ one }) => ({
  buyer: one(usersTable, {
    fields: [cartItemsTable.buyer_id],
    references: [usersTable.id]
  }),
  listing: one(listingsTable, {
    fields: [cartItemsTable.listing_id],
    references: [listingsTable.id]
  })
}));

export const transactionsRelations = relations(transactionsTable, ({ one }) => ({
  order: one(ordersTable, {
    fields: [transactionsTable.order_id],
    references: [ordersTable.id]
  }),
  seller: one(usersTable, {
    fields: [transactionsTable.seller_id],
    references: [usersTable.id]
  })
}));

export const withdrawalRequestsRelations = relations(withdrawalRequestsTable, ({ one }) => ({
  seller: one(usersTable, {
    fields: [withdrawalRequestsTable.seller_id],
    references: [usersTable.id]
  })
}));

// TypeScript types for the table schemas
export type User = typeof usersTable.$inferSelect;
export type NewUser = typeof usersTable.$inferInsert;
export type Listing = typeof listingsTable.$inferSelect;
export type NewListing = typeof listingsTable.$inferInsert;
export type Order = typeof ordersTable.$inferSelect;
export type NewOrder = typeof ordersTable.$inferInsert;
export type OrderItem = typeof orderItemsTable.$inferSelect;
export type NewOrderItem = typeof orderItemsTable.$inferInsert;
export type CartItem = typeof cartItemsTable.$inferSelect;
export type NewCartItem = typeof cartItemsTable.$inferInsert;
export type Transaction = typeof transactionsTable.$inferSelect;
export type NewTransaction = typeof transactionsTable.$inferInsert;
export type WithdrawalRequest = typeof withdrawalRequestsTable.$inferSelect;
export type NewWithdrawalRequest = typeof withdrawalRequestsTable.$inferInsert;

// Export all tables for proper query building
export const tables = {
  users: usersTable,
  listings: listingsTable,
  orders: ordersTable,
  orderItems: orderItemsTable,
  cartItems: cartItemsTable,
  transactions: transactionsTable,
  withdrawalRequests: withdrawalRequestsTable
};