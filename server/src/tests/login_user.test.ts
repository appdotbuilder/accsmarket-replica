import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable } from '../db/schema';
import { type LoginUserInput } from '../schema';
import { loginUser } from '../handlers/login_user';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';

// Test inputs
const testUserData = {
  email: 'test@example.com',
  password: 'password123',
  role: 'buyer' as const,
  full_name: 'Test User'
};

const loginInput: LoginUserInput = {
  email: testUserData.email,
  password: testUserData.password
};

describe('loginUser', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should successfully login with valid credentials', async () => {
    // Create user with hashed password
    const hashedPassword = await bcrypt.hash(testUserData.password, 10);
    const [createdUser] = await db.insert(usersTable)
      .values({
        email: testUserData.email,
        password_hash: hashedPassword,
        role: testUserData.role,
        full_name: testUserData.full_name
      })
      .returning()
      .execute();

    const result = await loginUser(loginInput);

    // Verify user data
    expect(result.user.id).toBe(createdUser.id);
    expect(result.user.email).toBe(testUserData.email);
    expect(result.user.role).toBe(testUserData.role);
    expect(result.user.full_name).toBe(testUserData.full_name);
    expect(result.user.created_at).toBeInstanceOf(Date);
    expect(result.user.updated_at).toBeInstanceOf(Date);

    // Verify token is present and valid
    expect(result.token).toBeDefined();
    expect(typeof result.token).toBe('string');
    expect(result.token.length).toBeGreaterThan(0);

    // Verify JWT token can be decoded
    const decoded = jwt.verify(result.token, process.env['JWT_SECRET'] || 'fallback-secret') as any;
    expect(decoded.userId).toBe(createdUser.id);
    expect(decoded.email).toBe(testUserData.email);
    expect(decoded.role).toBe(testUserData.role);
  });

  it('should fail with invalid email', async () => {
    // Create user first
    const hashedPassword = await bcrypt.hash(testUserData.password, 10);
    await db.insert(usersTable)
      .values({
        email: testUserData.email,
        password_hash: hashedPassword,
        role: testUserData.role,
        full_name: testUserData.full_name
      })
      .execute();

    const invalidEmailInput: LoginUserInput = {
      email: 'nonexistent@example.com',
      password: testUserData.password
    };

    await expect(loginUser(invalidEmailInput))
      .rejects.toThrow(/invalid email or password/i);
  });

  it('should fail with invalid password', async () => {
    // Create user first
    const hashedPassword = await bcrypt.hash(testUserData.password, 10);
    await db.insert(usersTable)
      .values({
        email: testUserData.email,
        password_hash: hashedPassword,
        role: testUserData.role,
        full_name: testUserData.full_name
      })
      .execute();

    const invalidPasswordInput: LoginUserInput = {
      email: testUserData.email,
      password: 'wrongpassword'
    };

    await expect(loginUser(invalidPasswordInput))
      .rejects.toThrow(/invalid email or password/i);
  });

  it('should work with different user roles', async () => {
    // Test with seller role
    const sellerData = {
      ...testUserData,
      email: 'seller@example.com',
      role: 'seller' as const
    };

    const hashedPassword = await bcrypt.hash(sellerData.password, 10);
    const [createdSeller] = await db.insert(usersTable)
      .values({
        email: sellerData.email,
        password_hash: hashedPassword,
        role: sellerData.role,
        full_name: sellerData.full_name
      })
      .returning()
      .execute();

    const sellerLoginInput: LoginUserInput = {
      email: sellerData.email,
      password: sellerData.password
    };

    const result = await loginUser(sellerLoginInput);

    expect(result.user.role).toBe('seller');
    expect(result.user.email).toBe(sellerData.email);
    expect(result.user.id).toBe(createdSeller.id);

    // Verify JWT contains correct role
    const decoded = jwt.verify(result.token, process.env['JWT_SECRET'] || 'fallback-secret') as any;
    expect(decoded.role).toBe('seller');
  });

  it('should not return password hash in response', async () => {
    // Create user
    const hashedPassword = await bcrypt.hash(testUserData.password, 10);
    await db.insert(usersTable)
      .values({
        email: testUserData.email,
        password_hash: hashedPassword,
        role: testUserData.role,
        full_name: testUserData.full_name
      })
      .execute();

    const result = await loginUser(loginInput);

    // Verify password_hash is not in response
    expect((result.user as any).password_hash).toBeUndefined();
    expect(Object.keys(result.user)).not.toContain('password_hash');
  });
});