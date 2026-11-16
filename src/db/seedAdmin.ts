import 'dotenv/config';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { eq, or } from 'drizzle-orm';
import { initDatabase } from './index.ts';
import * as schema from './schema.ts';

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const username =
    process.env.ADMIN_USERNAME?.trim().toLowerCase() ||
    (email ? email.split('@')[0] : '');
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !username || !password) {
    console.error(
      'Missing ADMIN_EMAIL, ADMIN_USERNAME, or ADMIN_PASSWORD environment variables.'
    );
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters long.');
    process.exit(1);
  }

  const { db } = initDatabase();
  const existing = db
    .select()
    .from(schema.adminUsers)
    .where(
      or(
        eq(schema.adminUsers.email, email),
        eq(schema.adminUsers.username, username)
      )
    )
    .get();

  const passwordHash = await bcrypt.hash(password, 12);
  const now = Date.now();

  if (existing) {
    db.update(schema.adminUsers)
      .set({
        email,
        username,
        passwordHash,
        updatedAt: now,
      })
      .where(eq(schema.adminUsers.id, existing.id))
      .run();
    console.log(`Updated admin credentials for ${email} (${username}).`);
  } else {
    db.insert(schema.adminUsers)
      .values({
        id: crypto.randomUUID(),
        username,
        email,
        passwordHash,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    console.log(`Created admin account for ${email} (${username}).`);
  }
}

main().catch((err) => {
  console.error('Failed to seed admin user:', err);
  process.exit(1);
});
