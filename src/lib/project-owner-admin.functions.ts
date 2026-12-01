import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { db, rowsToObjects } from "./db";
import { requireAdmin } from "./auth-middleware.server";
import { sendResendEmail } from "./resend-send.server";

type OwnerWithProfile = {
  id: string;
  email: string;
  company_name: string;
  phone: string;
  city: string;
  bio: string;
  created_at: string;
  banned: number;
  approval_status: string;
};

async function ensureApprovalStatusColumn(): Promise<void> {
  await db.execute(`ALTER TABLE project_owners ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved'`).catch(() => {});
}

async function ensureBannedColumn(): Promise<void> {
  await db.execute(
    `ALTER TABLE project_owners ADD COLUMN banned INTEGER NOT NULL DEFAULT 0`,
  ).catch(() => {});
}

export const adminListProjectOwners = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    await ensureApprovalStatusColumn();
    await ensureBannedColumn();
    const result = await db.execute(
      `SELECT po.id, po.email, po.created_at, po.banned, po.approval_status,
              COALESCE(pop.company_name, '') AS company_name,
              COALESCE(pop.phone, '') AS phone,
              COALESCE(pop.city, '') AS city,
              COALESCE(pop.bio, '') AS bio
       FROM project_owners po
       LEFT JOIN project_owner_profiles pop ON pop.owner_id = po.id
       ORDER BY po.created_at DESC`,
    );
    return rowsToObjects<OwnerWithProfile>(result).map((r) => ({
      id: String(r.id),
      email: String(r.email ?? ""),
      company_name: String(r.company_name ?? ""),
      phone: String(r.phone ?? ""),
      city: String(r.city ?? ""),
      bio: String(r.bio ?? ""),
      created_at: String(r.created_at ?? ""),
      banned: Number(r.banned ?? 0),
      approval_status: String(r.approval_status ?? "approved"),
    }));
  });

export const countPendingProjectOwnerRequests = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    await ensureApprovalStatusColumn();
    const result = await db.execute(`SELECT COUNT(*) AS count FROM project_owners WHERE approval_status = 'pending'`);
    return Number(rowsToObjects<{ count: number }>(result)[0]?.count ?? 0);
  });

export const adminSetProjectOwnerApproval = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator(
    (d: { owner_id: string; approval_status: "approved" | "rejected" }) =>
      z.object({ owner_id: z.string().min(1), approval_status: z.enum(["approved", "rejected"]) }).parse(d),
  )
  .handler(async ({ data }) => {
    await ensureApprovalStatusColumn();
    await db.execute(
      `UPDATE project_owners SET approval_status = ? WHERE id = ?`,
      [data.approval_status, data.owner_id],
    );
    const ownerResult = await db.execute(`SELECT email FROM project_owners WHERE id = ? LIMIT 1`, [data.owner_id]);
    const owner = rowsToObjects<{ email: string }>(ownerResult)[0];
    if (owner?.email) {
      await sendResendEmail({
        to: owner.email,
        subject: data.approval_status === "approved" ? "تمت الموافقة على حساب صاحب المشروع" : "تم رفض طلب إنشاء حساب صاحب المشروع",
        html: data.approval_status === "approved"
          ? `<div dir="rtl" lang="ar" style="font-family:Arial,sans-serif;line-height:1.8"><h2>تمت الموافقة على حسابك</h2><p>يسعدنا إبلاغك بأن الإدارة وافقت على طلب إنشاء حساب صاحب المشروع.</p><p>يمكنك الآن تسجيل الدخول إلى لوحة صاحب المشروع والبدء باستخدام حسابك.</p></div>`
          : `<div dir="rtl" lang="ar" style="font-family:Arial,sans-serif;line-height:1.8"><h2>تم رفض طلب إنشاء الحساب</h2><p>نأسف لإبلاغك بأن الإدارة رفضت طلب إنشاء حساب صاحب المشروع.</p><p>للاستفسار، يرجى التواصل مع الإدارة.</p></div>`,
      });
    }
    if (data.approval_status === "rejected") {
      await db.execute(
        `UPDATE project_owner_sessions SET revoked_at = ? WHERE owner_id = ? AND revoked_at IS NULL`,
        [new Date().toISOString(), data.owner_id],
      ).catch(() => {});
    }
    return { ok: true as const };
  });
export const adminToggleBanProjectOwner = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator(
    (d: { owner_id: string; banned: boolean }) =>
      z.object({ owner_id: z.string().min(1), banned: z.boolean() }).parse(d),
  )
  .handler(async ({ data }) => {
    await ensureBannedColumn();
    await db.execute(
      `UPDATE project_owners SET banned = ? WHERE id = ?`,
      [data.banned ? 1 : 0, data.owner_id],
    );
    if (data.banned) {
      await db.execute(
        `UPDATE project_owner_sessions SET revoked_at = ? WHERE owner_id = ? AND revoked_at IS NULL`,
        [new Date().toISOString(), data.owner_id],
      ).catch(() => {});
    }
    return { ok: true as const };
  });

export const adminDeleteProjectOwner = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator(
    (d: { owner_id: string }) =>
      z.object({ owner_id: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data }) => {
    await db.execute(`DELETE FROM project_owner_sessions WHERE owner_id = ?`, [data.owner_id]).catch(() => {});
    await db.execute(`DELETE FROM project_owner_profiles WHERE owner_id = ?`, [data.owner_id]).catch(() => {});
    await db.execute(`DELETE FROM project_owners WHERE id = ?`, [data.owner_id]);
    return { ok: true as const };
  });
