import { db } from '../db';
import { usersTable } from '../db/schema';
import { type UserPublic } from '../schema';

export async function getAllUsers(): Promise<UserPublic[]> {
  try {
    // Fetch all users from the database
    const users = await db.select({
      id: usersTable.id,
      email: usersTable.email,
      role: usersTable.role,
      full_name: usersTable.full_name,
      created_at: usersTable.created_at,
      updated_at: usersTable.updated_at
    })
    .from(usersTable)
    .execute();

    return users;
  } catch (error) {
    console.error('Failed to fetch all users:', error);
    throw error;
  }
}