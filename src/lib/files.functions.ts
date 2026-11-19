// Upload / sign / delete file server functions.
// Files travel as base64 over the RPC boundary.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "./auth-middleware.server";
import { uploadToR2, signGetUrl, deleteFromR2, makeKey } from "./r2";
import { insertFile, getFileById, deleteFileRow, getFileByKey } from "./files.repo";
import { claimReceiptFingerprint, hasStoredReceiptFingerprint, makeReceiptOcrFingerprint, releaseReceiptFingerprint } from "./receipt-fingerprints.repo";
import { scanReceiptDataUrl } from "./receipt-ocr";

if (typeof globalThis !== "undefined") {
  (globalThis as typeof globalThis & { fileToBase64?: (file: File) => Promise<string> }).fileToBase64 = (file: File) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("تعذر قراءة ملف الإيصال"));
        return;
      }
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("تعذر قراءة ملف الإيصال"));
    reader.readAsDataURL(file);
  });
}

const uploadSchema = z.object({
  filename: z.string().min(1).max(200),
  mime: z.string().max(200).optional(),
  purpose: z.enum(["project-image", "bid-pdf", "vip-receipt", "teacher-receipt", "other"]).default("other"),
  /** Base64-encoded file bytes. */
  data: z.string().min(1),
});

function b64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/** SHA-256 fingerprint of the raw file bytes — identifies the same receipt even if renamed. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(hashBuffer);
}

/** Upload a file: any authenticated user. Returns file id + key. */
export const uploadFile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: unknown) => uploadSchema.parse(d))
  .handler(async ({ data, context }) => {
    const bytes = b64ToBytes(data.data);
    if (bytes.length > 20 * 1024 * 1024) throw new Error("الملف أكبر من 20MB");
    const key = makeKey(data.purpose, data.filename);
    await uploadToR2({ key, body: bytes, contentType: data.mime });
    const id = await insertFile({
      r2_key: key,
      filename: data.filename,
      mime: data.mime ?? null,
      size: bytes.length,
      purpose: data.purpose,
      uploaded_by: context.userId,
    });
    return { id, key };
  });

/** Public upload for visitor-facing forms. Restricted by purpose and file size. */
export const uploadPublicFile = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => uploadSchema.extend({
    purpose: z.enum(["project-image", "vip-receipt", "teacher-receipt", "bid-pdf"]),
  }).parse(d))
  .handler(async ({ data }) => {
    const bytes = b64ToBytes(data.data);
    const isPdf = data.mime === "application/pdf" || data.filename.toLowerCase().endsWith(".pdf");
    const isImage = (data.mime ?? "").startsWith("image/");
    if (data.purpose === "project-image" && !isImage) throw new Error("الملف يجب أن يكون صورة");
    if (data.purpose === "bid-pdf" && !isPdf) throw new Error("الملف يجب أن يكون PDF");
    if ((data.purpose === "vip-receipt" || data.purpose === "teacher-receipt") && !isImage && !isPdf) throw new Error("الإيصال يجب أن يكون صورة أو PDF");
    const max = data.purpose === "bid-pdf" ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
    if (bytes.length > max) throw new Error(data.purpose === "bid-pdf" ? "حجم الملف أكبر من 10MB" : "حجم الملف أكبر من 5MB");
    const receiptHash = (data.purpose === "vip-receipt" || data.purpose === "teacher-receipt")
      ? await sha256Hex(bytes)
      : null;
    const ocrFingerprint = receiptHash
      ? makeReceiptOcrFingerprint(await scanReceiptDataUrl(`data:${data.mime ?? "application/octet-stream"};base64,${data.data}`))
      : null;
    if (receiptHash && await hasStoredReceiptFingerprint(await scanReceiptDataUrl(`data:${data.mime ?? "application/octet-stream"};base64,${data.data}`))) {
      throw new Error("هذا الإيصال مستخدم مسبقاً");
    }
    if (receiptHash && !(await claimReceiptFingerprint(receiptHash, data.purpose))) {
      throw new Error("هذا الإيصال مستخدم مسبقاً");
    }
    if (ocrFingerprint && !(await claimReceiptFingerprint(ocrFingerprint, data.purpose))) {
      await releaseReceiptFingerprint(receiptHash!);
      throw new Error("هذا الإيصال مستخدم مسبقاً");
    }
    const key = data.purpose === "bid-pdf" ? makeKey("bids", data.filename) : data.purpose === "vip-receipt" ? makeKey("vip-receipts", data.filename) : data.purpose === "teacher-receipt" ? makeKey("teacher-receipts", data.filename) : makeKey("submissions", data.filename);
    try {
      await uploadToR2({ key, body: bytes, contentType: data.mime });
      const id = await insertFile({
        r2_key: key,
        filename: data.filename,
        mime: data.mime ?? null,
        size: bytes.length,
        purpose: data.purpose,
        uploaded_by: null,
      });
      return { id, key, receipt_hash: receiptHash };
    } catch (error) {
      await deleteFromR2(key).catch(() => undefined);
      if (receiptHash) await releaseReceiptFingerprint(receiptHash).catch(() => undefined);
      if (ocrFingerprint) await releaseReceiptFingerprint(ocrFingerprint).catch(() => undefined);
      throw error;
    }
  });

