import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as requestsRepo from "./project-requests.repo";
import { createOtp, verifyOtp } from "./my-requests-otp.repo";
import { sendResendEmail } from "./resend-send.server";

const emailSchema = z.string().trim().email().max(200).transform((value) => value.toLowerCase());

export const requestMyRequestsOtp = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string }) => z.object({ email: emailSchema }).parse(d))
  .handler(async ({ data }) => {
    const email = data.email;
    const rows = await requestsRepo.searchRequestsByEmail(email);
    const otp = await createOtp(email);

    if (rows.length > 0 && otp.code) {
      await sendResendEmail({
        to: email,
        subject: "رمز التحقق لعرض طلباتك",
        html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8"><h2>رمز التحقق</h2><p>استخدم الرمز التالي لعرض طلباتك:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px">${otp.code}</p><p>ينتهي الرمز خلال 10 دقائق ويمكن استخدامه مرة واحدة فقط.</p></div>`,
      });
    }

    return { accepted: true };
  });

export const verifyMyRequestsOtp = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; code: string }) =>
    z.object({ email: emailSchema, code: z.string().regex(/^\d{6}$/) }).parse(d),
  )
  .handler(async ({ data }) => {
    const valid = await verifyOtp(data.email, data.code);
    if (!valid) return { valid: false, rows: [] };

    const rows = await requestsRepo.searchRequestsByEmail(data.email);
    return {
      valid: true,
      rows: rows.map((row) => ({
        id: row.id,
        company_name: row.company_name,
        facility_location: row.facility_location,
        status: row.status,
        created_at: row.created_at,
        project_name: row.project_name,
      })),
    };
  });
