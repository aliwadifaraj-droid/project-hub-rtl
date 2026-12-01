import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { db, rowsToObjects } from "./db";
import { clearSessionCookie, getSessionClaims, hashPassword, setSessionCookie, signSessionToken, verifyPassword } from "./auth.server";
import { requireAuth } from "./auth-middleware.server";
import * as projectsRepo from "./projects.repo";
import { invalidateProjectsAll } from "./cache";
import { notifyVipSubscribersOfNewProject, detectCity } from "./vip-notify.server";
import { listActiveByCity } from "./vip.repo";
import { assertEmailAvailable } from "./email-dedup";

type OwnerRow = { id: string; email: string; password_hash: string; approval_status: string };

const ownerProfileSchema = z.object({
  email: z.string().email().max(255).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(6).max(72),
  company_name: z.string().trim().min(2).max(200),
  phone: z.string().trim().min(4).max(40),
  city: z.string().trim().min(1).max(100),
  cr_number: z.string().trim().max(50).optional().default(""),
  bio: z.string().trim().max(2000).optional().default(""),
});

async function ensureOwnerTables(): Promise<void> {
  await db.batch([
    { sql: `CREATE TABLE IF NOT EXISTS project_owners (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, approval_status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')))` , args: [] },
    { sql: `CREATE TABLE IF NOT EXISTS project_owner_profiles (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL UNIQUE, company_name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))` , args: [] },
    { sql: `CREATE TABLE IF NOT EXISTS project_owner_sessions (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_login_at TEXT NOT NULL DEFAULT (datetime('now')), revoked_at TEXT)` , args: [] },
  ]);
  await db.execute(`ALTER TABLE project_owners ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved'`).catch(() => {});
}

async function findOwnerByEmail(email: string): Promise<OwnerRow | null> {
  const result = await db.execute("SELECT id,email,password_hash,approval_status FROM project_owners WHERE lower(email) = lower(?) LIMIT 1", [email]);
  const row = rowsToObjects<OwnerRow>(result)[0];
  return row ? { id: String(row.id), email: String(row.email), password_hash: String(row.password_hash), approval_status: String(row.approval_status ?? 'approved') } : null;
}

async function findOwnerById(id: string): Promise<OwnerRow | null> {
  const result = await db.execute("SELECT id,email,password_hash,approval_status FROM project_owners WHERE id = ? LIMIT 1", [id]);
  const row = rowsToObjects<OwnerRow>(result)[0];
  return row ? { id: String(row.id), email: String(row.email), password_hash: String(row.password_hash), approval_status: String(row.approval_status ?? 'approved') } : null;
}

async function activateOwnerSession(ownerId: string): Promise<void> {
  await db.execute(
    `INSERT INTO project_owner_sessions (id,owner_id,last_login_at,revoked_at) VALUES (?,?,?,NULL)
     ON CONFLICT(owner_id) DO UPDATE SET last_login_at = excluded.last_login_at, revoked_at = NULL`,
    [crypto.randomUUID(), ownerId, new Date().toISOString()],
  );
}

async function hasActiveOwnerSession(ownerId: string): Promise<boolean> {
  const result = await db.execute("SELECT 1 FROM project_owner_sessions WHERE owner_id = ? AND revoked_at IS NULL LIMIT 1", [ownerId]);
  return rowsToObjects(result).length > 0;
}

async function signOwnerSession(owner: OwnerRow): Promise<void> {
  await activateOwnerSession(owner.id);
  setSessionCookie(await signSessionToken({ sub: owner.id, email: owner.email, roles: ["project_owner"] }));
}

export const signUpProjectOwner = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ownerProfileSchema.parse(input))
  .handler(async ({ data }) => {
    await ensureOwnerTables();
    await assertEmailAvailable(data.email, "لوحة أصحاب المشاريع");
    const ownerId = crypto.randomUUID();
    const hashedPassword = await hashPassword(data.password);
    await db.batch([
      { sql: "INSERT INTO project_owners (id,email,password_hash,approval_status,created_at) VALUES (?,?,?,?,?)", args: [ownerId, data.email, hashedPassword, "pending", new Date().toISOString()] },
      { sql: `INSERT INTO project_owner_profiles (id,owner_id,company_name,phone,city,bio,created_at) VALUES (?,?,?,?,?,?,?)`, args: [crypto.randomUUID(), ownerId, data.company_name, data.phone, data.city, data.bio, new Date().toISOString()] },
    ]);
    return { id: ownerId, email: data.email, status: "pending" as const };
  });

export const signInProjectOwner = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ email: z.string().email().max(255), password: z.string().min(6).max(72) }).parse(input))
  .handler(async ({ data }) => {
    await ensureOwnerTables();
    const owner = await findOwnerByEmail(data.email.trim().toLowerCase());
    if (!owner || !(await verifyPassword(data.password, owner.password_hash))) throw new Error("بيانات الدخول غير صحيحة");
    if (owner.approval_status === "pending") throw new Error("تم استلام طلبك، حسابك قيد المراجعة بانتظار موافقة الإدارة");
    if (owner.approval_status === "rejected") throw new Error("تم رفض طلب إنشاء الحساب. يرجى التواصل مع الإدارة");
    await signOwnerSession(owner);
    return { id: owner.id, email: owner.email, roles: ["project_owner"] };
  });

