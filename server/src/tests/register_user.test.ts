import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable } from '../db/schema';
import { type RegisterUserInput } from '../schema';
import { registerUser } from '../handlers/register_user';
import { eq } from 'drizzle-orm';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

// Test input with all required fields
const testInput: RegisterUserInput = {
  email: 'test@example.com',
  password: 'securePassword123',
  role: 'buyer',
  full_name: 'Test User'
};

describe('registerUser', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should register a new user successfully', async () => {
    const result = await registerUser(testInput);

    // Verify returned user data
    expect(result.user.email).toEqual('test@example.com');
    expect(result.user.role).toEqual('buyer');
    expect(result.user.full_name).toEqual('Test User');
    expect(result.user.id).toBeDefined();
    expect(result.user.created_at).toBeInstanceOf(Date);
    expect(result.user.updated_at).toBeInstanceOf(Date);

    // Verify JWT token is provided
    expect(result.token).toBeDefined();
    expect(typeof result.token).toBe('string');

    // Verify token payload
    const decoded = jwt.verify(
      result.token, 
      process.env['JWT_SECRET'] || 'default_secret_key_for_development'
    ) as any;
    expect(decoded.userId).toEqual(result.user.id);
    expect(decoded.email).toEqual('test@example.com');
    expect(decoded.role).toEqual('buyer');
  });

  it('should save user to database with hashed password', async () => {
    const result = await registerUser(testInput);

    // Query database to verify user was saved
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, result.user.id))
      .execute();

    expect(users).toHaveLength(1);
    const savedUser = users[0];

    expect(savedUser.email).toEqual('test@example.com');
    expect(savedUser.role).toEqual('buyer');
    expect(savedUser.full_name).toEqual('Test User');
    expect(savedUser.created_at).toBeInstanceOf(Date);
    expect(savedUser.updated_at).toBeInstanceOf(Date);

    // Verify password is hashed (not stored as plain text)
    expect(savedUser.password_hash).not.toEqual('securePassword123');
    expect(savedUser.password_hash).toBeDefined();

    // Verify password hash is valid
    const isValidPassword = await bcrypt.compare('securePassword123', savedUser.password_hash);
    expect(isValidPassword).toBe(true);

    // Verify wrong password doesn't match
    const isWrongPassword = await bcrypt.compare('wrongPassword', savedUser.password_hash);
    expect(isWrongPassword).toBe(false);
  });

  it('should register seller user correctly', async () => {
    const sellerInput: RegisterUserInput = {
      email: 'seller@example.com',
      password: 'sellerPassword456',
      role: 'seller',
      full_name: 'Seller User'
    };

    const result = await registerUser(sellerInput);

    expect(result.user.email).toEqual('seller@example.com');
    expect(result.user.role).toEqual('seller');
    expect(result.user.full_name).toEqual('Seller User');
    expect(result.token).toBeDefined();

    // Verify in database
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.email, 'seller@example.com'))
      .execute();

    expect(users).toHaveLength(1);
    expect(users[0].role).toEqual('seller');
  });

  it('should register admin user correctly', async () => {
    const adminInput: RegisterUserInput = {
      email: 'admin@example.com',
      password: 'adminPassword789',
      role: 'admin',
      full_name: 'Admin User'
    };

    const result = await registerUser(adminInput);

    expect(result.user.email).toEqual('admin@example.com');
    expect(result.user.role).toEqual('admin');
    expect(result.user.full_name).toEqual('Admin User');
    expect(result.token).toBeDefined();

    // Verify in database
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.email, 'admin@example.com'))
      .execute();

    expect(users).toHaveLength(1);
    expect(users[0].role).toEqual('admin');
  });

  it('should throw error when email already exists', async () => {
    // Register first user
    await registerUser(testInput);

    // Try to register another user with same email
    const duplicateInput: RegisterUserInput = {
      email: 'test@example.com', // Same email
      password: 'differentPassword',
      role: 'seller',
      full_name: 'Different User'
    };

    await expect(registerUser(duplicateInput)).rejects.toThrow(/already exists/i);
  });

  it('should handle multiple users with different emails', async () => {
    // Register first user
    const result1 = await registerUser(testInput);

    // Register second user with different email
    const secondInput: RegisterUserInput = {
      email: 'second@example.com',
      password: 'anotherPassword',
      role: 'seller',
      full_name: 'Second User'
    };

    const result2 = await registerUser(secondInput);

    // Both should be successful
    expect(result1.user.email).toEqual('test@example.com');
    expect(result2.user.email).toEqual('second@example.com');
    expect(result1.user.id).not.toEqual(result2.user.id);

    // Verify both users exist in database
    const allUsers = await db.select()
      .from(usersTable)
      .execute();

    expect(allUsers).toHaveLength(2);
    
    const emails = allUsers.map(user => user.email);
    expect(emails).toContain('test@example.com');
    expect(emails).toContain('second@example.com');
  });

  it('should not return password hash in response', async () => {
    const result = await registerUser(testInput);

    // Ensure password_hash is not included in the response
    expect((result.user as any).password_hash).toBeUndefined();
    
    // Verify all expected fields are present
    expect(result.user).toHaveProperty('id');
    expect(result.user).toHaveProperty('email');
    expect(result.user).toHaveProperty('role');
    expect(result.user).toHaveProperty('full_name');
    expect(result.user).toHaveProperty('created_at');
    expect(result.user).toHaveProperty('updated_at');
  });
});