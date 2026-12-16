// The local launcher owns its database and always uses simulated payments.
import { mkdir, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const host = "127.0.0.1";
const port = 4173;
const origin = "http://localhost:4173";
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
  let mongo, db, interval, stopping;
  async function stop() {
    if (stopping) return stopping;
    stopping = (async () => {
      clearInterval(interval);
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
    await import("./build.mjs");
    const { MongoMemoryReplSet } = await import("mongodb-memory-server-core");
    const { openDatabase } = await import("../server/database.js");
    const { makeApp } = await import("../server/app.js");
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
    const app = await makeApp(db, { origin, demoAdmin: true });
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
      "MongoDB is ready. Demo payments only. Use Stop Forma.cmd or Ctrl+C to stop.",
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
      ? "Another program is using port 4173. Close it and try again."
      : error.message,
  );
  process.exitCode = 1;
}
