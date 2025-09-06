import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, listingsTable, cartItemsTable } from '../db/schema';
import { getCartItems } from '../handlers/get_cart_items';
import { eq } from 'drizzle-orm';

describe('getCartItems', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array for buyer with no cart items', async () => {
    // Create a buyer but no cart items
    const [buyer] = await db.insert(usersTable).values({
      email: 'buyer@test.com',
      password_hash: 'hashedpassword',
      role: 'buyer',
      full_name: 'Test Buyer'
    }).returning().execute();

    const result = await getCartItems(buyer.id);

    expect(result).toEqual([]);
  });

  it('should return cart items with listing and seller details', async () => {
    // Create buyer and seller
    const [buyer] = await db.insert(usersTable).values({
      email: 'buyer@test.com',
      password_hash: 'hashedpassword',
      role: 'buyer',
      full_name: 'Test Buyer'
    }).returning().execute();

    const [seller] = await db.insert(usersTable).values({
      email: 'seller@test.com',
      password_hash: 'hashedpassword',
      role: 'seller',
      full_name: 'Test Seller'
    }).returning().execute();

    // Create listing
    const [listing] = await db.insert(listingsTable).values({
      seller_id: seller.id,
      title: 'Instagram Account',
      description: 'High-quality Instagram account',
      category: 'instagram',
      price: '99.99',
      encrypted_credentials: 'encrypted_data',
      account_age_months: 12
    }).returning().execute();

    // Add item to cart
    const [cartItem] = await db.insert(cartItemsTable).values({
      buyer_id: buyer.id,
      listing_id: listing.id
    }).returning().execute();

    const result = await getCartItems(buyer.id);

    expect(result).toHaveLength(1);
    expect(result[0].id).toEqual(cartItem.id);
    expect(result[0].buyer_id).toEqual(buyer.id);
    expect(result[0].listing_id).toEqual(listing.id);
    expect(result[0].created_at).toBeInstanceOf(Date);

    // Verify listing details are included
    const returnedListing = (result[0] as any).listing;
    expect(returnedListing.id).toEqual(listing.id);
    expect(returnedListing.title).toEqual('Instagram Account');
    expect(returnedListing.category).toEqual('instagram');
    expect(typeof returnedListing.price).toBe('number');
    expect(returnedListing.price).toEqual(99.99);
    expect(returnedListing.status).toEqual('available');
    expect(returnedListing.account_age_months).toEqual(12);

    // Verify seller details are included but password is excluded
    expect(returnedListing.seller.id).toEqual(seller.id);
    expect(returnedListing.seller.full_name).toEqual('Test Seller');
    expect(returnedListing.seller.email).toEqual('seller@test.com');
    expect(returnedListing.seller.role).toEqual('seller');
    expect(returnedListing.seller).not.toHaveProperty('password_hash');
  });

  it('should return multiple cart items for same buyer', async () => {
    // Create buyer and seller
    const [buyer] = await db.insert(usersTable).values({
      email: 'buyer@test.com',
      password_hash: 'hashedpassword',
      role: 'buyer',
      full_name: 'Test Buyer'
    }).returning().execute();

    const [seller] = await db.insert(usersTable).values({
      email: 'seller@test.com',
      password_hash: 'hashedpassword',
      role: 'seller',
      full_name: 'Test Seller'
    }).returning().execute();

    // Create multiple listings
    const [listing1] = await db.insert(listingsTable).values({
      seller_id: seller.id,
      title: 'Instagram Account 1',
      description: 'First account',
      category: 'instagram',
      price: '50.00',
      encrypted_credentials: 'encrypted_data1'
    }).returning().execute();

    const [listing2] = await db.insert(listingsTable).values({
      seller_id: seller.id,
      title: 'Gaming Account',
      description: 'Gaming account',
      category: 'gaming',
      price: '75.50',
      encrypted_credentials: 'encrypted_data2',
      account_age_months: 6
    }).returning().execute();

    // Add both items to cart
    await db.insert(cartItemsTable).values([
      { buyer_id: buyer.id, listing_id: listing1.id },
      { buyer_id: buyer.id, listing_id: listing2.id }
    ]).execute();

    const result = await getCartItems(buyer.id);

    expect(result).toHaveLength(2);
    
    // Verify both items are returned with correct details
    const listingTitles = result.map(item => (item as any).listing.title);
    expect(listingTitles).toContain('Instagram Account 1');
    expect(listingTitles).toContain('Gaming Account');

    // Verify price conversions
    const prices = result.map(item => (item as any).listing.price);
    expect(prices).toContain(50.00);
    expect(prices).toContain(75.50);
    prices.forEach(price => expect(typeof price).toBe('number'));
  });

  it('should only return cart items for specified buyer', async () => {
    // Create two buyers and one seller
    const [buyer1] = await db.insert(usersTable).values({
      email: 'buyer1@test.com',
      password_hash: 'hashedpassword',
      role: 'buyer',
      full_name: 'Test Buyer 1'
    }).returning().execute();

    const [buyer2] = await db.insert(usersTable).values({
      email: 'buyer2@test.com',
      password_hash: 'hashedpassword',
      role: 'buyer',
      full_name: 'Test Buyer 2'
    }).returning().execute();

    const [seller] = await db.insert(usersTable).values({
      email: 'seller@test.com',
      password_hash: 'hashedpassword',
      role: 'seller',
      full_name: 'Test Seller'
    }).returning().execute();

    // Create listing
    const [listing] = await db.insert(listingsTable).values({
      seller_id: seller.id,
      title: 'Test Listing',
      description: 'Test description',
      category: 'facebook',
      price: '30.00',
      encrypted_credentials: 'encrypted_data'
    }).returning().execute();

    // Add item to both buyers' carts
    await db.insert(cartItemsTable).values([
      { buyer_id: buyer1.id, listing_id: listing.id },
      { buyer_id: buyer2.id, listing_id: listing.id }
    ]).execute();

    // Get cart items for buyer1 only
    const result = await getCartItems(buyer1.id);

    expect(result).toHaveLength(1);
    expect(result[0].buyer_id).toEqual(buyer1.id);
  });

  it('should handle listings with null account_age_months', async () => {
    // Create buyer and seller
    const [buyer] = await db.insert(usersTable).values({
      email: 'buyer@test.com',
      password_hash: 'hashedpassword',
      role: 'buyer',
      full_name: 'Test Buyer'
    }).returning().execute();

    const [seller] = await db.insert(usersTable).values({
      email: 'seller@test.com',
      password_hash: 'hashedpassword',
      role: 'seller',
      full_name: 'Test Seller'
    }).returning().execute();

    // Create listing without account_age_months
    const [listing] = await db.insert(listingsTable).values({
      seller_id: seller.id,
      title: 'New Account',
      description: 'Brand new account',
      category: 'twitter',
      price: '25.00',
      encrypted_credentials: 'encrypted_data'
      // account_age_months is omitted (null)
    }).returning().execute();

    // Add item to cart
    await db.insert(cartItemsTable).values({
      buyer_id: buyer.id,
      listing_id: listing.id
    }).execute();

    const result = await getCartItems(buyer.id);

    expect(result).toHaveLength(1);
    expect((result[0] as any).listing.account_age_months).toBeNull();
  });

  it('should verify data consistency with database', async () => {
    // Create test data
    const [buyer] = await db.insert(usersTable).values({
      email: 'buyer@test.com',
      password_hash: 'hashedpassword',
      role: 'buyer',
      full_name: 'Test Buyer'
    }).returning().execute();

    const [seller] = await db.insert(usersTable).values({
      email: 'seller@test.com',
      password_hash: 'hashedpassword',
      role: 'seller',
      full_name: 'Test Seller'
    }).returning().execute();

    const [listing] = await db.insert(listingsTable).values({
      seller_id: seller.id,
      title: 'YouTube Channel',
      description: 'Popular YouTube channel',
      category: 'youtube',
      price: '150.75',
      encrypted_credentials: 'encrypted_data',
      status: 'available',
      account_age_months: 24
    }).returning().execute();

    const [cartItem] = await db.insert(cartItemsTable).values({
      buyer_id: buyer.id,
      listing_id: listing.id
    }).returning().execute();

    // Get cart items via handler
    const result = await getCartItems(buyer.id);

    // Verify against direct database query
    const dbCartItems = await db.select()
      .from(cartItemsTable)
      .where(eq(cartItemsTable.buyer_id, buyer.id))
      .execute();

    expect(result).toHaveLength(dbCartItems.length);
    expect(result[0].id).toEqual(dbCartItems[0].id);
    expect(result[0].buyer_id).toEqual(dbCartItems[0].buyer_id);
    expect(result[0].listing_id).toEqual(dbCartItems[0].listing_id);
    expect(result[0].created_at).toEqual(dbCartItems[0].created_at);
  });
});