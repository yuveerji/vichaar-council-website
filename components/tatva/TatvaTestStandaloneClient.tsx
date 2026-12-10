"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LogOut, FlaskConical } from "lucide-react";
import TestPortalPanel from "./TestPortalPanel";

interface TatvaTestStandaloneClientProps {
  user: {
    id: string;
    userCode: string;
    fullName: string;
    email: string;
    role: "EB" | "SEC";
    committeeCode?: string | null;
  };
}

export default function TatvaTestStandaloneClient({ user }: TatvaTestStandaloneClientProps) {
  const router = useRouter();
  const dashboardHref = user.role === "SEC" ? "/tatva/sec" : "/tatva/eb";
  const skipUnloadLogoutRef = useRef(false);

  // Automatically log out test login when the tab is closed
  useEffect(() => {
    const handleTabClose = () => {
      if (skipUnloadLogoutRef.current) return;
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon("/api/tatva/auth/logout");
      } else {
        fetch("/api/tatva/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
      }
    };
    window.addEventListener("pagehide", handleTabClose);
    window.addEventListener("beforeunload", handleTabClose);
    return () => {
      window.removeEventListener("pagehide", handleTabClose);
      window.removeEventListener("beforeunload", handleTabClose);
    };
  }, []);

  const handleLogout = async () => {
    skipUnloadLogoutRef.current = true;
    await fetch("/api/tatva/auth/logout", { method: "POST" });
    router.push("/tatva/login");
  };

  return (
    <div className="min-h-screen bg-[#070E1A] text-slate-100 flex flex-col font-sans">
      <header className="sticky top-0 z-30 bg-[#0A1324]/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-300">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-amber-300 font-semibold">
                THE TATVĀ · TEST THE PORTAL (/tatva/test)
              </div>
              <div className="text-sm font-bold text-white">
                {user.fullName}{" "}
                <span className="text-xs font-mono text-slate-400">
                  ({user.role}{user.committeeCode ? ` · ${user.committeeCode}` : ""})
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href={dashboardHref}
              onClick={() => {
                skipUnloadLogoutRef.current = true;
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono uppercase flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Full {user.role} Dashboard</span>
            </Link>
            <button
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-red-950/60 hover:bg-red-900/60 border border-red-500/30 text-red-200 text-xs font-mono uppercase flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        <TestPortalPanel role={user.role} committeeCode={user.committeeCode} />
      </main>
    </div>
  );
}
