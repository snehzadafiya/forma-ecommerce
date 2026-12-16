import {
  randomBytes,
  createHash,
  timingSafeEqual,
  scrypt as callback,
} from "node:crypto";
import { promisify } from "node:util";
import { check } from "../shared/shop.js";
const scrypt = promisify(callback);
const hash = (text) => createHash("sha256").update(text).digest("hex");
const week = 7 * 24 * 60 * 60 * 1000;
const cookie = "forma_session";
const token = (req) =>
  hash(
    req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + "="))
      ?.slice(cookie.length + 1) || "",
  );
export const emailKey = (email) => hash(email.trim().toLowerCase());
export async function createUser(db, body, admin = false) {
  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const name = String(body.name || "").trim();
  const password = body.password;
  check(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      email.length <= 254 &&
      name.length >= 2 &&
      name.length <= 60,
    "Enter your name and a valid email address.",
  );
  check(
    typeof password === "string" &&
      password.length >= 8 &&
      password.length <= 128,
    "Use a password with 8 to 128 characters.",
  );
  const id = emailKey(email);
  const salt = randomBytes(16).toString("hex");
  const digest = (await scrypt(password, salt, 64)).toString("hex");
  const user = { id, name, email, salt, digest, admin };
  return db.transaction(async (tx) => {
    check(
      !(await tx.get("users", id)),
      "This email already has an account. Please sign in.",
      409,
    );
    await tx.put("users", id, user);
    return user;
  });
}
export async function authenticate(db, body) {
  const user = await db.get("users", emailKey(String(body.email || "")));
  const key = await scrypt(
    String(body.password || "").slice(0, 129),
    user?.salt || "dummy-salt",
    64,
  );
  check(
    user && timingSafeEqual(Buffer.from(user.digest, "hex"), key),
    "Email or password is incorrect.",
    401,
  );
  return user;
}
export async function currentUser(req, db) {
  const session = await db.get("sessions", token(req));
  if (!session || new Date(session.expiresAt).getTime() <= Date.now())
    return null;
  return (await db.get("users", session.id)) || null;
}
export async function setSession(db, req, res, user, secure) {
  const options = { httpOnly: true, sameSite: "lax", secure, path: "/" };
  const secret = randomBytes(32).toString("hex");
  await db.transaction(async (tx) => {
    await tx.remove("sessions", token(req));
    if (user)
      await tx.put("sessions", hash(secret), {
        id: user.id,
        expiresAt: new Date(Date.now() + week),
      });
  });
  if (user) res.cookie(cookie, secret, { ...options, maxAge: week });
  else res.clearCookie(cookie, options);
}
