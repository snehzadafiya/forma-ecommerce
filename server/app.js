import express from "express";
import { rateLimit } from "express-rate-limit";
import Stripe from "stripe";
import { randomBytes } from "node:crypto";
import { dispatch, settle, check, ShopError } from "../shared/shop.js";
import {
  createUser,
  authenticate,
  currentUser,
  setSession,
  emailKey,
} from "./auth.js";

export async function makeApp(db, config = {}) {
  const {
    origin = "http://localhost:4173",
    demoAdmin = false,
    adminEmail,
    adminPassword,
    stripeKey,
    webhookSecret,
    stripeClient,
  } = config;
  const secure = origin.startsWith("https:");
  const stripe =
    stripeClient ||
    (stripeKey && new Stripe(stripeKey, { maxNetworkRetries: 2 }));
  if (!!stripe !== !!webhookSecret)
    throw new Error("Set both Stripe credentials or leave both empty.");
  if (stripeKey && !stripeKey.startsWith("sk_test_"))
    throw new Error("Stripe checkout requires a sandbox secret key.");
  if (
    adminEmail &&
    adminPassword &&
    !(await db.get("users", emailKey(adminEmail)))
  ) {
    await createUser(
      db,
      { name: "Store manager", email: adminEmail, password: adminPassword },
      true,
    );
  }
  const mode = { demoAdmin, stripe: !!stripe };
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "same-origin");
    res.set(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
    );
    if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
    next();
  });
  // Raw bytes must be verified before Express parses the JSON.
  app.post(
    "/api/stripe/webhook",
    express.raw({ type: "application/json" }),
    async (req, res) => {
      check(stripe, "Stripe is disabled.", 404);
      let event;
      try {
        event = stripe.webhooks.constructEvent(
          req.body,
          req.headers["stripe-signature"],
          webhookSecret,
        );
      } catch {
        throw new ShopError("Invalid webhook signature.");
      }
      const session = event.data.object;
      const id = session.metadata?.orderId;
      if (
        id &&
        [
          "checkout.session.completed",
          "checkout.session.async_payment_succeeded",
          "checkout.session.async_payment_failed",
          "checkout.session.expired",
        ].includes(event.type)
      ) {
        const paid = session.payment_status === "paid";
        if (
          paid ||
          [
            "checkout.session.expired",
            "checkout.session.async_payment_failed",
          ].includes(event.type)
        ) {
          await db.transaction((tx) => settle(tx, id, paid, session));
        }
      }
      res.json({ received: true });
    },
  );
  app.use("/api", express.json({ limit: "24kb" }), (req, res, next) => {
    if (req.method === "POST") {
      check(
        !req.get("Origin") || req.get("Origin") === origin,
        "Invalid request origin.",
        403,
      );
      check(
        req.is("application/json") && req.body && !Array.isArray(req.body),
        "Expected a JSON request.",
      );
    }
    next();
  });
  app.use(
    "/api/auth",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 35,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many attempts. Try again in 15 minutes." },
    }),
  );
  app.post("/api/auth/:action", async (req, res) => {
    const { action } = req.params;
    let user;
    if (action === "register") user = await createUser(db, req.body);
    else if (action === "login") user = await authenticate(db, req.body);
    else if (action === "demo" && demoAdmin) {
      const email = "manager@forma.invalid";
      user =
        (await db.get("users", emailKey(email))) ||
        (await createUser(
          db,
          {
            name: "Demo manager",
            email,
            password: randomBytes(32).toString("hex"),
          },
          true,
        ));
      check(user.admin, "Manager access is unavailable.", 403);
    } else check(action === "logout", "Unknown action.", 404);
    await setSession(db, req, res, user, secure);
    res.json({ ok: true });
  });
  app.get("/api/shop", async (req, res) => {
    const user = await currentUser(req, db);
    res.json(
      await db.transaction((tx) => dispatch(tx, user, "shop", {}, mode)),
    );
  });
  app.post(
    "/api/checkout",
    rateLimit({
      windowMs: 60000,
      limit: 15,
      message: { error: "Please wait before checking out again." },
    }),
  );
  app.post("/api/*path", async (req, res) => {
    const path = req.params.path.join("/");
    const user = await currentUser(req, db);
    const result = await db.transaction((tx) =>
      dispatch(tx, user, path, req.body, mode),
    );
    if (
      path !== "checkout" ||
      !stripe ||
      result.payment !== "pending" ||
      result.redirect
    )
      return res.json(result);
    const order = result;
    let session;
    try {
      session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          payment_method_types: ["card"],
          customer_email: user.email,
          shipping_address_collection: { allowed_countries: ["IN"] },
          metadata: { orderId: order.id },
          client_reference_id: order.id,
          line_items: order.items.map((item) => ({
            quantity: item.qty,
            price_data: {
              currency: "inr",
              unit_amount: item.price * 100,
              product_data: { name: item.name },
            },
          })),
          success_url: origin + "/?order=" + order.id,
          cancel_url: origin + "/?cancel=" + order.id,
        },
        { idempotencyKey: "forma-" + order.id },
      );
    } catch (error) {
      // A timeout can occur after Stripe creates a session. Keep the reservation
      // for a retry with the same key instead of selling the item twice.
      if (
        [
          "StripeInvalidRequestError",
          "StripeAuthenticationError",
          "StripePermissionError",
        ].includes(error.type)
      ) {
        await db.transaction((tx) => settle(tx, order.id, false));
        throw new ShopError(
          "Stripe rejected this checkout. Your items have been released.",
          502,
        );
      }
      throw new ShopError(
        "Could not confirm checkout. Retry to reuse the same reservation.",
        503,
      );
    }
    await db.transaction(async (tx) => {
      const current = await tx.get("orders", order.id);
      if (current.payment === "pending")
        await tx.put("orders", order.id, {
          ...current,
          sessionId: session.id,
          redirect: session.url,
        });
    });
    res.json({ redirect: session.url });
  });
  app.use(express.static("dist/client", { index: "index.html" }));
  app.use((err, req, res, next) => {
    if (err instanceof ShopError)
      return res.status(err.status).json({ error: err.message });
    if (err.status === 400 || err.status === 413)
      return res.status(err.status).json({ error: "Invalid request body." });
    if (err.code === 11000)
      return res
        .status(409)
        .json({
          error: "This record has changed. Please refresh and try again.",
        });
    console.error(err.name, err.code || "Unexpected server error");
    res.status(500).json({ error: "Something went wrong. Try again shortly." });
  });
  return app;
}
