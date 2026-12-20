#!/usr/bin/env node
/**
 * CLI Utility: Create or reset a Local SUPER_ADMIN user directly on the server.
 * Usage:
 *   npm run local:admin -- --username admin --password "StrongPassword123" --name "مدير المركز" --email "admin@clinic.local"
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const { Pool } = pg;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        out[key] = next;
        i++;
      } else {
        out[key] = 'true';
      }
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const username = String(args.username || '').trim().toLowerCase();
  const password = String(args.password || '');
  const fullName = String(args.name || 'مدير النظام العام').trim();
  const email = String(args.email || (username ? `${username}@clinic.local` : '')).trim().toLowerCase();

  if (!username || !/^[a-z0-9._-]{3,40}$/.test(username)) {
    console.error(
      'Usage: npm run local:admin -- --username admin --password "YourStrongPassword" --name "مدير النظام" [--email admin@clinic.local]'
    );
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('Error: --password must be at least 8 characters long.');
    process.exit(1);
  }

  const host = process.env.SQL_HOST === 'postgres' ? '127.0.0.1' : process.env.SQL_HOST || '127.0.0.1';
  const port = Number(process.env.SQL_PORT || 5432);
  const pool = new Pool(
    process.env.DATABASE_URL && !process.env.SQL_HOST
      ? { connectionString: process.env.DATABASE_URL }
      : {
          host,
          port: Number.isFinite(port) ? port : 5432,
          user: process.env.SQL_ADMIN_USER || process.env.SQL_USER,
          password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          ssl: process.env.SQL_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
        }
  );

  try {
    const passwordHash = await bcrypt.hash(password, 12);

    const existing = await pool.query(
      `SELECT id, username, email, full_name FROM users WHERE lower(coalesce(username, '')) = $1 OR lower(coalesce(email, '')) = $2 LIMIT 1`,
      [username, email]
    );

    if (existing.rows.length > 0) {
      const target = existing.rows[0];
      await pool.query(
        `UPDATE users SET username = $1, password_hash = $2, role = 'SUPER_ADMIN', is_active = true, updated_at = NOW() WHERE id = $3`,
        [username, passwordHash, target.id]
      );
      console.log(`Updated existing user (${target.full_name}) with local login username="${username}" and role=SUPER_ADMIN.`);
    } else {
      const id = crypto.randomUUID();
      await pool.query(
        `INSERT INTO users (id, username, email, password_hash, full_name, role, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'SUPER_ADMIN', true, NOW(), NOW())`,
        [id, username, email, passwordHash, fullName]
      );
      console.log(`Created new local SUPER_ADMIN user: username="${username}", email="${email}".`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Failed to create/update local admin:', err.message || err);
  process.exit(1);
});
