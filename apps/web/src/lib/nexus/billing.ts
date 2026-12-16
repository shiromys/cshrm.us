/**
 * Application Nexus: billing, read only (spec section 5).
 * Data comes live from Stripe, by the member's Stripe customer id.
 * Never returned: card numbers, expiry, last four digits, brand, bank details, addresses, tokens.
 * Only the TYPE of payment method (card, bank_transfer, wallet, other) is shown.
 */
import type Stripe from "stripe";
import { stripe, STRIPE_PRICES } from "@/lib/stripe";
import type { User } from "@/lib/db";
import { appUrl } from "./manifest";

export function stripeConfigured(): boolean {
  const k = process.env.STRIPE_SECRET_KEY;
  return Boolean(k && k !== "placeholder" && k !== "sk_placeholder");
}

const ZERO_DECIMAL = new Set(["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf"]);

/** Stripe amounts are in the smallest unit. Spec wants a decimal string like "29.00". */
export function money(minor: number, currency: string): string {
  return ZERO_DECIMAL.has(currency.toLowerCase())
    ? String(Math.round(minor))
    : (minor / 100).toFixed(2);
}

/** j***@gmail.com */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [name, domain] = email.split("@");
  if (!name || !domain) return null;
  return `${name[0]}***@${domain}`;
}

const iso = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toISOString() : null);

function methodType(t: string | null | undefined): "card" | "bank_transfer" | "wallet" | "other" | null {
  if (!t) return null;
  if (t === "card" || t === "card_present") return "card";
  if (["us_bank_account", "sepa_debit", "ach_debit", "ach_credit_transfer", "bacs_debit", "au_becs_debit", "customer_balance", "acss_debit"].includes(t)) return "bank_transfer";
  if (["link", "cashapp", "paypal", "amazon_pay", "alipay", "wechat_pay", "apple_pay", "google_pay"].includes(t)) return "wallet";
  return "other";
}

function failureReason(code: string | null | undefined) {
  switch (code) {
    case "card_declined": return "card_declined";
    case "insufficient_funds": return "insufficient_funds";
    case "expired_card": return "expired_card";
    case "authentication_required":
    case "authentication_not_handled": return "authentication_failed";
    default: return "other";
  }
}

export interface StripeData {
  subs: Stripe.Subscription[];
  invoices: Stripe.Invoice[];
  charges: Stripe.Charge[];
}

export async function loadStripeData(customerId: string): Promise<StripeData> {
  const [subs, invoices, charges] = await Promise.all([
    stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20, expand: ["data.items.data.price.product"] }),
    stripe.invoices.list({ customer: customerId, limit: 50 }),
    stripe.charges.list({ customer: customerId, limit: 100 }),
  ]);
  return { subs: subs.data, invoices: invoices.data, charges: charges.data };
}

function productName(p: Stripe.Price["product"] | undefined): string {
  if (!p) return "Subscription";
  if (typeof p === "string") return "Subscription";
  return ("name" in p && p.name) ? String(p.name).slice(0, 120) : "Subscription";
}

const PLAN_NAMES: Record<User["tier"], string> = { free: "Free", standard: "Standard" };

function subStatus(s: Stripe.Subscription["status"]): "active" | "trialing" | "past_due" | "cancelled" {
  if (s === "active") return "active";
  if (s === "trialing") return "trialing";
  if (s === "past_due" || s === "unpaid" || s === "incomplete") return "past_due";
  return "cancelled";
}

function itemStatus(s: Stripe.Subscription["status"]): "active" | "expired" | "pending" | "past_due" {
  if (s === "active" || s === "trialing") return "active";
  if (s === "past_due" || s === "unpaid") return "past_due";
  if (s === "incomplete") return "pending";
  return "expired";
}

const periodOf = (p: Stripe.Price | undefined) =>
  p?.recurring?.interval === "month" ? "monthly" : p?.recurring?.interval === "year" ? "yearly" : p ? "one_time" : "none";

