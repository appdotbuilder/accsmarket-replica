import { z } from 'zod';

// User role enum
export const userRoleEnum = z.enum(['buyer', 'seller', 'admin']);
export type UserRole = z.infer<typeof userRoleEnum>;

// User schema
export const userSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  password_hash: z.string(),
  role: userRoleEnum,
  full_name: z.string(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type User = z.infer<typeof userSchema>;

// Category enum
export const categoryEnum = z.enum(['instagram', 'facebook', 'gaming', 'twitter', 'tiktok', 'youtube', 'other']);
export type Category = z.infer<typeof categoryEnum>;

// Listing status enum
export const listingStatusEnum = z.enum(['available', 'sold', 'delisted']);
export type ListingStatus = z.infer<typeof listingStatusEnum>;

// Listing schema
export const listingSchema = z.object({
  id: z.number(),
  seller_id: z.number(),
  title: z.string(),
  description: z.string(),
  category: categoryEnum,
  price: z.number(),
  encrypted_credentials: z.string(), // Encrypted account credentials
  status: listingStatusEnum,
  account_age_months: z.number().int().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Listing = z.infer<typeof listingSchema>;

// Order status enum
export const orderStatusEnum = z.enum(['pending', 'paid', 'delivered', 'completed', 'disputed', 'cancelled']);
export type OrderStatus = z.infer<typeof orderStatusEnum>;

// Order schema
export const orderSchema = z.object({
  id: z.number(),
  buyer_id: z.number(),
  total_amount: z.number(),
  status: orderStatusEnum,
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Order = z.infer<typeof orderSchema>;

// Order item schema
export const orderItemSchema = z.object({
  id: z.number(),
  order_id: z.number(),
  listing_id: z.number(),
  price: z.number(),
  delivered_credentials: z.string().nullable(), // Decrypted credentials after successful payment
  created_at: z.coerce.date()
});

export type OrderItem = z.infer<typeof orderItemSchema>;

// Shopping cart schema
export const cartItemSchema = z.object({
  id: z.number(),
  buyer_id: z.number(),
  listing_id: z.number(),
  created_at: z.coerce.date()
});

export type CartItem = z.infer<typeof cartItemSchema>;

// Transaction schema for escrow system
export const transactionSchema = z.object({
  id: z.number(),
  order_id: z.number(),
  seller_id: z.number(),
  amount: z.number(),
  status: z.enum(['held', 'released', 'refunded']),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type Transaction = z.infer<typeof transactionSchema>;

// Withdrawal request schema
export const withdrawalRequestSchema = z.object({
  id: z.number(),
  seller_id: z.number(),
  amount: z.number(),
  status: z.enum(['pending', 'approved', 'completed', 'rejected']),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date()
});

export type WithdrawalRequest = z.infer<typeof withdrawalRequestSchema>;

// Input schemas for user operations
export const registerUserInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: userRoleEnum,
  full_name: z.string().min(1)
});

export type RegisterUserInput = z.infer<typeof registerUserInputSchema>;

export const loginUserInputSchema = z.object({
  email: z.string().email(),
  password: z.string()
});

export type LoginUserInput = z.infer<typeof loginUserInputSchema>;

// Input schemas for listing operations
export const createListingInputSchema = z.object({
  seller_id: z.number(),
  title: z.string().min(1),
  description: z.string().min(1),
  category: categoryEnum,
  price: z.number().positive(),
  raw_credentials: z.string(), // Raw credentials before encryption
  account_age_months: z.number().int().nonnegative().nullable()
});

export type CreateListingInput = z.infer<typeof createListingInputSchema>;

export const updateListingInputSchema = z.object({
  id: z.number(),
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  category: categoryEnum.optional(),
  price: z.number().positive().optional(),
  status: listingStatusEnum.optional(),
  account_age_months: z.number().int().nonnegative().nullable().optional()
});

export type UpdateListingInput = z.infer<typeof updateListingInputSchema>;

// Input schemas for search and filtering
export const searchListingsInputSchema = z.object({
  category: categoryEnum.optional(),
  min_price: z.number().nonnegative().optional(),
  max_price: z.number().positive().optional(),
  min_account_age: z.number().int().nonnegative().optional(),
  search_term: z.string().optional(),
  status: listingStatusEnum.optional()
});

export type SearchListingsInput = z.infer<typeof searchListingsInputSchema>;

// Input schemas for cart operations
export const addToCartInputSchema = z.object({
  buyer_id: z.number(),
  listing_id: z.number()
});

export type AddToCartInput = z.infer<typeof addToCartInputSchema>;

// Input schemas for order operations
export const createOrderInputSchema = z.object({
  buyer_id: z.number(),
  listing_ids: z.array(z.number()).min(1)
});

export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;

export const updateOrderStatusInputSchema = z.object({
  order_id: z.number(),
  status: orderStatusEnum
});

export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusInputSchema>;

// Input schemas for withdrawal operations
export const createWithdrawalRequestInputSchema = z.object({
  seller_id: z.number(),
  amount: z.number().positive()
});

export type CreateWithdrawalRequestInput = z.infer<typeof createWithdrawalRequestInputSchema>;

export const updateWithdrawalRequestInputSchema = z.object({
  id: z.number(),
  status: z.enum(['approved', 'completed', 'rejected'])
});

export type UpdateWithdrawalRequestInput = z.infer<typeof updateWithdrawalRequestInputSchema>;

// Response schemas
export const userPublicSchema = userSchema.omit({ password_hash: true });
export type UserPublic = z.infer<typeof userPublicSchema>;

export const listingWithSellerSchema = listingSchema.extend({
  seller: userPublicSchema
}).omit({ encrypted_credentials: true });
export type ListingWithSeller = z.infer<typeof listingWithSellerSchema>;

export const orderWithItemsSchema = orderSchema.extend({
  items: z.array(orderItemSchema.extend({
    listing: listingSchema.omit({ encrypted_credentials: true })
  }))
});
export type OrderWithItems = z.infer<typeof orderWithItemsSchema>;

export const authResponseSchema = z.object({
  user: userPublicSchema,
  token: z.string()
});
export type AuthResponse = z.infer<typeof authResponseSchema>;