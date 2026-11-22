// OTP codes for the visitor request-status gate (Turso `otp_codes` table).
import { db, rowsToObjects } from "./db";

type RawRow = Record<string, unknown>;

export type OtpRow = {
  email: string;
  code: string;
  expires_at: string;
  attempts: number;
  blocked_until: string | null;
  chat_id: string | null;
};

function decode(row: RawRow): OtpRow {
  return {
    email: String(row.email ?? ""),
    code: String(row.code ?? ""),
    expires_at: String(row.expires_at ?? ""),
    attempts: Number(row.attempts ?? 0),
    blocked_until: row.blocked_until ? String(row.blocked_until) : null,
    chat_id: row.chat_id ? String(row.chat_id) : null,
  };
}

async function ensureOtpTable(): Promise<void> {
  await db.execute(
    `CREATE TABLE IF NOT EXISTS otp_codes (
      email TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0
    )`,
  );
  const cols = await db.execute("PRAGMA table_info(otp_codes)");
  const names = new Set(rowsToObjects<{ name: string }>(cols).map((c) => String(c.name)));
  if (!names.has("blocked_until")) await db.execute("ALTER TABLE otp_codes ADD COLUMN blocked_until TEXT");
  if (!names.has("chat_id")) await db.execute("ALTER TABLE otp_codes ADD COLUMN chat_id TEXT");
}

let _sendLogReady: Promise<void> | null = null;
async function ensureSendLogTable(): Promise<void> {
  if (!_sendLogReady) {
    _sendLogReady = db
      .execute(
        `CREATE TABLE IF NOT EXISTS otp_send_log (
          email TEXT NOT NULL,
          sent_at TEXT NOT NULL
        )`,
      )
      .then(() => undefined);
  }
  return _sendLogReady;
}

export async function createCode(email: string, code: string, chatId: string): Promise<void> {
  await ensureOtpTable();
  await db.execute("DELETE FROM otp_codes WHERE lower(email) = lower(?)", [email]);
  await db.execute(
    "INSERT INTO otp_codes (email, code, expires_at, attempts, blocked_until, chat_id) VALUES (?, ?, ?, 0, NULL, ?)",
    [email, code, new Date(Date.now() + 5 * 60 * 1000).toISOString(), chatId],
  );
}

export async function findLatestByChat(chatId: string): Promise<OtpRow | null> {
  await ensureOtpTable();
  const r = await db.execute("SELECT * FROM otp_codes WHERE chat_id = ? ORDER BY rowid DESC LIMIT 1", [chatId]);
  const rows = rowsToObjects<RawRow>(r);
  return rows[0] ? decode(rows[0]) : null;
}

export async function findLatestByEmail(email: string): Promise<OtpRow | null> {
  await ensureOtpTable();
  const r = await db.execute("SELECT * FROM otp_codes WHERE lower(email) = lower(?) ORDER BY rowid DESC LIMIT 1", [email]);
  const rows = rowsToObjects<RawRow>(r);
  return rows[0] ? decode(rows[0]) : null;
}

export async function countCodesSentSince(email: string, sinceIso: string): Promise<number> {
  await ensureSendLogTable();
  const r = await db.execute(
    "SELECT COUNT(*) AS c FROM otp_send_log WHERE lower(email) = lower(?) AND sent_at >= ?",
    [email, sinceIso],
  );
  return Number(rowsToObjects<{ c: number }>(r)[0]?.c ?? 0);
}

export async function logCodeSent(email: string): Promise<void> {
  await ensureSendLogTable();
  await db.execute("INSERT INTO otp_send_log (email, sent_at) VALUES (?, ?)", [email, new Date().toISOString()]);
}

export async function isBlocked(email: string): Promise<boolean> {
  await ensureOtpTable();
  const r = await db.execute("SELECT blocked_until FROM otp_codes WHERE lower(email) = lower(?) LIMIT 1", [email]);
  const row = rowsToObjects<{ blocked_until: string | null }>(r)[0];
  return !!row?.blocked_until && new Date(row.blocked_until).getTime() > Date.now();
}

export async function incrementAttempts(email: string): Promise<number> {
  await ensureOtpTable();
  await db.execute("UPDATE otp_codes SET attempts = attempts + 1 WHERE lower(email) = lower(?)", [email]);
  const r = await db.execute("SELECT attempts FROM otp_codes WHERE lower(email) = lower(?) LIMIT 1", [email]);
  return Number(rowsToObjects<{ attempts: number }>(r)[0]?.attempts ?? 0);
}

export async function setBlockedUntil(email: string, untilIso: string): Promise<void> {
  await ensureOtpTable();
  await db.execute("UPDATE otp_codes SET blocked_until = ? WHERE lower(email) = lower(?)", [untilIso, email]);
}

export async function deleteCode(email: string): Promise<void> {
  await ensureOtpTable();
  await db.execute("DELETE FROM otp_codes WHERE lower(email) = lower(?)", [email]);
}
