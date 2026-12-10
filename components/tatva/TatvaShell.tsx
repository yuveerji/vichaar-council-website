"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  LogOut,
  Menu,
  X,
  AlertTriangle,
  Shield,
  CheckCheck,
  RefreshCw
} from "lucide-react";

export interface TatvaNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
}

export interface TatvaNotificationItem {
  id: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

interface TatvaShellProps {
  user: {
    id: string;
    userCode: string;
    fullName: string;
    email: string;
    role: string;
    portfolio?: string | null;
    ebTitle?: string | null;
    committee?: { id: string; code: string; name: string } | null;
  };
  navItems: TatvaNavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  notifications: TatvaNotificationItem[];
  unreadCount: number;
  onMarkAllRead: () => void;
  onRefresh?: () => void;
  lockdown?: { active: boolean; reason: string };
  children: React.ReactNode;
}

export default function TatvaShell({
  user,
  navItems,
  activeTab,
  onTabChange,
  notifications,
  unreadCount,
  onMarkAllRead,
  onRefresh,
  lockdown,
  children
}: TatvaShellProps) {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const handleLogout = async () => {
    await fetch("/api/tatva/auth/logout", { method: "POST" });
    router.push("/tatva/login");
  };

  const roleBadgeColor =
    user.role === "SEC"
      ? "bg-purple-950/60 text-purple-300 border-purple-500/40"
      : user.role === "EB"
      ? "bg-blue-950/60 text-blue-300 border-blue-500/40"
      : "bg-emerald-950/60 text-emerald-300 border-emerald-500/40";

  return (
    <div className="min-h-screen bg-[#070E1A] text-slate-100 flex flex-col lg:flex-row font-sans">
      {/* Mobile Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#0A1324] border-r border-slate-800/80 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="p-5 border-b border-slate-800/80 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-blue-400 font-semibold">
                ZENVITRA · 20 DEC 2026
              </div>
              <div
                style={{ fontFamily: "var(--font-cinzel), Cinzel, serif" }}
                className="text-lg font-bold tracking-[0.12em] text-white mt-0.5"
              >
                THE TATVĀ
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                CHIT SYSTEM v1.0
              </div>
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* User Identity Card */}
          <div className="p-4 mx-3 mt-4 rounded-xl bg-[#0F1B33] border border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${roleBadgeColor}`}>
                {user.role}
              </span>
              <span className="text-[11px] font-mono text-slate-300 font-semibold">
                {user.committee ? user.committee.code : "UNCSW & AIPPM"}
              </span>
            </div>
            <div className="mt-2.5 text-sm font-semibold text-white truncate">{user.fullName}</div>
            <div className="text-xs text-slate-400 truncate">
              {user.portfolio || user.ebTitle || user.email}
            </div>
            <div className="mt-1.5 text-[10px] font-mono text-slate-500">{user.userCode}</div>
          </div>

          {/* Nav Links */}
          <nav className="p-3 space-y-1 mt-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onTabChange(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                      : "text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isActive ? "text-blue-400" : "text-slate-400"}`} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge !== 0 && (
                    <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-slate-800 text-slate-200 border border-slate-700">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer / Logout */}
        <div className="p-4 border-t border-slate-800/80 space-y-2">
          <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
            <Shield className="w-3.5 h-3.5 text-blue-400" />
            <span>Committee-Isolated Session</span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-red-950/40 text-slate-300 hover:text-red-300 border border-slate-800 hover:border-red-500/30 text-xs font-mono uppercase tracking-wider transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Secure Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#070E1A]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>LIVE CONFERENCE PORTAL</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300 font-semibold">
                {user.committee ? user.committee.name : "Secretariat Command"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 relative">
            {onRefresh && (
              <button
                onClick={onRefresh}
                title="Refresh live data"
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={() => setNotifOpen((prev) => !prev)}
              className="relative p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] rounded-full bg-blue-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Notification Popover */}
            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-[#0D172B] border border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-mono uppercase tracking-wider text-slate-200 font-bold">
                    Notifications ({unreadCount} unread)
                  </span>
                  <button
                    onClick={onMarkAllRead}
                    className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark all read</span>
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No notifications yet.
                    </div>
                  ) : (
                    notifications.slice(0, 15).map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 text-xs ${n.isRead ? "opacity-65" : "bg-blue-950/20"}`}
                      >
                        <div className="font-semibold text-white">{n.title}</div>
                        <div className="text-slate-300 mt-0.5">{n.message}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-1">
                          {new Date(n.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Emergency Lockdown Banner */}
        {lockdown?.active && (
          <div className="bg-red-950/80 border-b border-red-500/40 px-4 sm:px-6 py-3 flex items-center gap-3 text-xs text-red-200">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <div>
              <span className="font-bold uppercase font-mono tracking-wider mr-2">
                Emergency Lockdown Active:
              </span>
              <span>{lockdown.reason}</span>
            </div>
          </div>
        )}

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
