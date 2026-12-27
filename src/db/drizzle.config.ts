import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config();

const databaseUrl = process.env.DATABASE_URL;
const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER || process.env.SQL_USER;
const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;
const parsedPort = Number(process.env.SQL_PORT || 5432);
const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5432;
const useSsl = process.env.SQL_SSL === "true" || process.env.SQL_SSL === "1";

let dbCredentials:
  | { url: string }
  | {
      host: string;
      port: number;
      user: string;
      password: string;
      database: string;
      ssl: boolean | { rejectUnauthorized: boolean };
    };

if (databaseUrl && !sqlHost) {
  console.log("Using DATABASE_URL to connect to database.");
  dbCredentials = { url: databaseUrl };
} else {
  if (!sqlHost) {
    throw new Error("SQL_HOST (or DATABASE_URL) must be set in environment variables.");
  }
  if (!sqlDbName) {
    throw new Error("SQL_DB_NAME must be set in environment variables.");
  }
  if (!user) {
    throw new Error("SQL_ADMIN_USER (or SQL_USER) must be set in environment variables.");
  }
  if (!password) {
    throw new Error("SQL_ADMIN_PASSWORD (or SQL_PASSWORD) must be set in environment variables.");
  }
  console.log(`Using user: ${user} to connect to database.`);
  dbCredentials = {
    host: sqlHost,
    port,
    user,
    password,
    database: sqlDbName,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  };
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials,
  verbose: true,
});
