import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, delimiter } from "node:path";
import Stripe from "stripe";
import { settle } from "../shared/shop.js";

function cli() {
  if (process.platform !== "win32") return "stripe";
  for (const dir of process.env.PATH.split(delimiter)) {
    if (!dir) continue;
    const scope = join(dir, "node_modules", "@stripe");
    const platform = "cli-win32-" + process.arch;
    for (const file of [
      join(dir, "stripe.exe"),
      join(
        scope,
        "cli",
        "node_modules",
        "@stripe",
        platform,
        "bin",
        "stripe.exe",
      ),
      join(scope, platform, "bin", "stripe.exe"),
      join(scope, "cli", "vendor", "bin", "stripe.exe"),
    ])
      if (existsSync(file)) return file;
  }
  throw new Error("Install the Stripe CLI with npm install -g @stripe/cli.");
}

export function startListener(origin, key, onExit) {
  if (!key.startsWith("sk_test_")) throw new Error("Use a Stripe sandbox key.");
  const env = { ...process.env, STRIPE_API_KEY: key };
  for (const name of [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "ADMIN_PASSWORD",
    "MONGODB_URI",
  ])
    delete env[name];
  const child = spawn(
    cli(),
    [
      "listen",
      "--all-snapshot",
      "--forward-to",
      origin + "/api/stripe/webhook",
    ],
    {
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let stopped = false;
  const secret = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            "Stripe listener timed out. Check connectivity and stripe login.",
          ),
        ),
      25000,
    );
    let ready = false;
    for (const stream of [child.stdout, child.stderr]) {
      let output = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => {
        output = (output + chunk).slice(-4096);
        const match = output.match(/whsec_[a-zA-Z0-9]+(?=\s|\x1b)/);
        if (!ready && match) {
          ready = true;
          clearTimeout(timer);
          resolve(match[0]);
        }
        const status = chunk.match(/\[(\d{3})\]\s+POST/);
        if (status) console.log("Stripe webhook HTTP " + status[1]);
      });
    }
    child.on("error", () => {
      clearTimeout(timer);
      reject(new Error("Unable to start Stripe CLI."));
    });
    child.on("close", () => {
      clearTimeout(timer);
      if (!ready)
        reject(
          new Error(
            "Stripe listener failed. Check the test key and stripe login.",
          ),
        );
      else if (!stopped) onExit();
    });
  });
  return {
    secret,
    stop() {
      stopped = true;
      child.kill();
    },
  };
}

export async function reconcile(db, stripe) {
  for (const order of await db.list("orders")) {
    if (order.payment !== "pending" || !order.sessionId?.startsWith("cs_test_"))
      continue;
    try {
      const session = await stripe.checkout.sessions.retrieve(order.sessionId);
      if (
        session.livemode !== false ||
        session.id !== order.sessionId ||
        session.status !== "complete" ||
        session.payment_status !== "paid"
      )
        continue;
      await db.transaction((tx) => settle(tx, order.id, true, session));
    } catch {
      console.warn(
        "Could not verify a pending Stripe order. Leaving it unchanged.",
      );
    }
  }
}

export function sandbox(key) {
  return new Stripe(key, { timeout: 10000, maxNetworkRetries: 1 });
}
