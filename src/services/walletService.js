import { randomUUID } from "node:crypto";

export class WalletError extends Error {
  constructor(code, status) {
    super(code);
    this.name = "WalletError";
    this.code = code;
    this.status = status;
  }
}

function requireDatabase(database) {
  if (!database) {
    throw new Error("A database connection is required");
  }
}

function validateAmount(amountPaise) {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new WalletError("invalid_amount", 400);
  }
}

function validateAccountId(accountId) {
  if (typeof accountId !== "string" || accountId.trim() === "") {
    throw new WalletError("invalid_account_id", 400);
  }
}

function validateIdempotencyKey(idempotencyKey) {
  if (idempotencyKey == null) return;
  if (
    typeof idempotencyKey !== "string" ||
    idempotencyKey.trim() === "" ||
    idempotencyKey.length > 255
  ) {
    throw new WalletError("invalid_idempotency_key", 400);
  }
}

function requireAccount(database, accountId) {
  const account = database
    .prepare("SELECT id, balance_paise FROM accounts WHERE id = ?")
    .get(accountId);
  if (!account) {
    throw new WalletError("account_not_found", 404);
  }
  return account;
}

export function createAccount(database) {
  requireDatabase(database);
  const id = randomUUID();
  database.prepare("INSERT INTO accounts (id) VALUES (?)").run(id);
  return { id, balancePaise: 0 };
}

export function getBalance(database, accountId) {
  requireDatabase(database);
  validateAccountId(accountId);
  const account = requireAccount(database, accountId);
  return { accountId: account.id, balancePaise: account.balance_paise };
}

export function deposit(database, accountId, amountPaise) {
  requireDatabase(database);
  validateAccountId(accountId);
  validateAmount(amountPaise);

  const result = database
    .prepare(
      `UPDATE accounts
       SET balance_paise = balance_paise + ?
       WHERE id = ? AND balance_paise <= ?`,
    )
    .run(amountPaise, accountId, Number.MAX_SAFE_INTEGER - amountPaise);

  if (result.changes === 0) {
    requireAccount(database, accountId);
    throw new WalletError("balance_limit_exceeded", 409);
  }

  const account = requireAccount(database, accountId);
  return { accountId: account.id, balancePaise: account.balance_paise };
}

export function transfer(
  database,
  fromAccountId,
  toAccountId,
  amountPaise,
  idempotencyKey,
) {
  requireDatabase(database);
  validateIdempotencyKey(idempotencyKey);

  const executeTransfer = database.transaction(() => {
    if (idempotencyKey != null) {
      const previous = database
        .prepare(
          `SELECT id, from_account_id, to_account_id, amount_paise
           FROM transfers WHERE idempotency_key = ?`,
        )
        .get(idempotencyKey);

      if (previous) {
        if (
          previous.from_account_id !== fromAccountId ||
          previous.to_account_id !== toAccountId ||
          previous.amount_paise !== amountPaise
        ) {
          throw new WalletError("idempotency_key_reused", 409);
        }
        return {
          id: previous.id,
          fromAccountId: previous.from_account_id,
          toAccountId: previous.to_account_id,
          amountPaise: previous.amount_paise,
        };
      }
    }

    validateAccountId(fromAccountId);
    validateAccountId(toAccountId);
    validateAmount(amountPaise);
    if (fromAccountId === toAccountId) {
      throw new WalletError("same_account_transfer", 400);
    }

    requireAccount(database, fromAccountId);
    requireAccount(database, toAccountId);

    const debit = database
      .prepare(
        `UPDATE accounts
         SET balance_paise = balance_paise - ?
         WHERE id = ? AND balance_paise >= ?`,
      )
      .run(amountPaise, fromAccountId, amountPaise);

    if (debit.changes !== 1) {
      throw new WalletError("insufficient_funds", 409);
    }

    const credit = database
      .prepare(
        `UPDATE accounts
         SET balance_paise = balance_paise + ?
         WHERE id = ? AND balance_paise <= ?`,
      )
      .run(amountPaise, toAccountId, Number.MAX_SAFE_INTEGER - amountPaise);
    if (credit.changes !== 1) {
      throw new WalletError("balance_limit_exceeded", 409);
    }

    const id = randomUUID();
    database
      .prepare(
        `INSERT INTO transfers
           (id, from_account_id, to_account_id, amount_paise, idempotency_key)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(id, fromAccountId, toAccountId, amountPaise, idempotencyKey ?? null);

    return { id, fromAccountId, toAccountId, amountPaise };
  });

  return executeTransfer.immediate();
}
