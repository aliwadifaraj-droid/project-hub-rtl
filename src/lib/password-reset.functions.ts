import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { db, rowsToObjects } from "./db";
import { hashPassword } from "./auth.server";
import { createPasswordResetToken, getValidPasswordResetToken, markPasswordResetTokenUsed } from "./password-reset.repo";
import { sendResendEmail } from "./resend-send.server";
import { findClientByEmail, updateClientPassword } from "./clients.repo";
import * as harajRepo from "./haraj.repo";

const accountTypeSchema = z.enum(["client", "owner", "teacher"]);
const requestSchema = z.object({
  email: z.string().email().max(255).transform((value) => value.trim().toLowerCase()),
  accountType: accountTypeSchema,
});
const resetSchema = z.object({ token: z.string().min(1), newPassword: z.string().min(6).max(72) });

type AccountType = z.infer<typeof accountTypeSchema>;
type Account = { id: string; email: string };

async function ensureOwnerTable(): Promise<void> {
  await db.execute(`CREATE TABLE IF NOT EXISTS project_owners (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

async function ensureTeacherTable(): Promise<void> {
  await db.execute(`CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

async function findAccount(email: string, accountType: AccountType): Promise<Account | null> {
  if (accountType === "client") {
    const client = await findClientByEmail(email);
    return client ? { id: client.id, email: client.email } : null;
  }
  if (accountType === "teacher") {
    const teacher = await harajRepo.findLoginByEmail(email);
    return teacher ? { id: teacher.id, email: teacher.email } : null;
  }
  await ensureOwnerTable();
  const result = await db.execute("SELECT id,email FROM project_owners WHERE lower(email) = lower(?) LIMIT 1", [email]);
  const owner = rowsToObjects<{ id: string; email: string }>(result)[0];
  return owner ? { id: String(owner.id), email: String(owner.email) } : null;
}

export const requestAccountPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => requestSchema.parse(input))
  .handler(async ({ data }) => {
    const account = await findAccount(data.email, data.accountType);
    if (account) {
      const token = await createPasswordResetToken(`${data.accountType}:${account.id}`);
      const requestOrigin = new URL((await import("@tanstack/react-start/server")).getRequest().url).origin;
      const configuredUrl = process.env.APP_URL?.trim() || process.env.DEPLOYMENT_URL?.trim();
      const appUrl = configuredUrl || requestOrigin || "http://localhost:3000";
      const resetLink = `${appUrl}/reset-password?token=${encodeURIComponent(token)}&account=${data.accountType}`;
      await sendResendEmail({
        to: account.email,
        subject: "إعادة تعيين كلمة المرور — منصة العمران",
        html: `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:20px"><h2>إعادة تعيين كلمة المرور</h2><p>تم طلب إعادة تعيين كلمة المرور لحسابك في منصة العمران.</p><p><a href="${resetLink}" style="display:inline-block;padding:12px 24px;background:#0f172a;color:#fff;border-radius:8px;text-decoration:none">إعادة تعيين كلمة المرور</a></p><p style="color:#64748b;font-size:12px">الرابط صالح لمدة 30 دقيقة ويستخدم مرة واحدة.</p></body></html>`,
      });
    }
    return { ok: true };
  });

export const resetAccountPasswordWithToken = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => resetSchema.parse(input))
  .handler(async ({ data }) => {
    const tokenRow = await getValidPasswordResetToken(data.token);
    if (!tokenRow) throw new Error("الرابط غير صالح أو منتهي الصلاحية");
    const separator = tokenRow.user_id.indexOf(":");
    const accountType = tokenRow.user_id.slice(0, separator);
    const accountId = tokenRow.user_id.slice(separator + 1);
    if (!["client", "owner", "teacher"].includes(accountType) || !accountId) throw new Error("الرابط غير صالح أو منتهي الصلاحية");
    const passwordHash = await hashPassword(data.newPassword);
    if (accountType === "client") {
      await updateClientPassword(accountId, passwordHash);
    } else if (accountType === "owner") {
      await ensureOwnerTable();
      await db.execute("UPDATE project_owners SET password_hash = ? WHERE id = ?", [passwordHash, accountId]);
    } else {
      await ensureTeacherTable();
      await db.execute("UPDATE teachers SET password_hash = ? WHERE id = ?", [passwordHash, accountId]);
    }
    await markPasswordResetTokenUsed(data.token);
    return { ok: true };
  });
