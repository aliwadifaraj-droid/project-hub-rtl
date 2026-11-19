import { db } from "./db";

let tableReady: Promise<void> | null = null;

function ensureReceiptFingerprintTable(): Promise<void> {
  if (tableReady) return tableReady;
  tableReady = db.execute(`
    CREATE TABLE IF NOT EXISTS receipt_fingerprints (
      fingerprint TEXT PRIMARY KEY,
      purpose TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `).then(() => undefined);
  return tableReady;
}

export async function claimReceiptFingerprint(fingerprint: string, purpose: string): Promise<boolean> {
  await ensureReceiptFingerprintTable();
  const result = await db.execute(
    `INSERT OR IGNORE INTO receipt_fingerprints (fingerprint, purpose, created_at)
     VALUES (?, ?, ?)`,
    [fingerprint, purpose, new Date().toISOString()],
  );
  return Number(result.rowsAffected ?? 0) === 1;
}

export async function releaseReceiptFingerprint(fingerprint: string): Promise<void> {
  await ensureReceiptFingerprintTable();
  await db.execute("DELETE FROM receipt_fingerprints WHERE fingerprint = ?", [fingerprint]);
}
