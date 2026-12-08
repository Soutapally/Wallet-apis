import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { initializeDatabase } from "../src/config/database.js";

function createTestContext() {
  const database = initializeDatabase(":memory:");
  return { app: createApp({ database }), database };
}

test("health endpoint reports that the API is running", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const response = await request(app).get("/health");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { status: "ok" });
});

test("unknown routes return a JSON 404", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const response = await request(app).get("/unknown");
  assert.equal(response.status, 404);
  assert.deepEqual(response.body, { error: "route_not_found" });
});

test("creates accounts, accepts deposits, and returns balances", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const created = await request(app).post("/accounts").send({});
  assert.equal(created.status, 201);
  assert.equal(created.body.balancePaise, 0);

  const deposited = await request(app)
    .post(`/accounts/${created.body.id}/deposits`)
    .send({ amountPaise: 1250 });
  assert.equal(deposited.status, 200);
  assert.deepEqual(deposited.body, {
    accountId: created.body.id,
    balancePaise: 1250,
  });

  const balance = await request(app).get(`/accounts/${created.body.id}/balance`);
  assert.equal(balance.status, 200);
  assert.equal(balance.body.balancePaise, 1250);
});

test("successful transfer debits sender and credits receiver", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const source = await request(app).post("/accounts").send({});
  const destination = await request(app).post("/accounts").send({});
  await request(app)
    .post(`/accounts/${source.body.id}/deposits`)
    .send({ amountPaise: 50000 });

  const transferred = await request(app).post("/transfers").send({
    fromAccountId: source.body.id,
    toAccountId: destination.body.id,
    amountPaise: 20000,
  });

  assert.equal(transferred.status, 201);
  assert.equal(transferred.body.amountPaise, 20000);
  const sourceBalance = await request(app)
    .get(`/accounts/${source.body.id}/balance`);
  const destinationBalance = await request(app)
    .get(`/accounts/${destination.body.id}/balance`);
  assert.equal(sourceBalance.body.balancePaise, 30000);
  assert.equal(destinationBalance.body.balancePaise, 20000);
});

test("replays an idempotent transfer without moving money twice", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const sender = await request(app).post("/accounts").send({});
  const receiver = await request(app).post("/accounts").send({});
  await request(app)
    .post(`/accounts/${sender.body.id}/deposits`)
    .send({ amountPaise: 10000 });

  const transferBody = {
    fromAccountId: sender.body.id,
    toAccountId: receiver.body.id,
    amountPaise: 3000,
  };
  const first = await request(app)
    .post("/transfers")
    .set("Idempotency-Key", "transfer-retry-1")
    .send(transferBody);
  const duplicate = await request(app)
    .post("/transfers")
    .set("Idempotency-Key", "transfer-retry-1")
    .send(transferBody);

  assert.equal(first.status, 201);
  assert.equal(duplicate.status, 201);
  assert.deepEqual(duplicate.body, first.body);
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM transfers").get().count,
    1,
  );
  assert.equal(
    database.prepare("SELECT balance_paise FROM accounts WHERE id = ?").get(sender.body.id)
      .balance_paise,
    7000,
  );
  assert.equal(
    database.prepare("SELECT balance_paise FROM accounts WHERE id = ?").get(receiver.body.id)
      .balance_paise,
    3000,
  );
});

test("rejects reusing an idempotency key with different parameters", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const sender = await request(app).post("/accounts").send({});
  const receiver = await request(app).post("/accounts").send({});
  await request(app)
    .post(`/accounts/${sender.body.id}/deposits`)
    .send({ amountPaise: 10000 });

  const firstBody = {
    fromAccountId: sender.body.id,
    toAccountId: receiver.body.id,
    amountPaise: 3000,
  };
  const first = await request(app)
    .post("/transfers")
    .set("Idempotency-Key", "transfer-reuse-1")
    .send(firstBody);
  const reused = await request(app)
    .post("/transfers")
    .set("Idempotency-Key", "transfer-reuse-1")
    .send({ ...firstBody, amountPaise: 4000 });

  assert.equal(first.status, 201);
  assert.equal(reused.status, 409);
  assert.deepEqual(reused.body, { error: "idempotency_key_reused" });
  assert.equal(
    database.prepare("SELECT balance_paise FROM accounts WHERE id = ?").get(sender.body.id)
      .balance_paise,
    7000,
  );
  assert.equal(
    database.prepare("SELECT balance_paise FROM accounts WHERE id = ?").get(receiver.body.id)
      .balance_paise,
    3000,
  );
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM transfers").get().count,
    1,
  );
});

