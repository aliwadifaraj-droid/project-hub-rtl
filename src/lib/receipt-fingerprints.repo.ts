import { db, rowsToObjects } from "./db";

export type ReceiptOcrFingerprint = {
  bank: string | null;
  amount: number | null;
  date: string | null;
  time: string | null;
};

let tableReady: Promise<void> | null = null;

function ensureReceiptFingerprintTable(): Promise<void> {
  if (tableReady) return tableReady;
  tableReady = db.execute(`
    CREATE TABLE IF NOT EXISTS receipt_fingerprints (
      fingerprint TEXT PRIMARY KEY,
      purpose TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `).then(async () => {
    await db.execute(`ALTER TABLE receipt_fingerprints ADD COLUMN file_hash TEXT`).catch(() => undefined);
    return undefined as void;
  });
  return tableReady;
}

function normalizeDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

function normalizeText(value: string | null): string {
  return normalizeDigits(value ?? "").trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function normalizeAmount(value: unknown): string {
  const amount = Number(normalizeDigits(String(value ?? "")).replace(/,/g, ""));
  return Number.isFinite(amount) ? amount.toFixed(2) : "";
}

export function makeReceiptOcrFingerprint(receipt: ReceiptOcrFingerprint): string | null {
  const amount = normalizeAmount(receipt.amount);
  const date = normalizeText(receipt.date);
  const time = normalizeText(receipt.time);
  if (!amount || !date || !time) return null;
  return `ocr:v1:${normalizeText(receipt.bank)}:${amount}:${date}:${time}`;
}

export async function claimReceiptFingerprint(fingerprint: string, purpose: string, fileHash?: string | null): Promise<boolean> {
  await ensureReceiptFingerprintTable();
  const result = await db.execute(
    `INSERT OR IGNORE INTO receipt_fingerprints (fingerprint, purpose, file_hash, created_at)
     VALUES (?, ?, ?, ?)`,
    [fingerprint, purpose, fileHash ?? null, new Date().toISOString()],
  );
  return Number(result.rowsAffected ?? 0) === 1;
}

export async function releaseReceiptFingerprint(fingerprint: string): Promise<void> {
  await ensureReceiptFingerprintTable();
  await db.execute("DELETE FROM receipt_fingerprints WHERE fingerprint = ?", [fingerprint]);
}

/** Release every fingerprint tied to a receipt file hash (the hash itself + its OCR fingerprint). */
export async function releaseReceiptFingerprintsForReceiptHash(receiptHash: string): Promise<void> {
  await ensureReceiptFingerprintTable();
  await db.execute(
    "DELETE FROM receipt_fingerprints WHERE fingerprint = ? OR file_hash = ?",
    [receiptHash, receiptHash],
  );
}

export async function hasStoredReceiptFingerprint(receipt: ReceiptOcrFingerprint): Promise<boolean> {
  const fingerprint = makeReceiptOcrFingerprint(receipt);
  if (!fingerprint) return false;
  const amount = normalizeAmount(receipt.amount);
  const date = normalizeText(receipt.date);
  const time = normalizeText(receipt.time);
  const [vipResult, teacherResult] = await Promise.all([
    db.execute("SELECT ocr_amount, ocr_date, ocr_time FROM vip_subscribers"),
    db.execute("SELECT ocr_amount, ocr_date, ocr_time FROM teacher_subscriptions"),
  ]);
  return [...rowsToObjects(vipResult), ...rowsToObjects(teacherResult)].some((row) =>
    normalizeAmount(row.ocr_amount) === amount
    && normalizeText(String(row.ocr_date ?? "")) === date
    && normalizeText(String(row.ocr_time ?? "")) === time,
  );
}
