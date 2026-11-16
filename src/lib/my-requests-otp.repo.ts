import { createHash, randomInt } from "node:crypto";
import { db, rowsToObjects } from "./db";

const OTP_TTL_SECONDS = 10 * 60;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;

let tableReady: Promise<void> | null = null;

async function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = db.execute(`
      CREATE TABLE IF NOT EXISTS my_requests_otps (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        used_at INTEGER,
        created_at INTEGER NOT NULL
      )
    `).then(async () => {
      await db.execute("CREATE INDEX IF NOT EXISTS idx_my_requests_otps_email ON my_requests_otps(email, created_at)");
    });
  }
  await tableReady;
}

function hashCode(email: string, code: string, salt: string): string {
  return createHash("sha256").update(`${email}:${salt}:${code}`).digest("hex");
}

export async function createOtp(email: string): Promise<{ code: string; accepted: boolean }> {
  await ensureTable();
  const now = Math.floor(Date.now() / 1000);
  const recent = await db.execute(
    "SELECT created_at FROM my_requests_otps WHERE email = ? ORDER BY created_at DESC LIMIT 1",
    [email],
  );
  const last = rowsToObjects(recent)[0];
  if (last && Number(last.created_at) > now - RESEND_COOLDOWN_SECONDS) {
    return { code: "", accepted: true };
  }

  const code = String(randomInt(100000, 1000000));
  const salt = crypto.randomUUID();
  await db.execute(
    `INSERT INTO my_requests_otps
      (id, email, code_hash, salt, expires_at, attempts, used_at, created_at)
     VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`,
    [crypto.randomUUID(), email, hashCode(email, code, salt), salt, now + OTP_TTL_SECONDS, now],
  );
  return { code, accepted: true };
}

export async function verifyOtp(email: string, code: string): Promise<boolean> {
  await ensureTable();
  const now = Math.floor(Date.now() / 1000);
  const result = await db.execute(
    `SELECT id, code_hash, salt, attempts
       FROM my_requests_otps
      WHERE email = ? AND used_at IS NULL AND expires_at > ?
      ORDER BY created_at DESC LIMIT 1`,
    [email, now],
  );
  const otp = rowsToObjects(result)[0];
  if (!otp || Number(otp.attempts) >= MAX_ATTEMPTS) return false;

  const valid = hashCode(email, code, String(otp.salt)) === String(otp.code_hash);
  if (!valid) {
    await db.execute(
      "UPDATE my_requests_otps SET attempts = attempts + 1 WHERE id = ? AND used_at IS NULL AND attempts < ?",
      [otp.id, MAX_ATTEMPTS],
    );
    return false;
  }

  const claimed = await db.execute(
    `UPDATE my_requests_otps
        SET used_at = ?, attempts = attempts + 1
      WHERE id = ? AND used_at IS NULL AND expires_at > ? AND attempts < ? AND code_hash = ?`,
    [now, otp.id, now, MAX_ATTEMPTS, otp.code_hash],
  );
  return Number(claimed.rowsAffected ?? 0) === 1;
}