/** Get a short-lived signed URL for a stored file by id or key. */
export const getFileUrl = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid().optional(),
      key: z.string().min(1).max(500).optional(),
      expiresIn: z.number().int().min(60).max(60 * 60 * 24 * 7).default(60 * 60),
    }).refine((v) => v.id || v.key, "id or key required").parse(d),
  )
  .handler(async ({ data }) => {
    let key = data.key;
    if (!key && data.id) {
      const row = await getFileById(data.id);
      if (!row) return { url: "" };
      key = row.r2_key;
    }
    if (!key) return { url: "" };
    const url = await signGetUrl(key, data.expiresIn);
    return { url };
  });

/** Delete a file by id (owner or admin). */
export const deleteFile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const row = await getFileById(data.id);
    if (!row) return { ok: true };
    const isAdmin = context.roles.includes("admin");
    if (!isAdmin && row.uploaded_by !== context.userId) throw new Error("غير مصرح");
    await deleteFromR2(row.r2_key);
    await deleteFileRow(data.id);
    return { ok: true };
  });

export { getFileByKey };

/**
 * Register a file that was uploaded directly from the browser to R2.
 * No R2 credentials involved on the server; we just persist metadata in Turso.
 */
export const registerUploadedFile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((d: unknown) =>
    z.object({
      key: z.string().min(1).max(500),
      filename: z.string().min(1).max(200),
      mime: z.string().max(200).optional(),
      size: z.number().int().min(0).max(200 * 1024 * 1024),
      purpose: z.enum(["project-image", "bid-pdf", "vip-receipt", "teacher-receipt", "other"]).default("other"),
      publicUrl: z.string().url().optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const id = await insertFile({
      r2_key: data.key,
      filename: data.filename,
      mime: data.mime ?? null,
      size: data.size,
      purpose: data.purpose,
      uploaded_by: context.userId,
    });
    return { id, key: data.key, publicUrl: data.publicUrl ?? "" };
  });

/** Public variant for visitor-facing forms (VIP receipts, project submissions). */
export const registerPublicUploadedFile = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      key: z.string().min(1).max(500),
      filename: z.string().min(1).max(200),
      mime: z.string().max(200).optional(),
      size: z.number().int().min(0).max(20 * 1024 * 1024),
      purpose: z.enum(["project-image", "bid-pdf", "vip-receipt", "teacher-receipt", "bid-pdf"]).default("other"),
      publicUrl: z.string().url().optional(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const id = await insertFile({
      r2_key: data.key,
      filename: data.filename,
      mime: data.mime ?? null,
      size: data.size,
      purpose: data.purpose,
      uploaded_by: null,
    });
    return { id, key: data.key, publicUrl: data.publicUrl ?? "" };
  });
