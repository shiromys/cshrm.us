"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Plus, Clock, CheckCircle2, AlertCircle, XCircle, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";

interface Ticket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  source: string;
  updatedAt: string;
  createdAt: string;
  replies: { id: string }[];
}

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
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

export default function MyTicketsPage() {
  const { data: tickets, isLoading } = useQuery<Ticket[]>({
    queryKey: ["my-tickets"],
    queryFn: async () => {
      const res = await fetch("/api/v1/tickets");
      if (!res.ok) throw new Error("Failed to load tickets");
      return res.json();
    },
  });

  return (
    <div className="p-8 max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Support Tickets</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Track your requests and view responses from our team.
          </p>
        </div>
        <Link
          href="/my-tickets/new"
          className="inline-flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Ticket
        </Link>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="text-muted-foreground text-sm py-12 text-center">Loading…</div>
      ) : !tickets || tickets.length === 0 ? (
        <div className="text-center py-16 border border-dashed rounded-xl">
          <MessageSquare className="w-10 h-10 text-muted-foreground/40 mx-auto mb-4" />
          <p className="font-medium text-slate-700 mb-1">No tickets yet</p>
          <p className="text-sm text-muted-foreground mb-6">
            Have a question or issue? Open a ticket and we'll get back to you within 1–2 business days.
          </p>
          <Link
            href="/my-tickets/new"
            className="inline-flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors"
          >
            <Plus className="w-4 h-4" /> Open your first ticket
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map((t) => {
            const Icon = STATUS_ICON[t.status] ?? Clock;
            return (
              <Link
                key={t.id}
                href={`/my-tickets/${t.id}`}
                className="flex items-center gap-4 p-5 bg-white border border-slate-200 rounded-xl hover:border-primary/40 hover:shadow-sm transition-all group"
              >
                <div className={cn("p-2 rounded-lg shrink-0", STATUS_COLOR[t.status] ?? "bg-gray-100 text-gray-500")}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-900 truncate group-hover:text-primary transition-colors">
                    {t.subject}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    #{t.id.slice(0, 8).toUpperCase()} · Opened {fmtDate(t.createdAt)}
                    {t.replies.length > 0 && ` · ${t.replies.length} ${t.replies.length === 1 ? "reply" : "replies"}`}
                  </p>
                </div>
                <span className={cn("text-xs font-medium px-2.5 py-1 rounded-full shrink-0", STATUS_COLOR[t.status] ?? "")}>
                  {t.status.replace("_", " ")}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
