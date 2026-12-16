import { openDatabase } from "./database.js";
import { makeApp } from "./app.js";

const env = process.env;
const port = Number(env.PORT || 4173);
const origin = new URL(env.APP_URL || "http://localhost:" + port).origin;
const host = env.HOST || "127.0.0.1";
const production = env.NODE_ENV === "production";
if (production && (!env.MONGODB_URI || !origin.startsWith("https:")))
  throw new Error("Production needs MONGODB_URI and an HTTPS APP_URL.");
const demoAdmin =
  !production &&
  !env.MONGODB_URI &&
  !env.STRIPE_SECRET_KEY &&
  ["localhost", "127.0.0.1"].includes(host);
const db = await openDatabase(env.MONGODB_URI, env.SQLITE_FILE);
const app = await makeApp(db, {
  origin,
  demoAdmin,
  adminEmail: env.ADMIN_EMAIL,
  adminPassword: env.ADMIN_PASSWORD,
  stripeKey: env.STRIPE_SECRET_KEY,
  webhookSecret: env.STRIPE_WEBHOOK_SECRET,
});
const server = app.listen(port, host, () =>
  console.log(
    "Forma is ready at " +
      origin +
      " (" +
      (env.MONGODB_URI ? "MongoDB" : "SQLite") +
      ", " +
      (env.STRIPE_SECRET_KEY ? "Stripe test" : "demo checkout") +
      ")",
  ),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      await db.close();
      process.exit(0);
    }),
  );
