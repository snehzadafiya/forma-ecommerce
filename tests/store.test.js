import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import Stripe from "stripe";
import { openDatabase } from "../server/database.js";
import { makeApp } from "../server/app.js";
import { rank } from "../shared/rank.js";
import catalog from "../shared/catalog.json" with { type: "json" };

const customer = {
  name: "Test Shopper",
  email: "test@example.invalid",
  password: "example-only-9382",
};
async function setup(t, options = {}) {
  const url = process.env.TEST_MONGO_URI
    ? new URL(process.env.TEST_MONGO_URI)
    : null;
  if (url) url.pathname = "/forma_test_" + randomUUID().replaceAll("-", "");
  const db = await openDatabase(url?.href, ":memory:");
  const app = await makeApp(db, options);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.close();
    await db.close();
  });
  function browser() {
    let cookie = "";
    return async (path, body, expected = 200, headers = {}) => {
      const response = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/" + path,
        {
          method: body ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            Cookie: cookie,
            ...headers,
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      if (response.headers.get("set-cookie"))
        cookie = response.headers.get("set-cookie").split(";")[0];
      const value = await response.json();
      assert.equal(response.status, expected, path + " " + (value.error || ""));
      return value;
    };
  }
  return { db, call: browser(), browser };
}
const order = (id = 1, qty = 1) => ({
  cart: { [id]: qty },
  prices: { [id]: catalog[id - 1].price },
  requestId: randomUUID(),
});

