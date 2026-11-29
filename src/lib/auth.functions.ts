// Public auth server functions: signIn, signOut, getMe, changePassword, requestPasswordReset, resetPasswordWithToken.
// ALL functions here are admin/employee only (users table). Client auth is in client.functions.ts.
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  verifyPassword,
  signSessionToken,
  setSessionCookie,
  clearSessionCookie,
  getSessionClaims,
} from "./auth.server";
import {
  findUserByEmail,
  findUserById,
  getRolesForUser,
  updateUserPassword,
} from "./users.repo";
import { createPasswordResetToken, getValidPasswordResetToken, markPasswordResetTokenUsed } from "./password-reset.repo";
import { sendResendEmail } from "./resend-send.server";

const credsSchema = z.object({
  email: z.string().email().max(255).transform((s) => s.trim().toLowerCase()),
  password: z.string().min(6).max(72),
});

// تسجيل دخول الادمن/الموظفين (users table only — NOT clients)
export const signIn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => credsSchema.parse(d))
  .handler(async ({ data }) => {
    const user = await findUserByEmail(data.email);
    if (!user) throw new Error("بيانات الدخول غير صحيحة");
    if (!await verifyPassword(data.password, user.password_hash)) throw new Error("بيانات الدخول غير صحيحة");
    const roles = await getRolesForUser(user.id);
    if (!roles.includes("admin") && !roles.includes("employee")) {
      throw new Error("بيانات الدخول غير صحيحة");
    }
    const token = await signSessionToken({ sub: user.id, email: user.email, roles });
    setSessionCookie(token);
    return { id: user.id, email: user.email, roles };
  });

export const signOut = createServerFn({ method: "POST" }).handler(async () => {
  clearSessionCookie();
  return { ok: true };
});

// يعيد بيانات الجلسة الخام (للتحقق من نوع المستخدم قبل الدخول للوحة التحكم)
export const getSessionClaimsPublic = createServerFn({ method: "GET" }).handler(async () => {
  return await getSessionClaims();
});

// يعيد بيانات الادمن/الموظف فقط (users table — NOT clients)
export const getMe = createServerFn({ method: "GET" }).handler(async () => {
  const claims = await getSessionClaims();
  if (!claims) return null;
  if (claims.roles?.includes("client")) return null;
  const user = await findUserById(claims.sub);
  if (!user) return null;
  const roles = await getRolesForUser(user.id);
  if (!roles.includes("admin") && !roles.includes("employee")) return null;
  return { id: user.id, email: user.email, roles };
});

export const changePassword = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ currentPassword: z.string().min(1).max(72), newPassword: z.string().min(6).max(72) }).parse(d),
  )
  .handler(async ({ data }) => {
    const claims = await getSessionClaims();
    if (!claims) throw new Error("غير مصرح");
    if (claims.roles?.includes("client")) throw new Error("غير مصرح");
    const user = await findUserById(claims.sub);
    if (!user) throw new Error("المستخدم غير موجود");
    const ok = await verifyPassword(data.currentPassword, user.password_hash);
    if (!ok) throw new Error("كلمة المرور الحالية غير صحيحة");
    await updateUserPassword(user.id, await import("./auth.server").then(({ hashPassword }) => hashPassword(data.newPassword)));
    return { ok: true };
  });

const emailSchema = z.object({ email: z.string().email().max(255).transform((s) => s.trim().toLowerCase()) });

export const requestPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => emailSchema.parse(d))
  .handler(async ({ data }) => {
    const user = await findUserByEmail(data.email);
    if (user) {
      const token = await createPasswordResetToken(user.id);
      const requestOrigin = new URL(getRequest().url).origin;
      const configuredUrl = process.env.APP_URL?.trim() || process.env.DEPLOYMENT_URL?.trim();
      const appUrl = configuredUrl || requestOrigin || "http://localhost:3000";
      const resetLink = `${appUrl}/reset-password?token=${token}`;
      await sendResendEmail({
        to: user.email, subject: "إعادة تعيين كلمة المرور — Alamran",
        html: `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:20px"><h2>إعادة تعيين كلمة المرور</h2><p>تم طلب إعادة تعيين كلمة المرور لحسابك في منصة العمران.</p><p>اضغط على الرابط التالي لتعيين كلمة مرور جديدة:</p><p><a href="${resetLink}" style="display:inline-block;padding:12px 24px;background:#0f172a;color:#fff;border-radius:8px;text-decoration:none">إعادة تعيين كلمة المرور</a></p><p style="color:#64748b;font-size:12px">إذا لم تطلب هذا التغيير، تجاهل هذه الرسالة. الرابط صالح لمدة 30 دقيقة.</p></body></html>`,
      });
    }
    return { ok: true };
  });

const resetWithTokenSchema = z.object({ token: z.string().min(1), newPassword: z.string().min(6).max(72) });

export const resetPasswordWithToken = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => resetWithTokenSchema.parse(d))
  .handler(async ({ data }) => {
    const tokenRow = await getValidPasswordResetToken(data.token);
    if (!tokenRow) throw new Error("الرابط غير صالح أو منتهي الصلاحية");
    const user = await findUserById(tokenRow.user_id);
    if (!user) throw new Error("المستخدم غير موجود");
    await updateUserPassword(user.id, await import("./auth.server").then(({ hashPassword }) => hashPassword(data.newPassword)));
    await markPasswordResetTokenUsed(data.token);
    return { ok: true };
  });
