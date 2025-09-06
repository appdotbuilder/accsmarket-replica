import { type UserPublic } from '../schema';

export async function getAllUsers(): Promise<UserPublic[]> {
    // This is a placeholder declaration! Real code should be implemented here.
    // The goal of this handler is to fetch all users for admin dashboard.
    // Should only be accessible by admin users. Returns user data without password hashes
    return Promise.resolve([]);
}