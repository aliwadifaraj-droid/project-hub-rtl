// Auth primitives: bcrypt password hashing + JWT session in httpOnly cookies.
// Server-only. Do not import from client code.

import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { isBlocked } from "./blocked.repo";
import { getClientProfileByEmail } from "./client.repo";

type ClientStatusCache = {
  sub: string;
  status: string;
  checkedAt: number;
};

const COOKIE_NAME = "session";
const SESSION_DAYS = 30;
const CLIENT_STATUS_TTL_MS = 30 * 1000;

const clientStatusCache = new Map<string, ClientStatusCache>();

function secret(): Uint8Array {
  const s = process.env.AUTH_JWT_SECRET || process.env.SESSION_SECRET || process.env.TURSO_AUTH_TOKEN;
  if (!s) throw new Error("AUTH_JWT_SECRET or SESSION_SECRET is not set");
  return new TextEncoder().encode(s);
}

export async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash);
}

export type SessionClaims = {
  sub: string;
  email: string;
  roles: string[];
};

export async function signSessionToken(claims: SessionClaims): Promise<string> {
  if (claims.roles?.includes("client") && await isClientBlocked(claims.email)) {
    throw new Error("حسابك موقوف حالياً. لا يمكنك الدخول إلى لوحة العملاء");
  }
  return new SignJWT(claims as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

export async function verifySessionToken(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub || !payload.email) return null;
    return {
      sub: String(payload.sub),
      email: String(payload.email),
      roles: Array.isArray(payload.roles) ? (payload.roles as string[]) : [],
    };
  } catch {
    return null;
  }
}

export function readSessionCookie(): string | null {
  const req = getRequest();
  const header = req?.headers?.get?.("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === COOKIE_NAME) return decodeURIComponent(rest.join("="));
  }
  return null;
}

async function isClientBlocked(email: string): Promise<boolean> {
  try {
    const [legacyBlocked, profile] = await Promise.all([
      isBlocked(null, email),
      getClientProfileByEmail(email),
    ]);
    return legacyBlocked || profile?.status === "blocked";
  } catch {
    return false;
  }
}

async function isTeacherBanned(sub: string, email: string): Promise<boolean> {
  const now = Date.now();
  const cached = clientStatusCache.get(`teacher:${sub}`);
  if (cached && now - cached.checkedAt < CLIENT_STATUS_TTL_MS) {
    return cached.status === "banned";
  }
  try {
    const { db, rowsToObjects } = await import("./db");
    const cols = await db.execute("PRAGMA table_info(teachers_market)");
    const names = new Set(rowsToObjects<{ name: string }>(cols).map((c) => String(c.name)));
    const emailColumn = ["email", "email_address"].find((n) => names.has(n));
    if (!emailColumn) return false;
    const result = await db.execute(
      `SELECT status FROM teachers_market WHERE lower(${emailColumn}) = lower(?) LIMIT 1`,
      [email],
    );
    const row = rowsToObjects<{ status: string }>(result)[0];
    const status = row?.status ?? "active";
    clientStatusCache.set(`teacher:${sub}`, { sub, status, checkedAt: now });
    return status === "banned";
  } catch {
    return false;
  }
}

async function validateAdminAccount(claims: SessionClaims): Promise<SessionClaims | null> {
  const isAdminPanelAccount = claims.roles.some((role) => role === "admin" || role === "employee" || role === "user");
  if (!isAdminPanelAccount) return claims;

  const { findUserById, getRolesForUser } = await import("./users.repo");
  const user = await findUserById(claims.sub);
  if (!user) return null;

  const roles = await getRolesForUser(user.id);
  if (!roles.includes("admin") && !roles.includes("employee")) return null;
  return { ...claims, roles };
}

export async function getSessionClaims(): Promise<SessionClaims | null> {
  const token = readSessionCookie();
  if (!token) return null;
  const claims = await verifySessionToken(token);
  if (!claims) return null;
  const validatedClaims = await validateAdminAccount(claims);
  if (!validatedClaims) return null;
  if (validatedClaims.roles?.includes("client")) {
    const blocked = await isClientBlocked(validatedClaims.email);
    if (blocked) return null;
  }
  if (validatedClaims.roles?.includes("teacher")) {
    const banned = await isTeacherBanned(validatedClaims.sub, validatedClaims.email);
    if (banned) return null;
  }
  return validatedClaims;
}

export function setSessionCookie(token: string) {
  const req = getRequest();
  const isHttps = req?.url?.startsWith("https://") ?? false;
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (isHttps) parts.push("Secure");
  setResponseHeader("set-cookie", parts.join("; "));
}

export function clearSessionCookie() {
  const req = getRequest();
  const isHttps = req?.url?.startsWith("https://") ?? false;
  const parts = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isHttps) parts.push("Secure");
  setResponseHeader("set-cookie", parts.join("; "));
}
