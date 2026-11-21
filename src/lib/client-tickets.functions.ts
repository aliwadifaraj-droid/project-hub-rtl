import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getSessionClaims } from "./auth.server";
import * as clientRepo from "./client.repo";
import * as ticketsRepo from "./tickets.repo";
import { appendClientTicketReply } from "./client-ticket-replies.repo";
import { db, rowsToObjects } from "./db";
import { isBlocked } from "./blocked.repo";

const TICKET_DAILY_LIMIT = 3;

async function getRequiredClientProfile(): Promise<clientRepo.ClientProfile> {
  const claims = await getSessionClaims();
  if (!claims) throw new Error("يجب تسجيل الدخول");
  const profile = await clientRepo.getClientProfile(claims.sub) ?? await clientRepo.getClientProfileByEmail(claims.email);
  if (!profile) throw new Error("جلسة العميل غير صالحة");
  if (await isBlocked(null, claims.email)) throw new Error("حسابك موقوف. لا يمكنك إنشاء تذاكر حالياً");
  return profile;
}

async function requireClientId(): Promise<string> {
  return (await getRequiredClientProfile()).user_id;
}

export const listMyClientTickets = createServerFn({ method: "GET" }).handler(async () => {
  const clientId = await requireClientId();
  return ticketsRepo.listTicketsByUser(clientId);
});

const createTicketSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  category: z.enum(["order", "payment", "technical", "general"]),
  message: z.string().trim().min(3).max(5000),
});

export const createClientTicket = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => createTicketSchema.parse(data))
  .handler(async ({ data }) => {
    const profile = await getRequiredClientProfile();

    const recentTickets = await db.execute(
      `SELECT COUNT(*) AS cnt FROM tickets
        WHERE user_id = ? AND user_role = 'client'
          AND created_at > unixepoch() - 86400`,
      [profile.user_id],
    );
    const ticketCount = Number(rowsToObjects<{ cnt: number }>(recentTickets)[0]?.cnt ?? 0);
    if (ticketCount >= TICKET_DAILY_LIMIT) {
      throw new Error("لقد وصلت إلى الحد الأقصى من إنشاء التذاكر اليومي (3 تذاكر في اليوم). حاول غداً.");
    }

    const id = await ticketsRepo.createTicket({
      user_id: profile.user_id,
      user_role: "client",
      subject: data.subject,
      category: data.category,
      priority: "medium",
      message: data.message,
      client_company_name: profile.company_name.trim() || null,
    });
    return { id };
  });

const ticketIdSchema = z.object({ id: z.string().uuid() });

export const markMyClientTicketRead = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => ticketIdSchema.parse(data))
  .handler(async ({ data }) => {
    const clientId = await requireClientId();
    const ticket = await ticketsRepo.getTicketById(data.id);
    if (!ticket || ticket.user_id !== clientId) throw new Error("التذكرة غير موجودة");
    await ticketsRepo.markTicketMessagesRead(data.id, clientId);
    return { ok: true };
  });

export const getMyClientTicket = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => ticketIdSchema.parse(data))
  .handler(async ({ data }) => {
    const clientId = await requireClientId();
    const ticket = await ticketsRepo.getTicketById(data.id);
    if (!ticket || ticket.user_id !== clientId) throw new Error("التذكرة غير موجودة");
    const messages = await ticketsRepo.listTicketMessages(data.id);
    await ticketsRepo.markTicketMessagesRead(data.id, clientId);
    const refreshedTicket = await ticketsRepo.getTicketById(data.id);
    return { ticket: refreshedTicket ?? ticket, messages };
  });

const replySchema = ticketIdSchema.extend({ message: z.string().trim().min(1).max(5000) });

export const replyToMyClientTicket = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => replySchema.parse(data))
  .handler(async ({ data }) => {
    const clientId = await requireClientId();
    const appended = await appendClientTicketReply({ ticketId: data.id, clientId, message: data.message });
    if (!appended) throw new Error("التذكرة غير موجودة أو لا تملك صلاحية الرد عليها");
    return { ok: true };
  });

export const closeMyClientTicket = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => ticketIdSchema.parse(data))
  .handler(async ({ data }) => {
    const clientId = await requireClientId();
    const ticket = await ticketsRepo.getTicketById(data.id);
    if (!ticket || ticket.user_id !== clientId) throw new Error("التذكرة غير موجودة");
    await ticketsRepo.updateTicketStatus(data.id, "closed");
    return { ok: true };
  });
