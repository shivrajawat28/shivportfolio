import { db as defaultDb, sanitizeDbError, type AppDatabase } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(
  uid: string,
  email: string,
  database: AppDatabase = defaultDb
) {
  try {
    const result = await database
      .insert(users)
      .values({
        uid,
        email: email.trim().toLowerCase(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email.trim().toLowerCase(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    throw sanitizeDbError(error, 'getOrCreateUser');
  }
}
