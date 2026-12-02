import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";

export function accountPasswordReset(sendCode: (email: string, code: string) => Promise<void>) {
  const otp = emailOTP({
    storeOTP: "hashed",
    expiresIn: 600,
    async sendVerificationOTP({ email, otp }) {
      await sendCode(email, otp);
    },
  });
  const { requestPasswordResetEmailOTP, resetPasswordEmailOTP } = otp.endpoints;
  const paths = [requestPasswordResetEmailOTP.path, resetPasswordEmailOTP.path];

  return {
    id: "account-password-reset",
    endpoints: { requestPasswordResetEmailOTP, resetPasswordEmailOTP },
    rateLimit: otp.rateLimit,
    hooks: {
      before: [{
        matcher: (ctx) => paths.some(path => path === ctx.path),
        handler: createAuthMiddleware(async ctx => {
          const session = await getSessionFromCtx(ctx, { disableCookieCache: true });
          if (!session) throw new APIError("UNAUTHORIZED", { message: "Sign in to reset your password." });
          if (ctx.body?.email !== session.user.email) {
            throw new APIError("FORBIDDEN", { message: "Use your signed-in account to reset its password." });
          }
        }),
      }],
    },
  } satisfies BetterAuthPlugin;
}
