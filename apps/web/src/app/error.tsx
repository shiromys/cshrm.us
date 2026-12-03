"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CsHrmLogo } from "@/components/cshrm-logo";
import { Button } from "@/components/ui/button";
import { RefreshCw, Home } from "lucide-react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log to console so it shows in Railway logs
    console.error("[app/error]", error);
  }, [error]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50/30 flex flex-col items-center justify-center px-6 text-center">
      {/* Logo */}
      <Link href="/" className="flex items-center gap-2.5 font-bold text-xl mb-12">
        <CsHrmLogo size={40} />
        <span className="text-slate-900">CloudSource</span>
        <span className="text-pub-500">HRM</span>
      </Link>

      {/* Graphic */}
      <div className="relative mb-8">
        <p className="text-[9rem] font-black text-slate-100 leading-none select-none">500</p>
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="bg-white rounded-2xl shadow-lg px-8 py-5 border border-slate-200">
            <p className="text-4xl font-bold text-slate-800">Oops!</p>
          </div>
        </div>
      </div>

      {/* Copy */}
      <h1 className="text-2xl font-bold text-slate-900 mb-3">Something went wrong</h1>
      <p className="text-slate-500 max-w-md mb-10 leading-relaxed">
        An unexpected error occurred. This has been logged and our team will look into it.
        You can try again or head back to the dashboard.
      </p>

      {/* Error digest for support reference */}
      {error.digest && (
        <p className="text-xs text-slate-400 mb-8 font-mono">
          Reference: {error.digest}
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-3 justify-center">
        <Button onClick={reset} className="gap-2">
          <RefreshCw className="w-4 h-4" />
          Try again
        </Button>
        <Link href="/dashboard">
          <Button variant="outline" className="gap-2">
            <Home className="w-4 h-4" />
            Go to Dashboard
          </Button>
        </Link>
      </div>

      {/* Footer note */}
      <p className="mt-16 text-xs text-slate-400">
        Still having trouble?{" "}
        <a href="mailto:info@cloudsourcehrm.us" className="text-pub-500 hover:underline">
          Contact support
        </a>
      </p>
    </div>
  );
}
