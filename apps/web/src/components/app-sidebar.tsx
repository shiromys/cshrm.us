"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, Building2, Mail, List, Briefcase,
  Settings, ShieldCheck, LogOut, CreditCard, Activity, MessageSquare, LifeBuoy, Plug,
} from "lucide-react";
import { CsHrmLogo } from "@/components/cshrm-logo";
import { cn } from "@/lib/utils";
import { signOut, useSession } from "@/lib/auth-client";
import { useRouter } from "next/navigation";

type NavItem = { href: string; icon: React.ComponentType<{ className?: string }>; label: string; external?: boolean };

const COMMON_NAV: NavItem[] = [
  { href: "/dashboard",         icon: LayoutDashboard, label: "Dashboard" },
  { href: "/contacts",          icon: Users,           label: "Contacts" },
  { href: "/employer-contacts", icon: Building2,       label: "My Contacts" },
];

const REQUIREMENTS_NAV: NavItem[] = [
  { href: "/campaigns",         icon: Mail,            label: "Requirements" },
];

const HOTLIST_NAV: NavItem[] = [
  { href: "/hotlists",          icon: List,            label: "Hotlists" },
];

const BOTTOM_NAV: NavItem[] = [
  { href: "https://www.cloudsourcehrm.com/", icon: Briefcase, label: "CHRMNEXUS Jobs", external: true },
  { href: "/my-tickets",        icon: LifeBuoy,        label: "Support" },
  { href: "/settings",          icon: Settings,        label: "Settings" },
];

// Admins see everything
const ADMIN_FULL_NAV: NavItem[] = [
  ...COMMON_NAV,
  ...REQUIREMENTS_NAV,
  ...HOTLIST_NAV,
  ...BOTTOM_NAV,
];

export function AppSidebar() {
  const pathname  = usePathname();
  const { data: session } = useSession();
  const router    = useRouter();

  const user         = session?.user as unknown as Record<string, string> | undefined;
  const isAdmin      = user?.role === "admin";
  const operationMode = user?.operationMode as "requirements" | "hotlist" | undefined;

  // Build the nav list based on role + mode
  const navItems: NavItem[] = isAdmin
    ? ADMIN_FULL_NAV
    : [
        ...COMMON_NAV,
        ...(operationMode === "requirements" ? REQUIREMENTS_NAV : []),
        ...(operationMode === "hotlist"      ? HOTLIST_NAV      : []),
        ...BOTTOM_NAV,
      ];

  return (
    <aside className="w-64 min-h-screen bg-brand-600 text-white flex flex-col">
      {/* Logo */}
      <div className="p-5 border-b border-white/10">
        <div className="flex items-center gap-3">
          <CsHrmLogo size={40} className="rounded-lg shrink-0" />
          <div className="min-w-0">
            <p className="font-bold text-sm leading-tight">CloudSourceHRM</p>
            <p className="text-xs text-blue-200 truncate">{session?.user?.email}</p>
          </div>
        </div>
        {/* Mode badge — non-admin only */}
        {!isAdmin && operationMode && (
          <div className={`mt-3 inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
            operationMode === "hotlist"
              ? "bg-emerald-500/20 text-emerald-200"
              : "bg-indigo-500/20 text-indigo-200"
          }`}>
            {operationMode === "hotlist" ? <List className="w-3 h-3" /> : <Mail className="w-3 h-3" />}
            {operationMode === "hotlist" ? "Hotlist mode" : "Requirements mode"}
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = !item.external && pathname.startsWith(item.href);
          const cls = cn(
            "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
            active
              ? "bg-white/20 text-white font-medium"
              : "text-blue-100 hover:bg-white/10 hover:text-white"
          );
          return item.external ? (
            <a
              key={item.href}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className={cls}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </a>
          ) : (
            <Link key={item.href} href={item.href} className={cls}>
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </Link>
          );
        })}

        {isAdmin && (
          <>
            <div className="pt-4 pb-2">
              <p className="text-xs text-blue-300 uppercase tracking-wider px-3">Admin</p>
            </div>
            {[
              { href: "/admin",            icon: ShieldCheck,    label: "Admin Panel"  },
              { href: "/admin/billing",    icon: CreditCard,     label: "Billing"      },
              { href: "/admin/monitoring", icon: Activity,       label: "Monitoring"   },
              { href: "/admin/support",    icon: MessageSquare,  label: "Support"      },
              { href: "/admin/nexus",      icon: Plug,           label: "Nexus"        },
            ].map(({ href, icon: Icon, label }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
                  pathname === href || (href !== "/admin" && pathname.startsWith(href))
                    ? "bg-white/20 text-white font-medium"
                    : "text-blue-100 hover:bg-white/10 hover:text-white"
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </Link>
            ))}
          </>
        )}
      </nav>

      {/* Tier badge + sign out */}
      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-blue-200">
            {user?.tier === "standard" ? "Standard — $95/mo" : "Free Tier"}
          </span>
          {user?.tier === "free" && (
            <Link href="/settings#upgrade" className="text-xs bg-white text-brand-600 px-2 py-1 rounded font-semibold hover:bg-blue-50">
              Upgrade
            </Link>
          )}
        </div>
        <button
          onClick={async () => {
            await signOut();
            router.push("/login");
          }}
          className="flex w-full items-center gap-2 text-blue-200 hover:text-white text-sm px-3 py-2 rounded-lg hover:bg-white/10 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </aside>
  );
}
