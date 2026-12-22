import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { captcha } from "better-auth/plugins";
import { db, schema } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { isDisposableEmail } from "@/lib/disposable-email";

// Cloudflare Turnstile — verified server-side on these Better Auth endpoints.
// The client sends the token in the `x-captcha-response` header.
const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
if (!turnstileSecret && process.env.NODE_ENV === "production") {
  console.warn("[auth] TURNSTILE_SECRET_KEY is not set — captcha protection is DISABLED.");
}

export const auth = betterAuth({
  plugins: turnstileSecret
    ? [
        captcha({
          provider: "cloudflare-turnstile",
          secretKey: turnstileSecret,
          endpoints: [
            "/sign-up/email",
            "/sign-in/email",
            "/request-password-reset",
            "/send-verification-email",
          ],
        }),
      ]
    : [],
  hooks: {
    // Block throwaway-email sign-ups (bots can still verify these inboxes)
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return;
      const email = String((ctx.body as { email?: string } | undefined)?.email ?? "");
      if (isDisposableEmail(email)) {
        throw new APIError("BAD_REQUEST", {
          message: "Disposable email addresses are not allowed. Please use your work email.",
        });
      }
    }),
  },
  rateLimit: {
    // Per-IP limits (in-memory; Better Auth enables rate limiting in production by default)
    window: 60,
    max: 100,
    customRules: {
      "/sign-up/email":           { window: 3600, max: 5 },
      "/sign-in/email":           { window: 300,  max: 10 },
      "/request-password-reset":  { window: 3600, max: 5 },
      "/send-verification-email": { window: 3600, max: 5 },
    },
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    // Set to true in production once RESEND_API_KEY is configured
    requireEmailVerification: process.env.NODE_ENV === "production",
    sendResetPassword: async ({ user, url }) => {
      if (!process.env.RESEND_API_KEY) return;
      const { resend } = await import("@/lib/email/resend");
      await resend.sendPasswordReset(user.email, user.name, url);
    },
  },
  emailVerification: {
    sendOnSignUp: process.env.NODE_ENV === "production",
    sendVerificationEmail: async ({ user, url }) => {
      if (!process.env.RESEND_API_KEY) return;
      const { resend } = await import("@/lib/email/resend");
      // Append callbackURL so after token validation, better-auth redirects to
      // our status page which shows a success/failure message before login.
      const verificationUrl = new URL(url);
      verificationUrl.searchParams.set("callbackURL", "/email-verified");
      await resend.sendEmailVerification(user.email, user.name, verificationUrl.toString());
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          void logActivity({
            userId:  user.id,
            event:   "register",
            summary: "Account created",
            metadata: { email: user.email },
          });
        },
      },
    },
    session: {
      create: {
        after: async (session) => {
          void logActivity({
            userId:  session.userId,
            event:   "login",
            summary: "User logged in",
          });
        },
      },
    },
  },
  secret: process.env.BETTER_AUTH_SECRET ?? "build-time-placeholder-secret-do-not-use",
  baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  trustedOrigins: [
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    "https://cloudsourcehrm.us",
    "https://www.cloudsourcehrm.us",
    "https://cshrmus-production.up.railway.app",
  ],
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // 5 minutes
    },
  },
  user: {
    additionalFields: {
      companyName:                   { type: "string",  required: false },
      replyToEmail:                  { type: "string",  required: false },
      // SECURITY: privileged fields must be `input: false`. Without it, a client can send
      // e.g. { role: "admin", tier: "standard" } in the sign-up / update-user request body
      // and Better Auth will store it. These are only ever written server-side (admin
      // routes, Stripe verify/webhook, the one-time setup route) via direct DB updates.
      tier:                          { type: "string",  required: false, defaultValue: "free",   input: false },
      role:                          { type: "string",  required: false, defaultValue: "user",   input: false },
      status:                        { type: "string",  required: false, defaultValue: "active", input: false },
      stripeCustomerId:              { type: "string",  required: false, input: false },
      stripeSubscriptionId:          { type: "string",  required: false, input: false },
      chrmnexusSubscribed:           { type: "boolean", required: false, defaultValue: false,    input: false },
      chrmnexusStripeSubscriptionId: { type: "string",  required: false, input: false },
      operationMode:                 { type: "string",  required: false },
    },
  },
});

export type Auth = typeof auth;
