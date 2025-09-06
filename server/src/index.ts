import { initTRPC } from '@trpc/server';
import { createHTTPServer } from '@trpc/server/adapters/standalone';
import 'dotenv/config';
import cors from 'cors';
import superjson from 'superjson';
import { z } from 'zod';

// Import schemas
import {
  registerUserInputSchema,
  loginUserInputSchema,
  createListingInputSchema,
  updateListingInputSchema,
  searchListingsInputSchema,
  addToCartInputSchema,
  createOrderInputSchema,
  createWithdrawalRequestInputSchema,
  updateWithdrawalRequestInputSchema
} from './schema';

// Import handlers
import { registerUser } from './handlers/register_user';
import { loginUser } from './handlers/login_user';
import { createListing } from './handlers/create_listing';
import { getListings } from './handlers/get_listings';
import { getListingById } from './handlers/get_listing_by_id';
import { updateListing } from './handlers/update_listing';
import { getSellerListings } from './handlers/get_seller_listings';
import { addToCart } from './handlers/add_to_cart';
import { getCartItems } from './handlers/get_cart_items';
import { removeFromCart } from './handlers/remove_from_cart';
import { createOrder } from './handlers/create_order';
import { processPayment } from './handlers/process_payment';
import { getBuyerOrders } from './handlers/get_buyer_orders';
import { confirmOrderReceipt } from './handlers/confirm_order_receipt';
import { getSellerBalance } from './handlers/get_seller_balance';
import { createWithdrawalRequest } from './handlers/create_withdrawal_request';
import { getSellerWithdrawals } from './handlers/get_seller_withdrawals';
import { getAllUsers } from './handlers/get_all_users';
import { getAllOrders } from './handlers/get_all_orders';
import { moderateListing } from './handlers/moderate_listing';
import { processWithdrawal } from './handlers/process_withdrawal';
import { resolveDispute } from './handlers/resolve_dispute';

const t = initTRPC.create({
  transformer: superjson,
});

const publicProcedure = t.procedure;
const router = t.router;

const appRouter = router({
  // Health check
  healthcheck: publicProcedure.query(() => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }),

  // Authentication routes
  registerUser: publicProcedure
    .input(registerUserInputSchema)
    .mutation(({ input }) => registerUser(input)),

  loginUser: publicProcedure
    .input(loginUserInputSchema)
    .mutation(({ input }) => loginUser(input)),

  // Listing management routes
  createListing: publicProcedure
    .input(createListingInputSchema)
    .mutation(({ input }) => createListing(input)),

  getListings: publicProcedure
    .input(searchListingsInputSchema.optional())
    .query(({ input }) => getListings(input)),

  getListingById: publicProcedure
    .input(z.number())
    .query(({ input }) => getListingById(input)),

  updateListing: publicProcedure
    .input(updateListingInputSchema)
    .mutation(({ input }) => updateListing(input)),

  getSellerListings: publicProcedure
    .input(z.number())
    .query(({ input }) => getSellerListings(input)),

  // Shopping cart routes
  addToCart: publicProcedure
    .input(addToCartInputSchema)
    .mutation(({ input }) => addToCart(input)),

  getCartItems: publicProcedure
    .input(z.number())
    .query(({ input }) => getCartItems(input)),

  removeFromCart: publicProcedure
    .input(z.object({ buyerId: z.number(), listingId: z.number() }))
    .mutation(({ input }) => removeFromCart(input.buyerId, input.listingId)),

  // Order management routes
  createOrder: publicProcedure
    .input(createOrderInputSchema)
    .mutation(({ input }) => createOrder(input)),

  processPayment: publicProcedure
    .input(z.number())
    .mutation(({ input }) => processPayment(input)),

  getBuyerOrders: publicProcedure
    .input(z.number())
    .query(({ input }) => getBuyerOrders(input)),

  confirmOrderReceipt: publicProcedure
    .input(z.object({ orderId: z.number(), buyerId: z.number() }))
    .mutation(({ input }) => confirmOrderReceipt(input.orderId, input.buyerId)),

  // Seller financial routes
  getSellerBalance: publicProcedure
    .input(z.number())
    .query(({ input }) => getSellerBalance(input)),

  createWithdrawalRequest: publicProcedure
    .input(createWithdrawalRequestInputSchema)
    .mutation(({ input }) => createWithdrawalRequest(input)),

  getSellerWithdrawals: publicProcedure
    .input(z.number())
    .query(({ input }) => getSellerWithdrawals(input)),

  // Admin routes
  getAllUsers: publicProcedure
    .query(() => getAllUsers()),

  getAllOrders: publicProcedure
    .query(() => getAllOrders()),

  moderateListing: publicProcedure
    .input(z.object({ listingId: z.number(), action: z.enum(['delist', 'approve']) }))
    .mutation(({ input }) => moderateListing(input.listingId, input.action)),

  processWithdrawal: publicProcedure
    .input(updateWithdrawalRequestInputSchema)
    .mutation(({ input }) => processWithdrawal(input)),

  resolveDispute: publicProcedure
    .input(z.object({ orderId: z.number(), resolution: z.enum(['refund', 'release']) }))
    .mutation(({ input }) => resolveDispute(input.orderId, input.resolution))
});

export type AppRouter = typeof appRouter;

async function start() {
  const port = process.env['SERVER_PORT'] || 2022;
  const server = createHTTPServer({
    middleware: (req, res, next) => {
      cors()(req, res, next);
    },
    router: appRouter,
    createContext() {
      return {};
    },
  });
  server.listen(port);
  console.log(`TRPC server listening at port: ${port}`);
}

start();