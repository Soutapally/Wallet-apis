import Database from "better-sqlite3";

/**
 * Open and initialize a database. Pass ":memory:" or a temporary file path
 * from tests to keep test data isolated. Importing this module has no side effects.
 */
export function initializeDatabase(databasePath = "./wallet.sqlite") {
  const database = new Database(databasePath);
  database.pragma("foreign_keys = ON");
  database.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      balance_paise INTEGER NOT NULL DEFAULT 0
        CHECK (typeof(balance_paise) = 'integer' AND balance_paise >= 0),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS transfers (
      id TEXT PRIMARY KEY,
      from_account_id TEXT NOT NULL REFERENCES accounts(id),
      to_account_id TEXT NOT NULL REFERENCES accounts(id),
      amount_paise INTEGER NOT NULL
        CHECK (typeof(amount_paise) = 'integer' AND amount_paise > 0),
      idempotency_key TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Add the optional column to databases created before idempotency support.
  const transferColumns = database.pragma("table_info(transfers)");
  if (!transferColumns.some((column) => column.name === "idempotency_key")) {
    database.exec("ALTER TABLE transfers ADD COLUMN idempotency_key TEXT");
  }
  database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS transfers_idempotency_key_unique
    ON transfers(idempotency_key)
    WHERE idempotency_key IS NOT NULL;
  `);
  return database;
}
