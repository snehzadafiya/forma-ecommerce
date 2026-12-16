import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { openDatabase } from "../server/database.js";

// Windows can resolve Atlas through its DNS client even when Node's direct
// SRV queries are refused. Keep the credentials in Node and require TLS.
export async function atlasUri(uri) {
  const url = new URL(uri);
  if (url.protocol !== "mongodb+srv:" || !url.hostname.endsWith(".mongodb.net"))
    return uri;
  if (!url.pathname || url.pathname === "/") url.pathname = "/forma";
  if (process.platform !== "win32") return url.href;
  const { stdout } = await promisify(execFile)(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; $h=$env:FORMA_CLUSTER; " +
        "$srv=Resolve-DnsName ('_mongodb._tcp.'+$h) -Type SRV | Where-Object Type -eq SRV; " +
        "$txt=Resolve-DnsName $h -Type TXT | Where-Object Type -eq TXT; " +
        "@{hosts=@($srv | ForEach-Object { $_.NameTarget + ':' + $_.Port }); options=($txt.Strings -join '')} | ConvertTo-Json -Compress",
    ],
    {
      windowsHide: true,
      timeout: 10000,
      env: {
        SystemRoot: process.env.SystemRoot,
        PATH: process.env.PATH,
        PSModulePath: process.env.PSModulePath,
        FORMA_CLUSTER: url.hostname,
      },
    },
  );
  const { hosts, options } = JSON.parse(stdout);
  const suffix = url.hostname.slice(url.hostname.indexOf("."));
  if (
    !hosts.length ||
    hosts.some(
      (h) => !/^[a-z0-9.-]+:\d+$/i.test(h) || !h.split(":")[0].endsWith(suffix),
    )
  )
    throw new Error("Invalid Atlas DNS response");
  const params = new URLSearchParams(url.search);
  for (const [key, value] of new URLSearchParams(options))
    if (
      ["authSource", "replicaSet", "loadBalanced"].includes(key) &&
      !params.has(key)
    )
      params.set(key, value);
  params.set("tls", "true");
  const auth = url.username ? url.username + ":" + url.password + "@" : "";
  return "mongodb://" + auth + hosts.join(",") + url.pathname + "?" + params;
}

export async function configuredDatabase(env) {
  if (env.MONGODB_URI) {
    try {
      // Use the same address family as the public IPv4 entry in Atlas.
      const atlas =
        env.MONGODB_URI.startsWith("mongodb+srv:") &&
        new URL(env.MONGODB_URI).hostname.endsWith(".mongodb.net");
      const db = await openDatabase(
        await atlasUri(env.MONGODB_URI),
        undefined,
        atlas ? { family: 4 } : {},
      );
      console.log("Connected to MongoDB.");
      return db;
    } catch (err) {
      const reason =
        Array.from(err.reason?.servers?.values?.() || []).find((s) => s.error)
          ?.error?.cause?.code ||
        err.code ||
        err.name;
      console.error(
        "MongoDB unavailable (" +
          reason +
          "). Check Atlas network access and database credentials.",
      );
      if (env.FORMA_SQLITE_FALLBACK !== "1")
        throw new Error("MongoDB connection failed.");
    }
  }
  console.log("Using local SQLite. Its records are separate from Atlas.");
  return openDatabase("", env.SQLITE_FILE);
}
