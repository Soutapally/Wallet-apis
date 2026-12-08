# Wallet API

A small REST API for creating wallet accounts, depositing integer paise, reading balances, and transferring funds. SQLite stores account balances and transfer records.

## Technology stack

- Node.js with JavaScript ES modules
- Express 5
- SQLite through `better-sqlite3`
- Node.js built-in test runner and Supertest

## Prerequisites

- Node.js 20 or newer and npm
- A platform with a compatible `better-sqlite3` prebuilt binary. If one is not available, a C/C++ build toolchain may be needed to install the native module.

## Installation and startup

From the project directory, install dependencies:

```sh
npm install
```

Start the API with one command:

```sh
npm start
```

The server listens on port `3000` by default and creates `wallet.sqlite` in the current working directory. Configure `PORT` or `DATABASE_PATH` to change those defaults. `GET /health` returns `{ "status": "ok" }`.

## API endpoints

All amounts are integer paise. The API does not accept rupee amounts or perform currency conversion.

### Create an account

`POST /accounts`

Request:

```json
{}
```

Response (`201 Created`):

```json
{
  "id": "e3796c50-85a4-41d7-b7c2-16abe1a39328",
  "balancePaise": 0
}
```

### Deposit

`POST /accounts/:accountId/deposits`

Request:

```json
{
  "amountPaise": 50000
}
```

Response (`200 OK`):

```json
{
  "accountId": "e3796c50-85a4-41d7-b7c2-16abe1a39328",
  "balancePaise": 50000
}
```

### Read an account balance

`GET /accounts/:accountId/balance`

Response (`200 OK`):

```json
{
  "accountId": "e3796c50-85a4-41d7-b7c2-16abe1a39328",
  "balancePaise": 50000
}
```

### Transfer

`POST /transfers`

Request:

```json
{
  "fromAccountId": "e3796c50-85a4-41d7-b7c2-16abe1a39328",
  "toAccountId": "b525bc27-5421-482f-906c-05d39e578cff",
  "amountPaise": 20000
}
```

An optional `Idempotency-Key` header makes safe retries possible. Repeating the same key with the same parameters returns the original transfer response without moving funds again. Reusing a key with different parameters returns `409 Conflict`.

Response (`201 Created`):

```json
{
  "id": "8af6f1d3-8085-4e7c-93a1-21f16cd26638",
  "fromAccountId": "e3796c50-85a4-41d7-b7c2-16abe1a39328",
  "toAccountId": "b525bc27-5421-482f-906c-05d39e578cff",
  "amountPaise": 20000
}
```

### Errors

Errors use JSON, for example `{ "error": "insufficient_funds" }`.

- `400 Bad Request`: invalid JSON, amount, account ID, idempotency key, or same-account transfer
- `404 Not Found`: account or route does not exist
- `409 Conflict`: insufficient funds, balance limit exceeded, or idempotency key reused with different parameters
- `500 Internal Server Error`: unexpected server/database error

## Tests

Run the test suite with:

```sh
npm test
```

Each test creates its own in-memory SQLite database. The suite covers account creation, deposits, balance reads, successful and refused transfers, invalid input, missing accounts, same-account transfers, concurrent transfers, idempotency replays, and idempotency key conflicts.

## Important design decisions

- Balances and transfer amounts are integer paise and are validated as positive safe integers.
- SQLite constraints prevent negative balances and non-integer stored balances.
- A transfer uses one immediate SQLite transaction for the conditional debit, credit, and transfer record. The debit updates only when the sender has enough funds, so a failed step rolls back the whole transfer.
- A unique partial index enforces uniqueness for non-null idempotency keys. The key lookup and transfer run in the same transaction.
- Database initialization is separate from app creation and server startup so tests can use isolated in-memory databases.

## Known limitations

- There is no authentication or authorization; anyone who can reach the API can create accounts and submit deposits or transfers.
- Deposits update the account balance but are not recorded in a separate ledger.
- The service is intended as a small single-service example. It has no operational features such as rate limiting, structured logging, monitoring, or backups.
- Idempotency keys do not expire and are unique across the database. They are limited to 255 characters.
- The application caps balances at JavaScript's maximum safe integer so values remain exact when returned as JSON numbers.