test("refuses an insufficient transfer without changing balances", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const source = await request(app).post("/accounts").send({});
  const destination = await request(app).post("/accounts").send({});
  await request(app)
    .post(`/accounts/${source.body.id}/deposits`)
    .send({ amountPaise: 10000 });

  const refused = await request(app).post("/transfers").send({
    fromAccountId: source.body.id,
    toAccountId: destination.body.id,
    amountPaise: 20000,
  });

  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body, { error: "insufficient_funds" });
  const sourceBalance = await request(app)
    .get(`/accounts/${source.body.id}/balance`);
  const destinationBalance = await request(app)
    .get(`/accounts/${destination.body.id}/balance`);
  assert.equal(sourceBalance.body.balancePaise, 10000);
  assert.equal(destinationBalance.body.balancePaise, 0);
});

test("rejects zero, negative, fractional, and missing amounts", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const created = await request(app).post("/accounts").send({});
  for (const body of [
    { amountPaise: 0 },
    { amountPaise: -1 },
    { amountPaise: 1.5 },
    {},
  ]) {
    const invalid = await request(app)
      .post(`/accounts/${created.body.id}/deposits`)
      .send(body);
    assert.equal(invalid.status, 400);
    assert.deepEqual(invalid.body, { error: "invalid_amount" });
  }
});

test("rejects transfers involving nonexistent account IDs", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const existing = await request(app).post("/accounts").send({});
  const missingSource = await request(app).post("/transfers").send({
    fromAccountId: "missing",
    toAccountId: existing.body.id,
    amountPaise: 1,
  });
  const missingDestination = await request(app).post("/transfers").send({
    fromAccountId: existing.body.id,
    toAccountId: "missing",
    amountPaise: 1,
  });

  assert.equal(missingSource.status, 404);
  assert.deepEqual(missingSource.body, { error: "account_not_found" });
  assert.equal(missingDestination.status, 404);
  assert.deepEqual(missingDestination.body, { error: "account_not_found" });
});

test("rejects a transfer to the same account", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const account = await request(app).post("/accounts").send({});
  const response = await request(app).post("/transfers").send({
    fromAccountId: account.body.id,
    toAccountId: account.body.id,
    amountPaise: 1,
  });

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: "same_account_transfer" });
});

test("serializes concurrent transfers without overspending or changing total funds", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const sender = await request(app).post("/accounts").send({});
  await request(app)
    .post(`/accounts/${sender.body.id}/deposits`)
    .send({ amountPaise: 10000 });

  const receivers = await Promise.all(
    Array.from({ length: 5 }, () => request(app).post("/accounts").send({})),
  );
  const totalBefore = database
    .prepare("SELECT SUM(balance_paise) AS total FROM accounts")
    .get().total;

  const results = await Promise.all(
    receivers.map((receiver) =>
      request(app).post("/transfers").send({
        fromAccountId: sender.body.id,
        toAccountId: receiver.body.id,
        amountPaise: 3000,
      }),
    ),
  );

  const successfulTransfers = results.filter((result) => result.status === 201);
  const refusedTransfers = results.filter((result) => result.status === 409);
  assert.equal(successfulTransfers.length, 3);
  assert.equal(refusedTransfers.length, 2);
  for (const result of refusedTransfers) {
    assert.deepEqual(result.body, { error: "insufficient_funds" });
  }

  const after = database
    .prepare(
      "SELECT SUM(balance_paise) AS total, MIN(balance_paise) AS minimum FROM accounts",
    )
    .get();
  assert.equal(after.total, totalBefore);
  assert.ok(after.minimum >= 0);
  assert.equal(
    database.prepare("SELECT balance_paise FROM accounts WHERE id = ?").get(sender.body.id)
      .balance_paise,
    1000,
  );
  assert.equal(
    database.prepare("SELECT COUNT(*) AS count FROM transfers").get().count,
    successfulTransfers.length,
  );
});

test("rejects missing transfer fields", async (context) => {
  const { app, database } = createTestContext();
  context.after(() => database.close());

  const response = await request(app).post("/transfers").send({
    fromAccountId: "source-id",
    amountPaise: 1,
  });

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: "invalid_account_id" });
});
