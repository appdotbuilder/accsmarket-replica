import { db } from '../db';
import { usersTable } from '../db/schema';
import { type RegisterUserInput, type AuthResponse } from '../schema';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';

export async function registerUser(input: RegisterUserInput): Promise<AuthResponse> {
  try {
    // Check if user already exists
    const existingUsers = await db.select()
      .from(usersTable)
      .where(eq(usersTable.email, input.email))
      .execute();

    if (existingUsers.length > 0) {
      throw new Error('User with this email already exists');
    }

    // Hash the password
    const saltRounds = 10;
    const password_hash = await bcrypt.hash(input.password, saltRounds);

    // Insert new user
    const result = await db.insert(usersTable)
      .values({
        email: input.email,
        password_hash,
        role: input.role,
        full_name: input.full_name
      })
      .returning()
      .execute();

    const user = result[0];

    // Generate JWT token
    const token = jwt.sign(
      { 
        userId: user.id, 
        email: user.email, 
        role: user.role 
      },
      process.env['JWT_SECRET'] || 'default_secret_key_for_development',
      { expiresIn: '7d' }
    );

    // Return user data (without password hash) and token
    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        full_name: user.full_name,
        created_at: user.created_at,
        updated_at: user.updated_at
      },
      token
    };
  } catch (error) {
    console.error('User registration failed:', error);
    throw error;
  }
}