"use client";

import { useState, use, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowLeft, Send, Clock, CheckCircle2, AlertCircle, XCircle,
  User, Shield, Mail,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// ── Types ────────────────────────────────────────────────────────────────────
interface Reply {
  id: string;
  authorName: string;
  isStaff: boolean;
  body: string;
  emailedAt: string | null;
  createdAt: string;
}
interface Ticket {
  id: string;
  subject: string;
  body: string;
  status: string;
  priority: string;
  submitterName: string;
  createdAt: string;
  updatedAt: string;
  replies: Reply[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────
const STATUS_COLOR: Record<string, string> = {
  open:        "bg-blue-100 text-blue-700",
  in_progress: "bg-amber-100 text-amber-700",
  resolved:    "bg-green-100 text-green-700",
  closed:      "bg-gray-100 text-gray-500",
};
const STATUS_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  open:        Clock,
  in_progress: AlertCircle,
  resolved:    CheckCircle2,
  closed:      XCircle,
};

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit",
  });
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id }   = use(params);
  const qc       = useQueryClient();
  const [reply, setReply] = useState("");

  const { data: ticket, isLoading } = useQuery<Ticket>({
    queryKey: ["my-ticket", id],
    queryFn: async () => {
      const res = await fetch(`/api/v1/tickets/${id}`);
      if (!res.ok) throw new Error("Failed to load ticket");
      return res.json();
    },
  });

  const replyMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/v1/tickets/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: reply }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to send reply");
      return json;
    },
    onSuccess: () => {
      toast.success("Reply sent — our team has been notified.");
      setReply("");
      qc.invalidateQueries({ queryKey: ["my-ticket", id] });
      qc.invalidateQueries({ queryKey: ["my-tickets"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return (
    <div className="p-8 text-muted-foreground text-sm">Loading…</div>
  );
  if (!ticket) return (
    <div className="p-8">
      <p className="text-destructive font-medium">Ticket not found.</p>
      <Link href="/my-tickets" className="text-sm text-primary hover:underline mt-2 inline-block">
        ← Back to tickets
      </Link>
    </div>
  );

  const StatusIcon = STATUS_ICON[ticket.status] ?? Clock;
  const isClosed = ticket.status === "closed";

  return (
    <div className="p-8 max-w-3xl space-y-6">
      {/* Back */}
      <Link href="/my-tickets" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Back to tickets
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold">{ticket.subject}</h1>
          <p className="text-xs text-muted-foreground mt-1">
            #{ticket.id.slice(0, 8).toUpperCase()} · Opened {fmtDate(ticket.createdAt)}
          </p>
        </div>
        <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full", STATUS_COLOR[ticket.status] ?? "")}>
          <StatusIcon className="w-3.5 h-3.5" />
          {ticket.status.replace("_", " ")}
        </span>
      </div>

      {/* Resolved notice */}
      {ticket.status === "resolved" && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-sm text-green-800">
          <strong>This ticket has been resolved.</strong> If you have a follow-up question, reply below — it will reopen the ticket.
        </div>
      )}
      {isClosed && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-sm text-gray-600">
          This ticket is closed. To get more help, please open a new ticket.
        </div>
      )}

      {/* Thread */}
      <div className="space-y-4">
        {/* Original message */}
        <Bubble
          name={ticket.submitterName}
          isStaff={false}
          body={ticket.body}
          date={ticket.createdAt}
        />

        {/* Replies */}
        {ticket.replies.map((r) => (
          <Bubble
            key={r.id}
            name={r.isStaff ? "Support Team" : r.authorName}
            isStaff={r.isStaff}
            body={r.body}
            date={r.createdAt}
            emailed={r.isStaff ? !!r.emailedAt : undefined}
          />
        ))}
      </div>

      {/* Reply box — only when ticket is not closed */}
      {!isClosed && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <p className="text-sm font-semibold text-slate-900">Add a reply</p>
          <textarea
            rows={5}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Write your follow-up message…"
            className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/40 resize-none"
          />
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs text-muted-foreground">
              Our team will be notified and reply via email and in this thread.
            </p>
            <button
              onClick={() => replyMutation.mutate()}
              disabled={!reply.trim() || replyMutation.isPending}
              className="inline-flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {replyMutation.isPending ? (
                <>
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Sending…
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Send Reply
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Bubble component ──────────────────────────────────────────────────────────
function Bubble({
  name, isStaff, body, date, emailed,
}: {
  name: string;
  isStaff: boolean;
  body: string;
  date: string;
  emailed?: boolean;
}) {
  return (
    <div className={cn("flex gap-3", isStaff ? "flex-row-reverse" : "flex-row")}>
      <div className={cn(
        "w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1",
        isStaff ? "bg-primary/10" : "bg-muted",
      )}>
        {isStaff
          ? <Shield className="w-4 h-4 text-primary" />
          : <User className="w-4 h-4 text-muted-foreground" />}
      </div>
      <div className={cn("max-w-[85%] space-y-1", isStaff ? "items-end" : "items-start")}>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">{name}</span>
          {isStaff && <span className="text-xs text-primary font-medium">Support Team</span>}
        </div>
        <div className={cn(
          "rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap",
          isStaff
            ? "bg-primary text-white rounded-tr-sm"
            : "bg-muted text-foreground rounded-tl-sm",
        )}>
          {body}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{fmtDate(date)}</span>
          {isStaff && emailed && (
            <span className="text-xs text-green-600 flex items-center gap-1">
              <Mail className="w-3 h-3" /> Also emailed
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
