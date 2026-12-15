import { NextResponse } from "next/server";

/** Error body required by the Nexus spec: {"error": {"code": "...", "message": "..."}} */
export function nexusError(
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
) {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

/** Page size: default 50, maximum 100. Returns null for a value that is not a positive whole number. */
export function parseLimit(raw: string | null): number | null {
  if (raw === null || raw === "") return DEFAULT_LIMIT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return null;
  return Math.min(n, MAX_LIMIT);
}

/** Opaque cursor for lists ordered by (time desc, id desc). */
export interface Cursor { t: string; i: string }

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c), "utf8").toString("base64url");
}

export function decodeCursor(raw: string): Cursor | null {
  try {
    const v = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof v?.t === "string" && typeof v?.i === "string" && !Number.isNaN(Date.parse(v.t))) {
      return { t: v.t, i: v.i };
    }
  } catch { /* fall through */ }
  return null;
}

/** Parse an ISO 8601 query value. Returns undefined when absent, null when invalid. */
export function parseIsoDate(raw: string | null): Date | undefined | null {
  if (raw === null || raw === "") return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
