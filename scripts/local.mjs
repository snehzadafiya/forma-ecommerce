import { existsSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const host = "127.0.0.1";
if (existsSync(".env")) process.loadEnvFile(".env");
const env = process.env,
  port = Number(env.PORT || 4174);
const origin = env.APP_URL || "http://127.0.0.1:" + port;
if (!["http://localhost:" + port, "http://127.0.0.1:" + port].includes(origin))
  throw new Error("Use a loopback APP_URL matching PORT.");
const stopFile = resolve(".data/stop-local");
const changed = () =>
  stat(stopFile).then(
    (s) => s.mtimeMs,
    () => 0,
  );

async function running() {
  try {
    const response = await fetch(origin + "/api/local/ready", {
      redirect: "error",
      signal: AbortSignal.timeout(1200),
    });
    return response.ok && (await response.text()) === "forma-local";
  } catch {
    return false;
  }
}

function openPage() {
  console.log("Forma is running at " + origin);
  if (process.argv.includes("--open") && process.platform === "win32") {
    spawn("rundll32.exe", ["url.dll,FileProtocolHandler", origin], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
  }
}

async function stopLocal() {
  if (!(await running())) return console.log("Forma is already stopped.");
  await writeFile(stopFile, String(Date.now()));
  for (let i = 0; i < 60; i++) {
    await wait(250);
    if (!(await running())) return console.log("Forma stopped.");
  }
  throw new Error("Forma is still stopping. Check the server window.");
}

async function startLocal() {
  if (await running()) return openPage();
  const listener = createServer();
  // Reserve the HTTP port before starting another database process.
  listener.listen(port, host);
  await once(listener, "listening");
  let mongo, db, interval, stopping, stripeListener;
  async function stop() {
    if (stopping) return stopping;
    stopping = (async () => {
      clearInterval(interval);
      stripeListener?.stop();
      await new Promise((done) => listener.close(done));
      try {
        await db?.close();
      } finally {
        await mongo?.stop({ doCleanup: false, force: false });
      }
    })();
    return stopping;
  }
  try {
    // Let Windows release esbuild.exe before starting the long-running server.
    const builder = spawn(process.execPath, ["scripts/build.mjs"], {
      stdio: "inherit",
      windowsHide: true,
    });
    const [buildCode] = await once(builder, "close");
    if (buildCode !== 0) throw new Error("The storefront build failed.");
    let config = { origin, demoAdmin: true };
    if (env.MONGODB_URI || env.STRIPE_SECRET_KEY || env.SQLITE_FILE) {
      const { configuredDatabase } = await import("./atlas.mjs");
      db = await configuredDatabase(env);
      config = {
        origin,
        adminEmail: env.ADMIN_EMAIL,
        adminPassword: env.ADMIN_PASSWORD,
      };
      if (env.STRIPE_SECRET_KEY) {
        const { startListener, sandbox, reconcile } =
          await import("./payments.mjs");
        stripeListener = startListener(origin, env.STRIPE_SECRET_KEY, () => {
          console.error(
            "Stripe listener closed. Restart Forma to resume checkout.",
          );
          process.exitCode = 1;
          stop();
        });
        config.webhookSecret = await stripeListener.secret;
        config.stripeClient = sandbox(env.STRIPE_SECRET_KEY);
        console.log("Stripe sandbox listener ready.");
        await reconcile(db, config.stripeClient);
      }
    } else {
      const { MongoMemoryReplSet } = await import("mongodb-memory-server-core");
      const { openDatabase } = await import("../server/database.js");

      const dbPath = resolve(".data/mongo-local");
      await mkdir(dbPath, { recursive: true });
      console.log(
        "Starting local MongoDB. A new installation downloads the database binary once.",
      );
      mongo = await MongoMemoryReplSet.create({
        binary: { version: "8.0.12", downloadDir: resolve(".data/mongo-bin") },
        instanceOpts: [{ dbPath, port: 27173 }],
        replSet: {
          count: 1,
          name: "formaLocal",
          ip: host,
          storageEngine: "wiredTiger",
          args: ["--wiredTigerCacheSizeGB", "0.25", "--oplogSize", "64"],
        },
      });
      db = await openDatabase(mongo.getUri("forma"));
    }
    const { makeApp } = await import("../server/app.js");
    const app = await makeApp(db, config);
    app.get("/api/local/ready", (req, res) =>
      res.type("text").send("forma-local"),
    );
    listener.on("request", app);
    const initial = await changed();
    interval = setInterval(async () => {
      if ((await changed()) !== initial) await stop();
    }, 500);
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
      process.once(signal, stop);
    console.log(
      (config.stripeClient ? "Stripe test checkout." : "Demo payments only.") +
        " Use Stop Forma.cmd or Ctrl+C to stop.",
    );
    openPage();
  } catch (error) {
    await stop();
    throw error;
  }
}

try {
  if (process.argv.includes("--stop")) await stopLocal();
  else await startLocal();
} catch (error) {
  console.error(
    error.code === "EADDRINUSE"
      ? "Another program is using port " + port + ". Close it and try again."
      : error.message,
  );
  process.exitCode = 1;
}
