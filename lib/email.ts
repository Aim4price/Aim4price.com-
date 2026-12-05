import {randomUUID} from 'node:crypto';
import {recordSharingUsage} from './sharing-foundation';
import { sharedEnquiryReturnTo } from './external-share-permissions';
import { AIM4PRICE_EMAIL_FONT_STACK, AIM4PRICE_EMAIL_LOGO_PATH, buildEmailBrandHeader } from './email-brand';

type SendAim4priceEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  idempotencyKey?: string;
  usage?: {accountId:string;actorId:string;eventKey:string};
};

function readEnv(name: string): string {
  return (process.env[name] ?? "").trim();
}

export function getSiteOrigin(): string {
  const explicit =
    readEnv("BETTER_AUTH_URL") ||
    readEnv("NEXT_PUBLIC_SITE_URL") ||
    readEnv("RAILWAY_PUBLIC_DOMAIN") ||
    readEnv("VERCEL_URL");

  if (!explicit) {
    return process.env.NODE_ENV === "production"
      ? "https://aim4price.com"
      : "http://localhost:3000";
  }

  const withProtocol = /^https?:\/\//i.test(explicit)
    ? explicit
    : `https://${explicit}`;

  try {
    const parsed = new URL(withProtocol);
    return parsed.origin;
  } catch {
    return process.env.NODE_ENV === "production"
      ? "https://aim4price.com"
      : "http://localhost:3000";
  }
}

function getPublicAssetUrl(path: string): string {
  return new URL(path, getSiteOrigin()).toString();
}

export function getResetPasswordRedirectUrl(): string {
  return `${getSiteOrigin()}/reset-password`;
}

export function buildAim4priceResetPasswordUrl(
  token: string | null | undefined,
  fallbackUrl?: string,
): string {
  const cleanedToken = typeof token === "string" ? token.trim() : "";

  if (!cleanedToken) {
    return fallbackUrl || getResetPasswordRedirectUrl();
  }

  const resetUrl = new URL(getResetPasswordRedirectUrl());
  resetUrl.searchParams.set("token", cleanedToken);
  // Better Auth nests the original redirect in callbackURL. Retain only a valid enquiry path.
  try {
    const source = new URL(fallbackUrl || '', getSiteOrigin());
    const callback = new URL(source.searchParams.get('callbackURL') || source.toString(), getSiteOrigin());
    const returnTo = sharedEnquiryReturnTo(callback.searchParams.get('returnTo'));
    if (returnTo) resetUrl.searchParams.set('returnTo', returnTo);
  } catch { /* Invalid callback context cannot affect the reset destination. */ }
  return resetUrl.toString();
}

function getEmailFromAddress(): string {
  const fromAddress = readEnv("AIM4PRICE_RESET_EMAIL_FROM") || readEnv("AIM4PRICE_EMAIL_FROM") || "atASSET <reset@aim4price.com>";
  return fromAddress.replace(/^Aim4price(?:\.com)?(?=\s*<)/i, "atASSET");
}

function getEmailReplyTo(): string {
  return (
    readEnv("AIM4PRICE_RESET_EMAIL_REPLY_TO") ||
    readEnv("AIM4PRICE_EMAIL_REPLY_TO") ||
    "aim4price@gmail.com"
  );
}

