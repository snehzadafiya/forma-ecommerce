import test from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../server/database.js";
import { reconcile } from "../scripts/payments.mjs";

test("startup settles only verified paid sandbox sessions, once", async (t) => {
  const db = await openDatabase("", ":memory:");
  t.after(() => db.close());
  const changes = [
    {},
    { amount_total: 1 },
    { payment_status: "unpaid" },
    { livemode: true },
    { metadata: { orderId: "different" } },
    { currency: "usd" },
    { status: "open" },
  ];
  for (const i of changes.keys()) {
    const id = String(i);
    await db.put("orders", id, {
      id,
      sessionId: "cs_test_" + id,
      payment: "pending",
      total: 99,
      owner: "shopper",
      items: [],
      redirect: "checkout",
    });
  }
  const stripe = {
    checkout: {
      sessions: {
        async retrieve(id) {
          const orderId = id.slice(8);
          return {
            id,
            metadata: { orderId },
            payment_status: "paid",
            livemode: false,
            status: "complete",
            currency: "inr",
            amount_total: 9900,
            ...changes[orderId],
          };
        },
      },
    },
  };
  await reconcile(db, stripe);
  await reconcile(db, stripe);
  const paid = await db.get("orders", "0");
  assert.equal(paid.payment, "paid");
  assert.equal(paid.status, "Placed");
  assert.equal(paid.redirect, undefined);
  for (const row of await db.list("orders"))
    if (row.id !== "0") assert.equal(row.payment, "pending");
});
