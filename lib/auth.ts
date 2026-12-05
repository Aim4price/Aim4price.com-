import { ensureAccountProfileColumns } from "./account-profile";
import { registerFreeSharingAccount } from './sharing-foundation';
import { ensureBusinessWorkspace } from './business-workspaces';
import { getSiteOrigin, publicVerificationUrl } from './email';
import { buildAccessEmail } from './access-email';
import { signupTerms,queueSignupInvoice, type SignupBilling } from "./billing";
import { betterAuth } from "better-auth";
import { accountPasswordReset } from "./account-password-reset";
import { APIError } from "better-auth/api";
import { isAim4priceAdminEmail } from "./account-constants";
import {
  sendAim4priceEmail,
  buildAim4priceResetPasswordUrl,
  sendAim4priceResetPasswordEmail,
} from "./email";
import { deleteUserWorkspaceData } from "./account-deletion";
import { createInitialAccountProfile } from "./account-profile";
import { recordAdminUsageEventSafely } from "./admin-usage-events";
import { getDb } from "./db";
import {
  readSignupWorkspaceField,
  type SignupWorkspaceField,
} from "./signup-workspace-context";

function readSignupField(
  context: unknown,
  fieldName: SignupWorkspaceField,
): unknown {
  if (!context || typeof context !== "object") {
    return readSignupWorkspaceField(fieldName);
  }

  if (fieldName === "accountType" && readSignupWorkspaceField(fieldName) != null) return readSignupWorkspaceField(fieldName);

  const body = (context as { body?: unknown }).body;

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return readSignupWorkspaceField(fieldName);
  }

  const value = (body as Record<string, unknown>)[fieldName];

  return value ?? readSignupWorkspaceField(fieldName);
}

function normalizeTrustedOrigin(value: string): string | null {
  const trimmed = value.trim().replace(/\/+$/, "");

  if (!trimmed) {
    return null;
  }

  if (trimmed.includes("*")) {
    return trimmed;
  }

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    return new URL(withProtocol).origin;
  } catch {
    return null;
  }
}

function readAuthBaseUrl(): string {
  const normalized = normalizeTrustedOrigin(
    process.env.BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.RAILWAY_PUBLIC_DOMAIN ||
      "",
  );

  if (normalized) {
    return normalized;
  }

  return process.env.NODE_ENV === "production"
    ? "https://www.atasset.co.za"
    : "http://localhost:3000";
}

function readTrustedOrigins(authBaseUrl: string): string[] {
  const configuredOrigins = [
    authBaseUrl,
    process.env.BETTER_AUTH_TRUSTED_ORIGINS,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.BETTER_AUTH_URL,
    process.env.RAILWAY_PUBLIC_DOMAIN,
  ]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => value.split(","))
    .map(normalizeTrustedOrigin)
    .filter((value): value is string => Boolean(value));

  return Array.from(
    new Set([
      ...configuredOrigins,
      "https://aim4price.com",
      "https://www.aim4price.com",
      "https://www.atasset.co.za",
      "http://localhost:3000",
      "http://localhost:3001",
    ]),
  );
}

function assertAuthUserCanBeDeleted(user: { email?: string | null }): void {
  if (isAim4priceAdminEmail(user.email)) {
    throw new APIError("FORBIDDEN", { message: "The atASSET admin account cannot be deleted." });
  }
}

const authBaseUrl = readAuthBaseUrl();