export async function sendAim4priceEmail(
  input: SendAim4priceEmailInput,
): Promise<void> {
  const apiKey = readEnv("RESEND_API_KEY");

  if (!apiKey) {
    const message = "RESEND_API_KEY is not set. atASSET email was not sent.";

    if (process.env.NODE_ENV === "production") {
      throw new Error(message);
    }

    console.warn(message, {
      to: input.to,
      subject: input.subject,
    });
    return;
  }

  const attemptKey=input.usage?`${input.usage.eventKey}:${randomUUID()}`:'';
  const meter=async(metric:'email_attempt'|'email_accepted'|'email_failed')=>{
    if(input.usage)await recordSharingUsage({...input.usage,metric,eventKey:attemptKey});
  };
  await meter('email_attempt');
  try {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(input.idempotencyKey ? {"Idempotency-Key":input.idempotencyKey} : {}),
    },
    body: JSON.stringify({
      from: getEmailFromAddress(),
      to: [input.to],
      reply_to: input.replyTo || getEmailReplyTo(),
      subject: input.subject,
      html: input.html,
      text: input.text,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Resend email failed with status ${response.status}${errorText ? `: ${errorText}` : ""}`,
    );
  }
  } catch(error) { await meter('email_failed').catch(e=>console.error('Email failure metering failed',e)); throw error; }
  await meter('email_accepted').catch(error=>console.error('Email acceptance metering failed',error));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeTextValue(value: string | null | undefined): string {
  return value?.trim().replace(/\s+/g, " ") || "";
}

export function buildAim4priceResetPasswordEmail(input: {
  to: string;
  name?: string | null;
  resetUrl: string;
  setup?: boolean;
}) {
  const displayName = normalizeTextValue(input.name) || "there";
  const safeName = escapeHtml(displayName);
  const safeUrl = escapeHtml(input.resetUrl);
  const logoUrl = getPublicAssetUrl(AIM4PRICE_EMAIL_LOGO_PATH);
  const subject = input.setup ? "Set up your atASSET password" : "Reset your atASSET password";
  const action = input.setup ? "Set your password" : "Reset password";
  const introduction = input.setup ? "Your administrator created your atASSET account. Choose your password to sign in." : "Choose a new password for your atASSET account";
  const safety = input.setup ? "Keep your setup link private." : "Keep this link private. Only use it if you requested a password reset.";
  const text = [
    `Hi ${displayName},`,
    "",
    input.setup ? introduction : introduction + " using the link below.",
    "",
    action + ":",
    input.resetUrl,
    "",
    input.setup ? "If you were not expecting an account, you can ignore this invitation." : "Didn't request this? You can ignore this email. Your password will stay the same.",
    safety,
    "",
    "atASSET",
    "Asset Intelligence & Management",
  ].join("\n");

  // Inline styles and presentation tables remain usable when email clients
  // remove the head styles. The fixed Outlook wrapper supplies max-width support.
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="x-apple-disable-message-reformatting" />
    <meta name="color-scheme" content="light" />
    <meta name="supported-color-schemes" content="light" />
    <title>${subject}</title>
    <style>
      @media only screen and (max-width: 620px) {
        .email-shell { padding: 16px 12px !important; }
        .email-brand { padding: 24px !important; }
        .email-body { padding: 28px 24px !important; }
        .email-title { font-size: 25px !important; }
        .email-button { width: 100% !important; }
        .email-button a { display: block !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#f2f6f3;color:#173c32;font-family:${AIM4PRICE_EMAIL_FONT_STACK};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="display:none;max-height:0;max-width:0;opacity:0;overflow:hidden;font-size:1px;line-height:1px;mso-hide:all;">${input.setup ? "Your atASSET account is ready for password setup." : "Your link to choose a new atASSET password. Didn’t request it? You can ignore this email."}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f2f6f3" style="width:100%;border-collapse:collapse;">
      <tr>
        <td align="center" class="email-shell" style="padding:28px 12px;">
          <!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="email-card" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background:#ffffff;border:1px solid #d7e5dc;border-radius:12px;">
            ${buildEmailBrandHeader(logoUrl)}
            <tr>
              <td class="email-body" style="padding:30px;background:#ffffff;border-radius:0 0 12px 12px;font-family:${AIM4PRICE_EMAIL_FONT_STACK};">
                <h1 class="email-title" style="margin:0 0 22px;color:#173c32;font-family:${AIM4PRICE_EMAIL_FONT_STACK};font-size:25px;line-height:1.3;font-weight:700;letter-spacing:-0.8px;">${input.setup ? action : "Reset your password"}</h1>
                <p style="margin:0 0 10px;color:#173c32;font-size:15px;line-height:1.6;overflow-wrap:anywhere;">Hi ${safeName},</p>
                <p style="margin:0;color:#64786f;font-size:15px;line-height:1.6;">${input.setup ? introduction : introduction + " using the button below."}</p>
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" class="email-button" style="border-collapse:separate;margin:24px 0;">
                  <tr>
                    <td align="center" bgcolor="#1a654d" style="background:#1a654d;border:1px solid #1a654d;border-radius:6px;mso-padding-alt:15px 24px;">
                      <a href="${safeUrl}" style="display:inline-block;padding:15px 24px;color:#ffffff;background:#1a654d;border-radius:6px;font-family:${AIM4PRICE_EMAIL_FONT_STACK};font-size:14px;line-height:20px;font-weight:700;text-align:center;text-decoration:none;mso-padding-alt:0;">${action}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;color:#64786f;font-size:13px;line-height:1.6;">If the button doesn’t work, copy this link into your browser:</p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;table-layout:fixed;border-collapse:collapse;">
                  <tr>
                    <td style="padding:0 0 24px;word-break:break-all;overflow-wrap:anywhere;">
                      <a href="${safeUrl}" style="color:#1a654d;font-family:${AIM4PRICE_EMAIL_FONT_STACK};font-size:12px;line-height:1.6;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">${safeUrl}</a>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:20px 0 0;border-top:1px solid #e2ebe5;">
                      <p style="margin:0 0 8px;color:#64786f;font-size:13px;line-height:1.6;">${input.setup ? "If you were not expecting an account, you can ignore this invitation." : "Didn’t request this? You can ignore this email. Your password will stay the same."}</p>
                      <p style="margin:0;color:#64786f;font-size:12px;line-height:1.6;">${safety}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
          <p style="margin:18px 0 0;color:#64786f;font-family:${AIM4PRICE_EMAIL_FONT_STACK};font-size:12px;line-height:1.6;">atASSET · Asset Intelligence &amp; Management</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

export async function sendAim4priceResetPasswordEmail(input: {to:string;name?:string|null;resetUrl:string;setup?:boolean}): Promise<void> {
  await sendAim4priceEmail({to:input.to,...buildAim4priceResetPasswordEmail(input)});
}