export const signOutProjectOwner = createServerFn({ method: "POST" }).handler(async () => {
  await ensureOwnerTables();
  const claims = await getSessionClaims();
  if (claims?.roles.includes("project_owner")) {
    await db.execute("UPDATE project_owner_sessions SET revoked_at = ? WHERE owner_id = ?", [new Date().toISOString(), claims.sub]);
  }
  clearSessionCookie();
  return { ok: true };
});

export const getProjectOwnerSession = createServerFn({ method: "GET" }).handler(async () => {
  await ensureOwnerTables();
  const claims = await getSessionClaims();
  if (!claims?.roles.includes("project_owner") || !(await hasActiveOwnerSession(claims.sub))) return null;
  const owner = await findOwnerById(claims.sub);
  if (!owner || owner.approval_status !== "approved") return null;
  const profileResult = await db.execute("SELECT company_name,phone,city,bio FROM project_owner_profiles WHERE owner_id = ? LIMIT 1", [owner.id]);
  const profile = rowsToObjects<Record<string, unknown>>(profileResult)[0];
  return { id: owner.id, email: owner.email, company_name: String(profile?.company_name ?? ""), phone: String(profile?.phone ?? ""), city: String(profile?.city ?? ""), cr_number: "", bio: String(profile?.bio ?? "") };
});

const projectSchema = z.object({
  name: z.string().trim().min(2).max(200), description: z.string().trim().min(2).max(5000), location: z.string().trim().min(1).max(200), duration: z.string().trim().min(1).max(100), cover_image: z.string().trim().max(500).min(1), images: z.array(z.string().trim().max(500)).max(20).optional().default([]), pdf_file: z.string().trim().max(500).optional().default(""),
});

async function requireActiveOwner(ownerId: string, roles: string[]): Promise<void> {
  const owner = await findOwnerById(ownerId);
  if (!roles.includes("project_owner") || !(await hasActiveOwnerSession(ownerId)) || owner?.approval_status !== "approved") throw new Error("غير مصرح");
}

async function isOwnerBanned(ownerId: string): Promise<boolean> {
  const result = await db.execute("SELECT banned FROM project_owners WHERE id = ? LIMIT 1", [ownerId]);
  const row = rowsToObjects<{ banned: number }>(result)[0];
  return Number(row?.banned ?? 0) === 1;
}

export const createOwnerProject = createServerFn({ method: "POST" }).middleware([requireAuth]).inputValidator((input: unknown) => projectSchema.parse(input)).handler(async ({ data, context }) => {
  await ensureOwnerTables();
  await requireActiveOwner(context.userId, context.roles);
  if (await isOwnerBanned(context.userId)) throw new Error("تم حظرك مؤقتاً من نشر المشاريع الجديدة");
  const id = await projectsRepo.insertProject({ name: data.name, description: data.description, location: data.location, duration: data.duration, cover_image: data.cover_image, images: data.images, pdf_file: data.pdf_file || null, created_by: context.userId, admin_approval: "approved" });
  const city = detectCity(data.location);
  const hasVip = city ? (await listActiveByCity(city)).length > 0 : false;
  if (hasVip) {
    const now = new Date();
    const vipEndAt = new Date(now.getTime() + 6 * 3600_000);
    await projectsRepo.setProjectExclusive(id, now.toISOString(), vipEndAt.toISOString());
  }
  notifyVipSubscribersOfNewProject({ id, name: data.name, description: data.description, location: data.location, duration: data.duration }).catch((e) => console.error("[vip-notify]", e));
  await invalidateProjectsAll();
  return { id, admin_approval: "approved" };
});

export const listOwnerProjects = createServerFn({ method: "GET" }).middleware([requireAuth]).handler(async ({ context }) => {
  await ensureOwnerTables(); await requireActiveOwner(context.userId, context.roles);
  const result = await db.execute("SELECT id,name,description,location,duration,cover_image,pdf_file,status,admin_approval,created_at FROM projects WHERE created_by = ? ORDER BY created_at DESC", [context.userId]);
  return rowsToObjects<Record<string, unknown>>(result).map((row) => ({ id: String(row.id), name: String(row.name ?? ""), description: String(row.description ?? ""), location: String(row.location ?? ""), duration: String(row.duration ?? ""), cover_image: String(row.cover_image ?? ""), pdf_file: String(row.pdf_file ?? ""), status: String(row.status ?? "pending"), admin_approval: String(row.admin_approval ?? "pending"), created_at: String(row.created_at ?? "") }));
});

export const listOwnerRequests = createServerFn({ method: "GET" }).middleware([requireAuth]).handler(async ({ context }) => {
  await ensureOwnerTables(); await requireActiveOwner(context.userId, context.roles);
  const result = await db.execute("SELECT r.id,r.project_id,r.company_name,r.project_name,r.facility_location,r.email,r.pdf_url,r.status,r.note,r.created_at,p.name AS owner_project_name,cp.city AS company_location FROM project_requests r INNER JOIN projects p ON p.id = r.project_id LEFT JOIN client_profiles cp ON lower(cp.email) = lower(r.email) WHERE p.created_by = ? ORDER BY r.created_at DESC", [context.userId]);
  return rowsToObjects<Record<string, unknown>>(result).map((row) => ({ id: String(row.id), project_id: String(row.project_id ?? ""), company_name: String(row.company_name ?? ""), project_name: String(row.project_name ?? row.owner_project_name ?? ""), facility_location: String(row.company_location ?? ""), email: String(row.email ?? ""), pdf_url: String(row.pdf_url ?? ""), status: String(row.status ?? "new"), note: String(row.note ?? ""), created_at: String(row.created_at ?? "") }));
});
