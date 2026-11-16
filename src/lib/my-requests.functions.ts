import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as requestsRepo from "./project-requests.repo";
import * as otpRepo from "./otp.repo";
import { sendResendEmail } from "./resend-send.server";

const emailSchema = z.string().trim().email().max(200).transform((value) => value.toLowerCase());
const sessionSchema = z.string().uuid();
const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_BLOCK_MINUTES = 15;
const OTP_SEND_WINDOW_MINUTES = 10;
const OTP_MAX_SENDS = 3;

export const requestMyRequestsOtp = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; sessionId: string }) =>
    z.object({ email: emailSchema, sessionId: sessionSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const email = data.email;
    const rows = await requestsRepo.searchRequestsByEmail(email);
    if (rows.length === 0) return { accepted: false, reason: "not_found" as const };

    if (await otpRepo.isBlocked(email)) return { accepted: false, reason: "blocked" as const };

    const sentSince = new Date(Date.now() - OTP_SEND_WINDOW_MINUTES * 60 * 1000).toISOString();
    const sentCount = await otpRepo.countCodesSentSince(email, sentSince);
    if (sentCount >= OTP_MAX_SENDS) return { accepted: false, reason: "rate_limited" as const };

    const code = String(Math.floor(100000 + Math.random() * 900000));
    await otpRepo.createCode(email, code, data.sessionId);
    await otpRepo.logCodeSent(email);
    await sendResendEmail({
      to: email,
      subject: "رمز التحقق لعرض طلباتك",
      html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8"><h2>رمز التحقق</h2><p>استخدم الرمز التالي لعرض طلباتك:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px">${code}</p><p>ينتهي الرمز خلال ${OTP_TTL_MINUTES} دقائق ويمكن استخدامه مرة واحدة فقط.</p></div>`,
    });

    return { accepted: true, reason: "sent" as const };
  });

export const verifyMyRequestsOtp = createServerFn({ method: "POST" })
  .inputValidator((d: { email: string; code: string; sessionId: string }) =>
    z.object({ email: emailSchema, code: z.string().regex(/^\d{6}$/), sessionId: sessionSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const otp = await otpRepo.findLatestByChat(data.sessionId);
    const now = Date.now();
    if (!otp || otp.email.toLowerCase() !== data.email || new Date(otp.expires_at).getTime() <= now) {
      return { valid: false, reason: "expired" as const, rows: [] };
    }
    if (await otpRepo.isBlocked(data.email)) return { valid: false, reason: "blocked" as const, rows: [] };

    if (otp.code !== data.code) {
      const attempts = await otpRepo.incrementAttempts(data.email);
      if (attempts >= OTP_MAX_ATTEMPTS) {
        await otpRepo.setBlockedUntil(
          data.email,
          new Date(now + OTP_BLOCK_MINUTES * 60 * 1000).toISOString(),
        );
        return { valid: false, reason: "blocked" as const, rows: [] };
      }
      return { valid: false, reason: "invalid" as const, rows: [] };
    }

    await otpRepo.deleteCode(data.email);
    const rows = await requestsRepo.searchRequestsByEmail(data.email);
    return {
      valid: true,
      reason: "verified" as const,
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