test("registration, password hashing, login, logout and role checks", async (t) => {
  const { call, db } = await setup(t);
  await call("checkout", order(), 401);
  await call("auth/register", { ...customer, admin: true });
  const user = (await call("shop")).user;
  assert.equal(user.admin, false);
  assert.equal(user.digest, undefined);
  const [stored] = await db.list("users");
  assert.ok(
    stored.digest && !stored.password && stored.digest !== customer.password,
  );
  await call("admin/orders", {}, 403);
  await call("admin/product", { id: 1, price: 1, stock: 999 }, 403);
  await call("auth/demo", {}, 404);
  await call("auth/register", customer, 409);
  await call("auth/logout", {});
  assert.equal((await call("shop")).user, null);
  await call("auth/login", { ...customer, password: "wrong" }, 401);
  await call("auth/login", customer);
  assert.equal((await call("shop")).user.email, customer.email);
  await call("profile", { cart: {}, saved: [], views: [] }, 403, {
    Origin: "https://attacker.invalid",
  });
});
test("bag, history and favourites persist and remain private", async (t) => {
  const { call, browser } = await setup(t);
  await call("auth/register", customer);
  const p = { cart: { 2: 2 }, views: [2, 1, 2], saved: [3] };
  await call("profile", p);
  await call("auth/logout", {});
  await call("auth/login", customer);
  assert.deepEqual((await call("shop")).profile, p);
  const other = browser();
  await other("auth/register", { ...customer, email: "other@example.invalid" });
  assert.deepEqual((await other("shop")).profile.cart, {});
  await call("checkout", order(2, 2));
  assert.deepEqual((await other("shop")).orders, []);
  assert.deepEqual((await call("shop")).profile.cart, {});
});
test("checkout rejects forged totals, invalid quantities and unavailable inventory", async (t) => {
  const { call } = await setup(t);
  await call("auth/register", customer);
  await call("checkout", { ...order(), prices: { 1: 1 } }, 409);
  await call("checkout", order(2, 9), 409);
  await call("checkout", order(1, -1), 400);
  await call("checkout", order(1, 1.5), 400);
  await call("checkout", { ...order(), cart: { 99: 1 } }, 400);
  assert.equal((await call("shop")).orders.length, 0);
});
test("checkout is idempotent and updates inventory exactly once", async (t) => {
  const { call } = await setup(t);
  await call("auth/register", customer);
  const body = order(1, 2);
  const result = await call("checkout", body);
  assert.equal(result.total, 8998);
  assert.equal(result.payment, "demo");
  assert.equal((await call("checkout", body)).id, result.id);
  const data = await call("shop");
  assert.equal(data.orders.length, 1);
  assert.equal(data.products[0].stock, catalog[0].stock - 2);
});
test("two buyers cannot purchase the last unit twice", async (t) => {
  const { call, browser, db } = await setup(t);
  const other = browser();
  await call("auth/register", customer);
  await other("auth/register", {
    ...customer,
    email: "second@example.invalid",
  });
  await db.put("products", 1, { id: 1, stock: 1, price: 4499 });
  const results = await Promise.allSettled([
    call("checkout", order()),
    other("checkout", order()),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(
    results.find((r) => r.status === "rejected").reason.message,
    /Only 0 left/,
  );
  assert.equal((await db.get("products", 1)).stock, 0);
  assert.equal((await db.list("orders")).length, 1);
});
test("manager edits inventory, detects stale writes and advances orders in sequence", async (t) => {
  const { call } = await setup(t, { demoAdmin: true });
  await call("auth/demo", {});
  const data = { id: 3, price: 3000, stock: 7, oldPrice: 3299, oldStock: 14 };
  await call("admin/product", data);
  await call("admin/product", data, 409);
  const id = (await call("checkout", { ...order(3), prices: { 3: 3000 } })).id;
  await call("admin/status", { id, status: "Delivered" }, 409);
  for (const status of ["Packed", "Shipped", "Delivered"])
    await call("admin/status", { id, status });
  assert.equal((await call("admin/orders", {}))[0].status, "Delivered");
});
for (const event of [
  "checkout.session.completed",
  "checkout.session.expired",
]) {
  test(
    "Stripe signed " +
      event +
      " accepts only correct amounts and handles duplicate events",
    async (t) => {
      const secret = "whsec_unit_fixture";
      const stripe = new Stripe("sk_test_unit_fixture");
      let invoice;
      stripe.checkout.sessions.create = async (body) => {
        invoice = body;
        return { id: "cs_test_order", url: "https://checkout.stripe.com/test" };
      };
      const { call } = await setup(t, {
        stripeClient: stripe,
        webhookSecret: secret,
      });
      await call("auth/register", customer);
      const body = order(2);
      assert.ok((await call("checkout", body)).redirect);
      assert.equal(invoice.line_items[0].price_data.unit_amount, 3699900);
      assert.equal((await call("shop")).orders[0].payment, "pending");
      const paid = event.endsWith("completed");
      const payload = {
        type: event,
        data: {
          object: {
            id: "cs_test_order",
            metadata: invoice.metadata,
            currency: "inr",
            amount_total: 3699900,
            payment_status: paid ? "paid" : "unpaid",
          },
        },
      };
      const signed = (p) => ({
        "stripe-signature": stripe.webhooks.generateTestHeaderString({
          payload: JSON.stringify(p),
          secret,
        }),
      });
      await call("stripe/webhook", payload, 400, {
        "stripe-signature": "invalid",
      });
      const forged = structuredClone(payload);
      forged.data.object.amount_total = 1;
      await call("stripe/webhook", forged, 400, signed(forged));
      for (let i = 0; i < 2; i++)
        await call("stripe/webhook", payload, 200, signed(payload));
      const shop = await call("shop");
      assert.equal(shop.orders[0].payment, paid ? "paid" : "cancelled");
      assert.equal(shop.products[1].stock, paid ? 7 : 8);
    },
  );
}
test("recommendations adapt to interests and skip stockouts", () => {
  assert.equal(rank(catalog, { views: [5] })[0].id, 13);
  assert.equal(rank(catalog, { cart: { 3: 1 } })[0].id, 15);
  assert.equal(rank(catalog, { saved: [2] })[0].id, 8);
  assert.equal(rank(catalog, { purchased: [4] })[0].id, 10);
  assert.equal(
    rank(catalog.map((p) => (p.id === 1 ? { ...p, stock: 0 } : p))).some(
      (r) => r.id === 1,
    ),
    false,
  );
});