export function buildSummary(user: User, data: StripeData | null) {
  const base = {
    user_id: user.id,
    plan: PLAN_NAMES[user.tier] ?? user.tier,
    plan_status: "none" as string,
    billing_period: "none" as string,
    next_renewal_at: null as string | null,
    current_period_end: null as string | null,
    amount_due: "0.00",
    currency: "usd",
    payment_method_type: "none" as string,
    items: [] as Record<string, unknown>[],
    last_payment_at: null as string | null,
    total_paid: "0.00",
    billing_admin_url: `${appUrl()}/admin/billing`,
  };
  if (!data) return base;

  const subs = [...data.subs].sort((a, b) => b.created - a.created);
  const main = subs.find((s) => s.id === user.stripeSubscriptionId)
    ?? subs.find((s) => s.status === "active" || s.status === "trialing")
    ?? subs[0];

  if (main) {
    const price = main.items.data[0]?.price;
    base.plan_status = subStatus(main.status);
    base.billing_period = periodOf(price);
    base.currency = (main.currency ?? "usd").toLowerCase();
    base.current_period_end = iso(main.current_period_end);
    base.next_renewal_at = main.status === "active" || main.status === "trialing"
      ? (main.cancel_at_period_end ? null : iso(main.current_period_end))
      : null;
  }

  base.items = subs.slice(0, 10).flatMap((s) =>
    s.items.data.map((it) => {
      const price = it.price;
      const cur = (price?.currency ?? s.currency ?? "usd").toLowerCase();
      return {
        name: productName(price?.product),
        type: price?.id && price.id === STRIPE_PRICES.CHRMNEXUS ? "addon" : "plan",
        status: itemStatus(s.status),
        price: money((price?.unit_amount ?? 0) * (it.quantity ?? 1), cur),
        currency: cur,
        period: periodOf(price),
        purchased_at: iso(s.start_date ?? s.created),
        expires_at: s.status === "canceled" ? iso(s.ended_at) : s.cancel_at_period_end ? iso(s.current_period_end) : null,
      };
    }),
  );

  const open = data.invoices.filter((i) => i.status === "open");
  if (open.length) {
    base.currency = open[0].currency.toLowerCase();
    base.amount_due = money(open.reduce((n, i) => n + i.amount_remaining, 0), base.currency);
  }

  const paid = data.charges.filter((c) => c.status === "succeeded" && c.paid).sort((a, b) => b.created - a.created);
  if (paid.length) {
    base.last_payment_at = iso(paid[0].created);
    base.payment_method_type = methodType(paid[0].payment_method_details?.type) ?? "none";
    const cur = paid[0].currency.toLowerCase();
    base.total_paid = money(
      paid.filter((c) => c.currency.toLowerCase() === cur).reduce((n, c) => n + (c.amount - c.amount_refunded), 0),
      cur,
    );
  }
  return base;
}

export type BillingEvent = {
  id: string; type: string; occurred_at: string; amount: string; currency: string; status: string;
  invoice_number: string | null; description: string; failure_reason: string | null;
  item_name: string | null; item_type: string | null; payment_method_type: string | null;
  document_number: string | null; receipt_status: string; receipt_sent_at: string | null;
  invoice_sent_at: string | null; sent_to: string | null;
};

export const BILLING_EVENT_TYPES = ["invoice_created", "payment_succeeded", "payment_failed", "refunded", "plan_changed", "subscription_cancelled"];

function lineInfo(inv: Stripe.Invoice | null) {
  const line = inv?.lines?.data?.[0];
  const text = line?.description ? line.description.slice(0, 120) : null;
  const type = line?.price?.id && line.price.id === STRIPE_PRICES.CHRMNEXUS ? "addon" : text ? "plan" : null;
  return { text, type };
}

export function buildEvents(data: StripeData): BillingEvent[] {
  const events: BillingEvent[] = [];
  const invById = new Map(data.invoices.map((i) => [i.id, i]));

  for (const inv of data.invoices) {
    if (inv.status === "draft" || inv.status === "void") continue;
    const cur = inv.currency.toLowerCase();
    const li = lineInfo(inv);
    events.push({
      id: inv.id, type: "invoice_created", occurred_at: iso(inv.created)!,
      amount: money(inv.amount_due, cur), currency: cur,
      status: inv.status === "paid" ? "paid" : inv.status === "uncollectible" ? "failed" : "open",
      invoice_number: inv.number ?? null,
      description: li.text ?? "Invoice",
      failure_reason: null, item_name: li.text, item_type: li.type,
      payment_method_type: null, document_number: null,
      receipt_status: "not_applicable", receipt_sent_at: null, invoice_sent_at: null, sent_to: null,
    });
  }

  for (const ch of data.charges) {
    const cur = ch.currency.toLowerCase();
    const invId = typeof ch.invoice === "string" ? ch.invoice : ch.invoice?.id ?? null;
    const inv = invId ? invById.get(invId) ?? null : null;
    const li = lineInfo(inv);
    const common = {
      currency: cur, invoice_number: inv?.number ?? null,
      description: li.text ?? "Payment to CloudSourceHRM",
      item_name: li.text, item_type: li.type,
      payment_method_type: methodType(ch.payment_method_details?.type),
      document_number: ch.receipt_number ?? null,
    };
    if (ch.status === "succeeded" && ch.paid) {
      const hasReceipt = Boolean(ch.receipt_email);
      events.push({
        id: ch.id, type: "payment_succeeded", occurred_at: iso(ch.created)!,
        amount: money(ch.amount, cur), status: "paid", failure_reason: null, ...common,
        receipt_status: hasReceipt ? "sent" : "not_applicable",
        receipt_sent_at: hasReceipt ? iso(ch.created) : null,
        invoice_sent_at: null, sent_to: maskEmail(ch.receipt_email),
      });
      if (ch.amount_refunded > 0) {
        // Stripe does not give the refund time without a further call, so the payment time is used.
        events.push({
          id: `${ch.id}:refund`, type: "refunded", occurred_at: iso(ch.created)!,
          amount: money(ch.amount_refunded, cur), status: "refunded", failure_reason: null, ...common,
          description: `Refund: ${common.description}`.slice(0, 160),
          receipt_status: "not_applicable", receipt_sent_at: null, invoice_sent_at: null, sent_to: null,
        });
      }
    } else if (ch.status === "failed") {
      events.push({
        id: ch.id, type: "payment_failed", occurred_at: iso(ch.created)!,
        amount: money(ch.amount, cur), status: "failed", failure_reason: failureReason(ch.failure_code), ...common,
        receipt_status: "not_applicable", receipt_sent_at: null, invoice_sent_at: null, sent_to: null,
      });
    }
  }

  return events.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id));
}
