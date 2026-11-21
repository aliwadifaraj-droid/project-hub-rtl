import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAdmin } from "./auth-middleware.server";
import { deleteUser as deleteUserRow, findUserByEmail } from "./users.repo";
import { db, rowsToObjects } from "./db";
import * as clientRepo from "./client.repo";
import * as clientsRepo from "./clients.repo";
import * as blockedRepo from "./blocked.repo";

type ClientReference = {
  column: string;
  value: string;
  caseInsensitive?: boolean;
};

async function tableExists(table: string): Promise<boolean> {
  const result = await db.execute(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1",
    [table],
  );
  return rowsToObjects(result).length > 0;
}

async function tableColumns(table: string): Promise<Set<string>> {
  return new Set(
    rowsToObjects<{ name: string }>(await db.execute(`PRAGMA table_info(${table})`)).map((row) => String(row.name)),
  );
}

async function deleteRows(table: string, references: ClientReference[]): Promise<void> {
  if (!(await tableExists(table))) return;
  const columns = await tableColumns(table);
  const matching = references.filter((reference) => columns.has(reference.column));
  if (!matching.length) return;
  await db.execute(
    `DELETE FROM ${table} WHERE ${matching
      .map((reference) => reference.caseInsensitive ? `LOWER(${reference.column}) = LOWER(?)` : `${reference.column} = ?`)
      .join(" OR ")}`,
    matching.map((reference) => reference.value),
  );
}

async function deleteClientRelatedRecords(userIds: string[], email: string): Promise<void> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const clientEmail = email.trim();
  const userReferences = (column: string): ClientReference[] =>
    ids.map((value) => ({ column, value }));

  await deleteRows("user_push_subscriptions", userReferences("user_id"));
  await deleteRows("push_subscriptions", userReferences("user_id"));
  await deleteRows("password_reset_tokens", userReferences("user_id"));
  await deleteRows("notifications", [
    ...userReferences("user_id"),
    { column: "email", value: clientEmail, caseInsensitive: true },
  ]);
  await deleteRows("project_requests", [{ column: "email", value: clientEmail, caseInsensitive: true }]);
  await deleteRows("offers", [{ column: "email", value: clientEmail, caseInsensitive: true }]);
  await deleteRows("vip_subscribers", [
    ...userReferences("user_id"),
    { column: "email", value: clientEmail, caseInsensitive: true },
  ]);
  await deleteRows("meetings", [{ column: "client_email", value: clientEmail, caseInsensitive: true }]);
  await deleteRows("messages", [
    ...userReferences("from_user"),
    ...userReferences("to_user"),
  ]);

  if (ids.length > 0 && (await tableExists("support_chats")) && (await tableExists("support_messages"))) {
    const placeholders = ids.map(() => "?").join(", ");
    await db.execute(
      `DELETE FROM support_messages
       WHERE chat_id IN (SELECT id FROM support_chats WHERE user_id IN (${placeholders}))`,
      ids,
    );
  }
  await deleteRows("support_chats", userReferences("user_id"));

  if (ids.length > 0 && (await tableExists("tickets")) && (await tableExists("ticket_messages"))) {
    const placeholders = ids.map(() => "?").join(", ");
    await db.execute(
      `DELETE FROM ticket_messages
       WHERE ticket_id IN (SELECT id FROM tickets WHERE user_id IN (${placeholders}))`,
      ids,
    );
  }
  await deleteRows("tickets", userReferences("user_id"));

  if (ids.length > 0 && (await tableExists("approval_tokens"))) {
    const tokenColumns = await tableColumns("approval_tokens");
    const clientColumns = ["user_id", "client_id"].filter((column) => tokenColumns.has(column));
    if (clientColumns.length > 0) {
      const tokenWhere = clientColumns
        .flatMap((column) => ids.map(() => `${column} = ?`))
        .join(" OR ");
      const tokenArgs = clientColumns.flatMap(() => ids);
      if (await tableExists("approval_installments")) {
        await db.execute(
          `DELETE FROM approval_installments
           WHERE token_id IN (SELECT id FROM approval_tokens WHERE ${tokenWhere})`,
          tokenArgs,
        );
      }
      if (await tableExists("approval_receipts")) {
        const receiptColumns = await tableColumns("approval_receipts");
        const tokenColumn = receiptColumns.has("token_id") ? "token_id" : receiptColumns.has("approval_token_id") ? "approval_token_id" : null;
        if (tokenColumn) {
          await db.execute(
            `DELETE FROM approval_receipts
             WHERE ${tokenColumn} IN (SELECT id FROM approval_tokens WHERE ${tokenWhere})`,
            tokenArgs,
          );
        }
      }
      await db.execute(`DELETE FROM approval_tokens WHERE ${tokenWhere}`, tokenArgs);
    }
  }
}

export const adminDeleteClient = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((d: { email: string }) =>
    z.object({ email: z.string().trim().email() }).parse(d))
  .handler(async ({ data }) => {
    const profile = await clientRepo.getClientProfileByEmail(data.email);
    const client = await clientsRepo.findClientByEmail(data.email);
    const legacyUser = await findUserByEmail(data.email);
    const profileUserId = profile?.user_id ?? null;
    const userIds = [profileUserId, client?.id ?? null, legacyUser?.id ?? null].filter(
      (id): id is string => Boolean(id),
    );

    await clientRepo.deleteClientProfileByEmail(data.email);
    await clientsRepo.deleteClientByEmail(data.email);
    if (profileUserId) await deleteUserRow(profileUserId);
    if (legacyUser && legacyUser.id !== profileUserId) await deleteUserRow(legacyUser.id);

    try {
      await blockedRepo.removeBlockedUser({ email: data.email });
      await deleteClientRelatedRecords(userIds, data.email);
    } catch (error) {
      console.error("[adminDeleteClient] related record cleanup failed", error);
    }

    return { ok: true as const };
  });

export const adminToggleClientPush = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((d: { email: string; push_enabled: boolean }) =>
    z.object({ email: z.string().trim().email(), push_enabled: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    await clientRepo.updateClientPushByEmail(data.email, data.push_enabled);
    return { ok: true as const, push_enabled: data.push_enabled };
  });

export const adminToggleAllClientsPush = createServerFn({ method: "POST" })
  .middleware([requireAdmin])
  .inputValidator((d: { push_enabled: boolean }) =>
    z.object({ push_enabled: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    await clientRepo.updateAllClientsPush(data.push_enabled);
    return { ok: true as const, push_enabled: data.push_enabled };
  });
