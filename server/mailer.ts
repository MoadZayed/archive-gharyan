import { BRAND } from "../shared/brand";
/**
 * Brevo Transactional Email HTTP API client (HTTPS port 443).
 * Official documentation: POST https://api.brevo.com/v3/smtp/email
 * Required environment variables:
 *   - BREVO_API_KEY: Brevo API v3 key (sent via `api-key` header, NEVER logged)
 *   - MAIL_FROM: Verified sender address, e.g. `noreply@example.com` or `"GITA Platform" <noreply@example.com>`
 */

export const BREVO_TRANSACTIONAL_EMAIL_URL = "https://api.brevo.com/v3/smtp/email";
const DEFAULT_SENDER_NAME = BRAND.nameAr;

export interface ParsedSender {
  email: string;
  name: string;
}

export function parseMailFrom(rawMailFrom: string): ParsedSender {
  const trimmed = rawMailFrom.trim();
  const angleMatch = trimmed.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (angleMatch) {
    const rawName = angleMatch[1].trim().replace(/^["']|["']$/g, "").trim();
    return {
      name: rawName || DEFAULT_SENDER_NAME,
      email: angleMatch[2].trim(),
    };
  }
  return {
    name: DEFAULT_SENDER_NAME,
    email: trimmed,
  };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Sends a password reset email via Brevo Transactional Email HTTP API (HTTPS 443).
 */
export async function sendResetEmail(
  to: string,
  resetLink: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ success: true; messageId: string | null }> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const mailFrom = process.env.MAIL_FROM?.trim();

  if (!apiKey) {
    throw new Error("BREVO_API_KEY environment variable is not configured");
  }
  if (!mailFrom) {
    throw new Error("MAIL_FROM environment variable is not configured");
  }

  const sender = parseMailFrom(mailFrom);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.email)) {
    throw new Error("MAIL_FROM does not contain a valid sender email address");
  }

  const safeHref = escapeHtmlAttr(resetLink);
  const payload = {
    sender: {
      name: sender.name,
      email: sender.email,
    },
    to: [{ email: to.trim() }],
    subject: `استعادة كلمة المرور - ${BRAND.nameAr}`,
    textContent: `لقد طلبت استعادة كلمة المرور الخاصة بك.\n\nالرجاء الضغط على الرابط التالي لإعادة تعيين كلمة المرور:\n${resetLink}\n\nإذا لم تقم بهذا الطلب، يرجى تجاهل هذه الرسالة.\n\nالرابط صالح لمدة 15 دقيقة فقط.`,
    htmlContent: `
      <div dir="rtl" style="font-family: Arial, sans-serif; max-w-lg mx-auto p-6 bg-white rounded-lg shadow-sm border border-gray-100">
        <h2 style="color: #e91e63;">استعادة كلمة المرور</h2>
        <p style="font-size: 16px; color: #333;">لقد طلبت استعادة كلمة المرور الخاصة بك على ${BRAND.nameAr}.</p>
        <p style="font-size: 16px; color: #333;">الرجاء الضغط على الزر أدناه لإعادة تعيين كلمة المرور:</p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${safeHref}" style="background-color: #e91e63; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">
            إعادة تعيين كلمة المرور
          </a>
        </div>

        <p style="font-size: 14px; color: #666;">إذا لم يعمل الزر، يمكنك نسخ الرابط التالي ولصقه في متصفحك:</p>
        <p style="font-size: 12px; color: #999; word-break: break-all;">${safeHref}</p>

        <hr style="border: 0; border-top: 1px solid #eee; margin: 30px 0;" />
        <p style="font-size: 12px; color: #999;">هذا الرابط صالح لمدة 15 دقيقة فقط.<br/>إذا لم تقم بهذا الطلب، يمكنك تجاهل هذه الرسالة بأمان ولن يتم تغيير كلمة المرور الخاصة بك.</p>
      </div>
    `.trim(),
  };

  const response = await fetchImpl(BREVO_TRANSACTIONAL_EMAIL_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const errSnippet = await response
      .text()
      .then((t) => t.slice(0, 200))
      .catch(() => "");
    throw new Error(`Brevo API returned HTTP ${response.status}${errSnippet ? `: ${errSnippet}` : ""}`);
  }

  let messageId: string | null = null;
  try {
    const data = (await response.json()) as { messageId?: string };
    messageId = typeof data?.messageId === "string" ? data.messageId : null;
  } catch {
    // 201/202 with empty body is still a successful handoff
  }

  console.log("✅ [Mailer] Brevo password reset email queued (messageId=%s)", messageId ?? "n/a");
  return { success: true, messageId };
}
