import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable } from '../db/schema';
import { getAllUsers } from '../handlers/get_all_users';
import bcrypt from 'bcrypt';

describe('getAllUsers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when no users exist', async () => {
    const result = await getAllUsers();
    
    expect(result).toEqual([]);
    expect(Array.isArray(result)).toBe(true);
  });

  it('should return all users without password hashes', async () => {
    // Create test users
    const hashedPassword1 = await bcrypt.hash('password123', 10);
    const hashedPassword2 = await bcrypt.hash('password456', 10);

    await db.insert(usersTable).values([
      {
        email: 'buyer@example.com',
        password_hash: hashedPassword1,
        role: 'buyer',
        full_name: 'John Buyer'
      },
      {
        email: 'seller@example.com',
        password_hash: hashedPassword2,
        role: 'seller',
        full_name: 'Jane Seller'
      },
      {
        email: 'admin@example.com',
        password_hash: hashedPassword2,
        role: 'admin',
        full_name: 'Admin User'
      }
    ]).execute();

    const result = await getAllUsers();

    expect(result).toHaveLength(3);
    
    // Verify no password hashes are returned
    result.forEach(user => {
      expect(user).not.toHaveProperty('password_hash');
      expect(user.id).toBeDefined();
      expect(user.email).toBeDefined();
      expect(user.role).toBeDefined();
      expect(user.full_name).toBeDefined();
      expect(user.created_at).toBeInstanceOf(Date);
      expect(user.updated_at).toBeInstanceOf(Date);
    });

    // Verify specific user data
    const buyerUser = result.find(user => user.email === 'buyer@example.com');
    expect(buyerUser).toBeDefined();
    expect(buyerUser?.role).toBe('buyer');
    expect(buyerUser?.full_name).toBe('John Buyer');

    const sellerUser = result.find(user => user.email === 'seller@example.com');
    expect(sellerUser).toBeDefined();
    expect(sellerUser?.role).toBe('seller');
    expect(sellerUser?.full_name).toBe('Jane Seller');

    const adminUser = result.find(user => user.email === 'admin@example.com');
    expect(adminUser).toBeDefined();
    expect(adminUser?.role).toBe('admin');
    expect(adminUser?.full_name).toBe('Admin User');
  });

  it('should return users with all valid roles', async () => {
    // Create users with different roles
    const hashedPassword = await bcrypt.hash('password123', 10);

    await db.insert(usersTable).values([
      {
        email: 'buyer1@example.com',
        password_hash: hashedPassword,
        role: 'buyer',
        full_name: 'Buyer One'
      },
      {
        email: 'buyer2@example.com',
        password_hash: hashedPassword,
        role: 'buyer',
        full_name: 'Buyer Two'
      },
      {
        email: 'seller1@example.com',
        password_hash: hashedPassword,
        role: 'seller',
        full_name: 'Seller One'
      },
      {
        email: 'admin1@example.com',
        password_hash: hashedPassword,
        role: 'admin',
        full_name: 'Admin One'
      }
    ]).execute();

    const result = await getAllUsers();

    expect(result).toHaveLength(4);

    // Count users by role
    const buyerCount = result.filter(user => user.role === 'buyer').length;
    const sellerCount = result.filter(user => user.role === 'seller').length;
    const adminCount = result.filter(user => user.role === 'admin').length;

    expect(buyerCount).toBe(2);
    expect(sellerCount).toBe(1);
    expect(adminCount).toBe(1);
  });

  it('should return users with correct data types', async () => {
    const hashedPassword = await bcrypt.hash('password123', 10);

    await db.insert(usersTable).values({
      email: 'test@example.com',
      password_hash: hashedPassword,
      role: 'buyer',
      full_name: 'Test User'
    }).execute();

    const result = await getAllUsers();

    expect(result).toHaveLength(1);
    
    const user = result[0];
    expect(typeof user.id).toBe('number');
    expect(typeof user.email).toBe('string');
    expect(typeof user.role).toBe('string');
    expect(typeof user.full_name).toBe('string');
    expect(user.created_at).toBeInstanceOf(Date);
    expect(user.updated_at).toBeInstanceOf(Date);
    
    // Verify role is a valid enum value
    expect(['buyer', 'seller', 'admin']).toContain(user.role);
  });

  it('should maintain correct user ordering', async () => {
    const hashedPassword = await bcrypt.hash('password123', 10);

    // Insert users in a specific order
    const insertedUsers = [];
    for (let i = 1; i <= 3; i++) {
      const insertResult = await db.insert(usersTable).values({
        email: `user${i}@example.com`,
        password_hash: hashedPassword,
        role: 'buyer',
        full_name: `User ${i}`
      }).returning().execute();
      insertedUsers.push(insertResult[0]);
    }

    const result = await getAllUsers();

    expect(result).toHaveLength(3);
    
    // Should maintain insertion order (by ID)
    for (let i = 0; i < result.length - 1; i++) {
      expect(result[i].id).toBeLessThan(result[i + 1].id);
    }
  });
});