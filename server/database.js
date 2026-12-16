import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { MongoClient } from "mongodb";

// Both repositories use the same small interface. All mutating business
// operations run inside a single transaction, including inventory reservations.
export async function openDatabase(
  uri,
  file = ".data/forma.sqlite",
  options = {},
) {
  if (uri) {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 7000,
      ...options,
    });
    try {
      await client.connect();
    } catch (error) {
      await client.close();
      throw error;
    }
    const base = client.db();
    await base.collection("orders").createIndex({ owner: 1, time: -1 });
    await base
      .collection("sessions")
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    const created = new Set(
      (await base.listCollections({}, { nameOnly: true }).toArray()).map(
        (row) => row.name,
      ),
    );
    for (const name of ["users", "profiles", "products"]) {
      if (!created.has(name))
        await base.createCollection(name).catch((e) => {
          if (e.code !== 48) throw e;
        });
    }
    const repository = (session) => ({
      async get(type, key) {
        const row = await base
          .collection(type)
          .findOne({ _id: String(key) }, { session, projection: { _id: 0 } });
        return row || undefined;
      },
      async list(type, owner) {
        return base
          .collection(type)
          .find(owner ? { owner } : {}, { session, projection: { _id: 0 } })
          .toArray();
      },
      async put(type, key, value) {
        await base
          .collection(type)
          .replaceOne({ _id: String(key) }, value, { session, upsert: true });
      },
      async remove(type, key) {
        await base
          .collection(type)
          .deleteOne({ _id: String(key) }, { session });
      },
    });
    return {
      ...repository(),
      close: () => client.close(),
      transaction: (fn) =>
        client.withSession((session) =>
          session.withTransaction(() => fn(repository(session)), {
            readConcern: { level: "snapshot" },
            writeConcern: { w: "majority" },
          }),
        ),
    };
  }
  const { DatabaseSync } = await import("node:sqlite");
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records (type TEXT, key TEXT, data TEXT NOT NULL, PRIMARY KEY(type,key));",
  );
  const api = {
    get(type, key) {
      const row = db
        .prepare("SELECT data FROM records WHERE type=? AND key=?")
        .get(type, String(key));
      return row && JSON.parse(row.data);
    },
    list(type, owner) {
      return db
        .prepare("SELECT data FROM records WHERE type=?")
        .all(type)
        .map((r) => JSON.parse(r.data))
        .filter((row) => !owner || row.owner === owner);
    },
    put(type, key, value) {
      db.prepare("INSERT OR REPLACE INTO records VALUES(?,?,?)").run(
        type,
        String(key),
        JSON.stringify(value),
      );
    },
    remove(type, key) {
      db.prepare("DELETE FROM records WHERE type=? AND key=?").run(
        type,
        String(key),
      );
    },
    close() {
      db.close();
    },
  };
  let queue = Promise.resolve();
  api.transaction = (fn) => {
    const op = queue.then(async () => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = await fn(api);
        db.exec("COMMIT");
        return result;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    });
    queue = op.catch(() => {});
    return op;
  };
  return api;
}
