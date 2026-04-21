import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "@/db/schema";
import { env, sqlitePathFromDatabaseUrl } from "./env";

function openDatabase() {
  const dbPath = resolve(sqlitePathFromDatabaseUrl(env.DATABASE_URL));
  const dir = dirname(dbPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  return sqlite;
}

declare global {
  // eslint-disable-next-line no-var
  var __sma_sqlite: ReturnType<typeof openDatabase> | undefined;
}

export const sqlite = globalThis.__sma_sqlite ?? openDatabase();
if (env.NODE_ENV !== "production") globalThis.__sma_sqlite = sqlite;

export const db = drizzle(sqlite, { schema });
export { schema };