function createAuth() {
  return betterAuth({
  database: getDb(),
  baseURL: authBaseUrl,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: readTrustedOrigins(authBaseUrl),
  plugins: [accountPasswordReset(async (email, code) => {
    const instructions = "Enter this code in atASSET within 10 minutes to confirm your new password.";
    await sendAim4priceEmail({
      to: email,
      subject: "Confirm your atASSET password reset",
      text: instructions + "\n\n" + code,
      html: `<p>${instructions}</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${code}</p>`,
    });
  })],
  emailAndPassword: {
    enabled: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url, token }) => {
      const resetUrl = buildAim4priceResetPasswordUrl(token, url);

      const { captureSetupLink } = await import("./admin-setup-invitation");
      if (captureSetupLink(user.email, resetUrl)) return;
      await sendAim4priceResetPasswordEmail({
        to: user.email,
        name: user.name,
        resetUrl,
      });

      await recordAdminUsageEventSafely({
        userId: typeof user.id === "string" ? user.id : null,
        eventType: "password_reset_clicked",
        eventSource: "auth-password-reset",
      });
    },
  },
  emailVerification: {
    sendOnSignUp: false,
    afterEmailVerification: async user => {
      await ensureAccountProfileColumns();
      await getDb().query("update account_profiles set owner_trial_ends_at=now()+owner_trial_days*interval '1 day' where user_id=$1 and account_type='owner' and owner_trial_requested and owner_trial_ends_at is null and account_status='pending_payment'",[user.id]);
    },
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url, token }) => {
      const emailChange = Boolean(JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).updateTo);
      await sendAim4priceEmail({
        to: user.email,
        ...buildAccessEmail({ url: emailChange ? url : publicVerificationUrl(url), origin: getSiteOrigin(), emailChange }),
      });
    },
  },
  databaseHooks: {
    user: {
      delete: {
        before: async (user) => {
          assertAuthUserCanBeDeleted(user);
        },
      },
      create: {
        after: async (user, context) => {
          const terms=readSignupWorkspaceField('signupTerms') as {trial_days:number;monthly_credits:number;referral_credits:number}|null;
          try {
            await createInitialAccountProfile(
              {
                id: user.id,
                name: typeof user.name === "string" ? user.name : null,
                email: typeof user.email === "string" ? user.email : null,
              },
              {
                accountType: readSignupField(context, "accountType"),
                trialDays:terms?.trial_days,
                ownerTrial: readSignupWorkspaceField("accountAccess") === "trial",
                businessName: readSignupField(context, "businessName"),
                accountSubtype: readSignupField(context, "accountSubtype"),
                introducedByOption: readSignupField(
                  context,
                  "introducedByOption",
                ),
                introducedByName: readSignupField(context, "introducedByName"),
                province: readSignupField(context, "province"),
                townCity: readSignupField(context, "townCity"),
                partnerDirectoryEnabled: readSignupField(
                  context,
                  "partnerDirectoryEnabled",
                ),
                phone: readSignupField(context, "phone"),
              },
            );
          } catch (error) {
            if (readSignupWorkspaceField("accountType") != null) throw error;
            console.error(
              "Failed to create initial atASSET account profile",
              error,
            );
          }
          if (readSignupField(context, "accountType") === "business") await registerFreeSharingAccount(user.id);
          if (readSignupField(context, "accountType") === "business") {
            await ensureBusinessWorkspace(user.id);
            const {ensureCreditSchema}=await import("./business-credits");
            await ensureCreditSchema();
            const allowances=terms??await signupTerms();
            await getDb().query('update business_workspaces set enforce_credits=true,monthly_allowance=$2,referral_reward=$3 where owner_user_id=$1',[user.id,allowances.monthly_credits,allowances.referral_credits]);
          }
          const invite=readSignupWorkspaceField("ownerInvite");
          if (readSignupWorkspaceField("accountType")==="owner" && typeof invite==="string") {
            const {registerOwnerReferral}=await import("./owner-referrals");
            await registerOwnerReferral(user.id,invite);
          }
          const billing = readSignupWorkspaceField("billingSignup") as SignupBilling | null;
          if (billing) await queueSignupInvoice(user.id, billing);

        },
      },
    },
  },
  user: {
    changeEmail: {
      enabled: true,
      updateEmailWithoutVerification: false,
      sendChangeEmailConfirmation: async ({ user, url }) => {
        await sendAim4priceEmail({ to: user.email, ...buildAccessEmail({ url, origin: getSiteOrigin(), emailChange: true }) });
      },
    },
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        assertAuthUserCanBeDeleted(user);
        await deleteUserWorkspaceData(user.id);
      },
    },
  },
});
}

// Route discovery during a production build must not initialise the database.
// The first real auth operation still requires valid runtime credentials.
type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;
function getAuth(): Auth {
  return instance ??= createAuth();
}
export const auth: Auth = new Proxy({} as Auth, {
  get(_target, property) {
    const current = getAuth();
    return Reflect.get(current, property, current);
  },
  has(_target, property) {
    return Reflect.has(getAuth(), property);
  },
});
