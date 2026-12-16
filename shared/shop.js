import catalog from "./catalog.json" with { type: "json" };

export class ShopError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function check(ok, message, status) {
  if (!ok) throw new ShopError(message, status);
}
export const emptyProfile = () => ({ cart: {}, views: [], saved: [] });
const known = (id) => Number.isInteger(id) && catalog.some((p) => p.id === id);
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
export function cleanProfile(data) {
  const { cart, views, saved } = data || {};
  check(
    cart &&
      typeof cart === "object" &&
      !Array.isArray(cart) &&
      Array.isArray(views) &&
      Array.isArray(saved),
    "Invalid shopping preferences.",
  );
  check(
    [...views, ...saved].every(known) &&
      Object.entries(cart).every(
        ([key, q]) =>
          String(Number(key)) === key && known(Number(key)) && int(q, 1, 10),
      ),
    "Check the items and quantities in your bag.",
  );
  return { cart, views: views.slice(-24), saved: [...new Set(saved)] };
}
export async function products(db) {
  const changes = new Map((await db.list("products")).map((p) => [p.id, p]));
  return catalog.map((p) => ({ ...p, ...changes.get(p.id) }));
}
export async function snapshot(db, user, mode) {
  const profile = user
    ? (await db.get("profiles", user.id)) || emptyProfile()
    : null;
  const orders = user ? await db.list("orders", user.id) : [];
  orders.sort((a, b) => b.time - a.time);
  return {
    products: await products(db),
    profile,
    orders,
    user: user && { name: user.name, email: user.email, admin: user.admin },
    ...mode,
  };
}
export async function placeOrder(db, user, body, stripe) {
  const { cart } = cleanProfile({ cart: body.cart, saved: [], views: [] });
  check(
    typeof body.requestId === "string" &&
      /^[0-9a-f-]{36}$/.test(body.requestId),
    "Invalid checkout reference.",
  );
  const id = body.requestId;
  const prev = await db.get("orders", id);
  if (prev) {
    check(prev.owner === user.id, "Invalid order reference.", 409);
    return prev;
  }
  const entries = Object.entries(cart);
  check(entries.length, "Your bag is empty.");
  const byId = new Map((await products(db)).map((p) => [p.id, p]));
  const items = entries.map(([key, qty]) => {
    const p = byId.get(+key);
    check(
      qty <= p.stock,
      "Only " + p.stock + " left for " + p.name + ". Update your bag.",
      409,
    );
    check(
      body.prices?.[key] === p.price,
      "Prices changed. Review your bag before checking out.",
      409,
    );
    return { id: p.id, name: p.name, price: p.price, qty };
  });
  const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  check(total <= 999999, "Please split this purchase into smaller orders.");
  for (const { id, qty } of items) {
    const { price, stock } = byId.get(id);
    await db.put("products", id, { id, price, stock: stock - qty });
  }
  const order = {
    id,
    owner: user.id,
    customer: user.name,
    items,
    total,
    time: Date.now(),
    payment: stripe ? "pending" : "demo",
    status: stripe ? "Awaiting payment" : "Placed",
  };
  await db.put("orders", id, order);
  if (!stripe) await clearOrderedCart(db, order);
  return order;
}
async function clearOrderedCart(db, order) {
  const profile = await db.get("profiles", order.owner);
  if (!profile) return;
  for (const { id, qty } of order.items) {
    if (profile.cart[id] === qty) delete profile.cart[id];
  }
  await db.put("profiles", order.owner, profile);
}
export async function settle(db, id, paid, session) {
  const order = await db.get("orders", id);
  if (!order || order.payment !== "pending") return;
  if (session) {
    check(
      session.metadata?.orderId === id &&
        session.currency === "inr" &&
        session.amount_total === order.total * 100 &&
        (!order.sessionId || order.sessionId === session.id),
      "Payment details do not match the order.",
    );
  }
  if (paid) {
    check(session?.payment_status === "paid", "Payment is incomplete.");
    order.status = "Placed";
    order.payment = "paid";
    order.sessionId = session.id;
    await clearOrderedCart(db, order);
  } else {
    for (const item of order.items) {
      const product = await db.get("products", item.id);
      product.stock += item.qty;
      await db.put("products", item.id, product);
    }
    order.status = "Cancelled";
    order.payment = "cancelled";
  }
  delete order.redirect;
  await db.put("orders", id, order);
}
export async function dispatch(db, user, path, body, mode) {
  if (path === "shop") return snapshot(db, user, mode);
  check(user, "Sign in to continue.", 401);
  if (path === "profile") {
    const data = cleanProfile(body);
    await db.put("profiles", user.id, data);
    return { ok: true };
  }
  if (path === "checkout") return placeOrder(db, user, body, mode.stripe);
  check(user.admin, "Administrator access required.", 403);
  if (path === "admin/orders")
    return (await db.list("orders")).sort((a, b) => b.time - a.time);
  if (path === "admin/product") {
    const { id, stock, price } = body;
    check(
      known(id) && int(stock, 0, 9999) && int(price, 50, 999999),
      "Enter a valid price and stock count.",
    );
    const current = (await products(db)).find((p) => p.id === id);
    check(
      current.price === body.oldPrice && current.stock === body.oldStock,
      "Inventory changed. Refresh before editing.",
      409,
    );
    await db.put("products", id, { id, stock, price });
    return { ok: true };
  }
  if (path === "admin/status") {
    check(typeof body.id === "string", "Invalid order.");
    const order = await db.get("orders", body.id);
    const next = { Placed: "Packed", Packed: "Shipped", Shipped: "Delivered" };
    check(
      order && next[order.status] && next[order.status] === body.status,
      "That order cannot be updated.",
      409,
    );
    order.status = body.status;
    await db.put("orders", order.id, order);
    return { ok: true };
  }
  throw new ShopError("Page not found.", 404);
}
