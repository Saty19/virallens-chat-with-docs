import bcrypt from "bcryptjs";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";
import type { DB } from "./db.js";
import { HttpError } from "./lib/errors.js";
import { newId, randomToken, sha256 } from "./lib/ids.js";

export const SESSION_COOKIE = "cwyd_session";
const SESSION_DAYS = 14;

export interface AuthedRequest extends Request {
  userId: string;
}

export async function createUser(db: DB, email: string, password: string) {
  const exists = db.prepare(`SELECT 1 FROM users WHERE email = ?`).get(email);
  if (exists) throw new HttpError(409, "An account with this email already exists");
  const id = newId();
  const hash = await bcrypt.hash(password, 12);
  db.prepare(`INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)`).run(id, email, hash);
  return { id, email };
}

export async function verifyUser(db: DB, email: string, password: string) {
  const row = db.prepare(`SELECT id, email, password_hash FROM users WHERE email = ?`).get(email) as
    | { id: string; email: string; password_hash: string }
    | undefined;
  // Compare against a dummy hash when the user is missing so timing does not reveal which emails exist.
  const ok = await bcrypt.compare(password, row?.password_hash ?? "$2b$12$C6UzMDM.H6dfI/f/IKcEeO5lW0bXc1i5JMa8cNFNwRMCGlJbQZNQu");
  if (!row || !ok) throw new HttpError(401, "Invalid email or password");
  return { id: row.id, email: row.email };
}

export function startSession(db: DB, res: Response, userId: string) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  db.prepare(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`).run(
    sha256(token),
    userId,
    expires.toISOString(),
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    expires,
    path: "/",
  });
}

export function endSession(db: DB, req: Request, res: Response) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(sha256(token));
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export function requireAuth(db: DB) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) return next(new HttpError(401, "Not signed in"));
    const row = db
      .prepare(`SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`)
      .get(sha256(token)) as { user_id: string; expires_at: string } | undefined;
    if (!row || new Date(row.expires_at) < new Date()) return next(new HttpError(401, "Session expired"));
    (req as AuthedRequest).userId = row.user_id;
    next();
  };
}
