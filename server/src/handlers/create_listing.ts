import { db } from '../db';
import { listingsTable } from '../db/schema';
import { type CreateListingInput, type Listing } from '../schema';
import crypto from 'crypto';

// Simple encryption function for credentials
const encryptCredentials = (credentials: string): string => {
  const algorithm = 'aes-256-cbc';
  const key = crypto.scryptSync('marketplace-secret-key', 'salt', 32);
  const iv = crypto.randomBytes(16);
  
  const cipher = crypto.createCipheriv(algorithm, key, iv);
  let encrypted = cipher.update(credentials, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  // Prepend IV to encrypted data for decryption later
  return iv.toString('hex') + ':' + encrypted;
};

export const createListing = async (input: CreateListingInput): Promise<Listing> => {
  try {
    // Encrypt the raw credentials
    const encryptedCredentials = encryptCredentials(input.raw_credentials);
    
    // Insert listing record
    const result = await db.insert(listingsTable)
      .values({
        seller_id: input.seller_id,
        title: input.title,
        description: input.description,
        category: input.category,
        price: input.price.toString(), // Convert number to string for numeric column
        encrypted_credentials: encryptedCredentials,
        account_age_months: input.account_age_months
      })
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const listing = result[0];
    return {
      ...listing,
      price: parseFloat(listing.price) // Convert string back to number
    };
  } catch (error) {
    console.error('Listing creation failed:', error);
    throw error;
  }
};