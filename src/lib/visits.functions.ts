import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { insertVisit, getVisitStats } from "./visits.repo";
import { requireAdmin } from "./auth-middleware.server";

export const trackVisit = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ projectId: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data }) => {
    try {
      await insertVisit(data.projectId);
    } catch (e) {
      console.error("[visits] track failed", e);
    }
    return { ok: true };
  });

export const getVisits = createServerFn({ method: "GET" })
  .middleware([requireAdmin])
  .handler(async () => {
    try {
      return await getVisitStats();
    } catch (e) {
      console.error("[visits] stats failed", e);
      return { today: 0, week: 0, month: 0, total: 0, daily: [] };
    }
  });
