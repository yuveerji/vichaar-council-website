"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  LayoutDashboard,
  Users,
  Building2,
  Inbox,
  Layers,
  Eye,
  Sliders,
  Megaphone,
  BarChart3,
  ShieldAlert,
  FlaskConical,
  Settings,
  Plus,
  Search,
  Download,
  Lock,
  Unlock,
  Upload,
  LogOut,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import TatvaShell, { TatvaNavItem, TatvaNotificationItem } from "./TatvaShell";
import { ChitStatusBadge, FloorStatusBadge, PriorityBadge } from "./TatvaStatusBadge";
import ChitDetailModal, { TatvaChitRecord } from "./ChitDetailModal";
import TestPortalPanel from "./TestPortalPanel";

export default function SecDashboardClient({ initialUser }: { initialUser: any }) {
  const [user] = useState(initialUser);
  const [activeTab, setActiveTab] = useState("overview");
  const [governance, setGovernance] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [chits, setChits] = useState<TatvaChitRecord[]>([]);
  const [directChits, setDirectChits] = useState<any[]>([]);
  const [floors, setFloors] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<TatvaNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedChit, setSelectedChit] = useState<TatvaChitRecord | null>(null);
  const [selectedDc, setSelectedDc] = useState<any>(null);
  const selectedChitRef = useRef<TatvaChitRecord | null>(null);
  selectedChitRef.current = selectedChit;
  const lockReasonInitializedRef = useRef(false);
  const isLoadingAllRef = useRef(false);
  const isSyncPollingRef = useRef(false);

  // Filters
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("ALL");
  const [chitCommFilter, setChitCommFilter] = useState("ALL");
  const [chitStatusFilter, setChitStatusFilter] = useState("ALL");
  const [chitSearch, setChitSearch] = useState("");
  const [floorCommFilter, setFloorCommFilter] = useState("ALL");
  const [dcCommFilter, setDcCommFilter] = useState("ALL");
  const [dcFlaggedOnly, setDcFlaggedOnly] = useState(false);
  const [dcSearch, setDcSearch] = useState("");
  const [secModerationNote, setSecModerationNote] = useState("");

  // Create User & CSV Import
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [userForm, setUserForm] = useState({
    fullName: "",
    email: "",
    mobile: "",
    role: "DEL",
    committeeCode: "UNCSW",
    portfolio: "",
    ebTitle: "",
    ebTier: "EB_MEMBER"
  });

  // Announcements
  const [annForm, setAnnForm] = useState({
    title: "",
    message: "",
    priority: "NORMAL",
    scope: "CONFERENCE",
    committeeCode: "UNCSW",
    targetRole: "DEL",
    isPinned: false
  });

  // Lockdown
  const [lockReason, setLockReason] = useState("");

  // Spreadsheet Sync State
  const [sheetSyncInfo, setSheetSyncInfo] = useState<any>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncResultMsg, setSyncResultMsg] = useState<string | null>(null);
  const [manualPasteCommittee, setManualPasteCommittee] = useState<"UNCSW" | "AIPPM">("UNCSW");
  const [manualPasteText, setManualPasteText] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam) setActiveTab(tabParam);
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (isLoadingAllRef.current) return;
    isLoadingAllRef.current = true;
    try {
      const [govRes, usersRes, chitsRes, floorsRes, annRes, notifRes, syncRes] = await Promise.all([
        fetch("/api/tatva/sec/governance"),
        fetch("/api/tatva/sec/users"),
        fetch("/api/tatva/chits"),
        fetch("/api/tatva/floors"),
        fetch("/api/tatva/announcements"),
        fetch("/api/tatva/notifications"),
        fetch("/api/tatva/sheets-sync")
      ]);

      if (govRes.ok) {
        const gData = await govRes.json();
        setGovernance(gData);
        if (gData.lockdown?.reason && !lockReasonInitializedRef.current) {
          lockReasonInitializedRef.current = true;
          setLockReason(gData.lockdown.reason);
        }
      }
      if (usersRes.ok) setUsers((await usersRes.json()).users || []);
      if (chitsRes.ok) {
        const cData = await chitsRes.json();
        setChits(cData.chits || []);
        const currentSelected = selectedChitRef.current;
        if (currentSelected) {
          const updated = (cData.chits || []).find((c: TatvaChitRecord) => c.id === currentSelected.id);
          if (updated && JSON.stringify(updated) !== JSON.stringify(currentSelected)) {
            setSelectedChit(updated);
          }
        }
      }
      if (floorsRes.ok) setFloors((await floorsRes.json()).floors || []);
      if (annRes.ok) setAnnouncements((await annRes.json()).announcements || []);
      if (notifRes.ok) {
        const nData = await notifRes.json();
        setNotifications(nData.notifications || []);
        setUnreadCount(nData.unreadCount || 0);
      }
      if (syncRes.ok) {
        setSheetSyncInfo(await syncRes.json());
      }
    } catch {
      // silent retry
    } finally {
      isLoadingAllRef.current = false;
    }
  }, []);

  const pollUsersAndSheets = useCallback(async () => {
    if (isSyncPollingRef.current) return;
    isSyncPollingRef.current = true;
    try {
      const [usersRes, syncRes] = await Promise.all([
        fetch("/api/tatva/sec/users"),
        fetch("/api/tatva/sheets-sync")
      ]);
      if (usersRes.ok) setUsers((await usersRes.json()).users || []);
      if (syncRes.ok) setSheetSyncInfo(await syncRes.json());
    } catch {
      // silent retry
    } finally {
      isSyncPollingRef.current = false;
    }
  }, []);

  const loadDirectChitOversight = useCallback(async () => {
    const res = await fetch(
      `/api/tatva/direct-chits?committeeCode=${dcCommFilter}&flaggedOnly=${dcFlaggedOnly}&search=${encodeURIComponent(dcSearch)}`
    );
    if (res.ok) {
      const d = await res.json();
      setDirectChits(d.directChits || []);
    }
  }, [dcCommFilter, dcFlaggedOnly, dcSearch]);

  useEffect(() => {
    loadAll();
    const interval = setInterval(loadAll, 8000);
    return () => clearInterval(interval);
  }, [loadAll]);

  useEffect(() => {
    if (activeTab !== "spreadsheet-sync" && activeTab !== "users") return;
    const interval = setInterval(pollUsersAndSheets, 1000);
    return () => clearInterval(interval);
  }, [activeTab, pollUsersAndSheets]);

  // Only audit-log Direct Chit oversight view when SEC explicitly opens the Direct Chit Oversight tab
  useEffect(() => {
    if (activeTab === "direct-oversight") {
      loadDirectChitOversight();
    }
  }, [activeTab, loadDirectChitOversight]);

  const handleMarkAllRead = async () => {
    await fetch("/api/tatva/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true })
    });
    loadAll();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/tatva/sec/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(userForm)
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Failed to create user.");
    } else {
      setShowCreateUser(false);
      setUserForm({
        fullName: "",
        email: "",
        mobile: "",
        role: "DEL",
        committeeCode: "UNCSW",
        portfolio: "",
        ebTitle: "",
        ebTier: "EB_MEMBER"
      });
      loadAll();
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const parsedUsers = lines
      .filter((l, idx) => !(idx === 0 && l.toLowerCase().includes("email")))
      .map((line) => {
        const [fullName, email, mobile, role, committeeCode, portfolio, ebTitle] = line
          .split(",")
          .map((s) => s.trim());
        return { fullName, email, mobile, role, committeeCode, portfolio, ebTitle };
      });

    const res = await fetch("/api/tatva/sec/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ users: parsedUsers })
    });
    const data = await res.json();
    alert(`Created ${data.created?.length || 0} accounts. ${data.errors?.length ? `Errors: ${data.errors.join("; ")}` : ""}`);
    setShowCsvImport(false);
    setCsvText("");
    loadAll();
  };

  const handleUserAction = async (userId: string, payload: Record<string, any>) => {
    await fetch(`/api/tatva/sec/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    loadAll();
  };

  const handleFloorOverride = async (floorId: string, patch: Record<string, any>) => {
    await fetch(`/api/tatva/floors/${floorId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...patch, isOverride: true })
    });
    loadAll();
  };

  const handleDirectChitControl = async (committeeId: string, patch: Record<string, any>) => {
    await fetch("/api/tatva/direct-chit", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ committeeId, ...patch })
    });
    loadAll();
  };

  const handleToggleLockdown = async (active: boolean) => {
    if (
      !confirm(
        active
          ? "ACTIVATE EMERGENCY LOCKDOWN? This disables all new chit submissions and closes active floors conference-wide."
          : "Lift Emergency Lockdown and restore normal operations?"
      )
    ) {
      return;
    }
    await fetch("/api/tatva/sec/governance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "TOGGLE_LOCKDOWN",
        active,
        reason: lockReason || "Secretariat emergency communication pause",
        closeAllFloors: active,
        publishEmergencyAnnouncement: active
      })
    });
    loadAll();
  };

  const handleModerateDirectChit = async (dcId: string, moderationStatus: string) => {
    await fetch(`/api/tatva/direct-chits/${dcId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MODERATE", moderationStatus, note: secModerationNote })
    });
    setSecModerationNote("");
    loadDirectChitOversight();
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/tatva/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(annForm)
    });
    if (res.ok) {
      setAnnForm({
        title: "",
        message: "",
        priority: "NORMAL",
        scope: "CONFERENCE",
        committeeCode: "UNCSW",
        targetRole: "DEL",
        isPinned: false
      });
      loadAll();
    }
  };

  const exportMasterCsv = () => {
    const headers = ["Chit ID", "Committee", "Sender", "Portfolio", "Floor", "Subject", "Status", "Created At"];
    const csvRows = [
      headers.join(","),
      ...filteredChits.map((r) =>
        [
          r.chitCode,
          r.committee?.code || "",
          `"${r.senderName.replace(/"/g, '""')}"`,
          `"${(r.portfolioSnapshot || "").replace(/"/g, '""')}"`,
          `"${r.floorNameSnapshot.replace(/"/g, '""')}"`,
          `"${r.subject.replace(/"/g, '""')}"`,
          r.status,
          r.createdAt
        ].join(",")
      )
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tatva-master-chits.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const committees = governance?.committees || [];
  const lockdown = governance?.lockdown || { active: false, reason: "" };
  const auditLogs = governance?.auditLogs || [];
  const stats = governance?.stats || {};

  const escalatedCount = chits.filter((c) =>
    ["FORWARDED_TO_SEC", "UNDER_SEC_REVIEW"].includes(c.status)
  ).length;
  const pendingCount = chits.filter((c) =>
    ["SUBMITTED", "RECEIVED", "UNDER_REVIEW", "REOPENED"].includes(c.status)
  ).length;
  const resolvedCount = chits.filter((c) => c.status === "RESOLVED").length;

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== "ALL" && u.role !== userRoleFilter) return false;
    if (userSearch.trim()) {
      const q = userSearch.toLowerCase();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q) ||
        (u.portfolio || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredChits = chits.filter((c) => {
    if (chitCommFilter !== "ALL" && c.committee?.code !== chitCommFilter) return false;
    if (chitStatusFilter !== "ALL" && c.status !== chitStatusFilter) return false;
    if (chitSearch.trim()) {
      const q = chitSearch.toLowerCase();
      return (
        c.chitCode.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.senderName.toLowerCase().includes(q) ||
        (c.portfolioSnapshot || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredFloors = floors.filter(
    (f) => floorCommFilter === "ALL" || f.committee?.code === floorCommFilter
  );

  const secOfficers = users.filter((u) => u.role === "SEC" || u.role === "EB");

  const navItems: TatvaNavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "users", label: "User Management", icon: Users, badge: users.length },
    { id: "spreadsheet-sync", label: "Spreadsheet Sync", icon: FileSpreadsheet },
    { id: "committees", label: "Committees", icon: Building2 },
    { id: "inbox", label: "Master Chit Inbox", icon: Inbox, badge: escalatedCount || chits.length },
    { id: "direct-oversight", label: "Direct Chit Oversight", icon: Eye },
    { id: "floors", label: "Chit Floor Control", icon: Layers },
    { id: "permissions", label: "Chit Permissions Overview", icon: Sliders },
    { id: "announcements", label: "Announcements", icon: Megaphone },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "audit", label: "Audit Logs", icon: ShieldAlert },
    { id: "test-portal", label: "TEST THE PORTAL", icon: FlaskConical },
    { id: "settings", label: "System Settings", icon: Settings }
  ];

  return (
    <TatvaShell
      user={user}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      notifications={notifications}
      unreadCount={unreadCount}
      onMarkAllRead={handleMarkAllRead}
      onRefresh={loadAll}
      lockdown={lockdown}
    >
      <ChitDetailModal
        chit={selectedChit}
        viewerRole="SEC"
        assignableMembers={secOfficers}
        onClose={() => setSelectedChit(null)}
        onActionSuccess={loadAll}
      />

      {/* OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#0B1526] border border-purple-500/30">
            <div className="text-xs font-mono uppercase tracking-[0.2em] text-purple-300">
              SECRETARIAT PLATFORM COMMAND
            </div>
            <h1
              style={{ fontFamily: "var(--font-cinzel), Cinzel, serif" }}
              className="text-2xl sm:text-3xl font-bold tracking-[0.04em] text-white mt-1"
            >
              THE TATVĀ — Central Governance
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Full administrative oversight across UNCSW and AIPPM · 20 December 2026
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-slate-400">Total Users</div>
              <div className="text-2xl font-bold text-white mt-1">{stats.totalUsers ?? users.length}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {stats.totalDelegates || 0} DEL · {stats.totalEb || 0} EB
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-slate-400">Committee Chits</div>
              <div className="text-2xl font-bold text-white mt-1">{chits.length}</div>
              <div className="text-[11px] text-amber-300 mt-1">{pendingCount} pending · {resolvedCount} resolved</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-purple-400">Escalated to SEC</div>
              <div className="text-2xl font-bold text-purple-300 mt-1">{escalatedCount}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-emerald-400">Active Floors / Sessions</div>
              <div className="text-2xl font-bold text-emerald-300 mt-1">
                {stats.activeFloorsCount ?? 0} / {stats.activeSessions ?? 0}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {committees.map((c: any) => (
              <div key={c.id} className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold text-white">{c.code}</span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                      c.isLocked
                        ? "bg-red-950/60 text-red-300 border-red-500/30"
                        : "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
                    }`}
                  >
                    {c.isLocked ? "LOCKED" : "ACTIVE"}
                  </span>
                </div>
                <div className="text-xs text-slate-400">{c.name}</div>
                <div className="flex gap-4 pt-2 text-xs font-mono text-slate-300">
                  <span>Users: <strong>{c._count?.users || 0}</strong></span>
                  <span>Floors: <strong>{c._count?.floors || 0}</strong></span>
                  <span>Chits: <strong>{c._count?.chits || 0}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* USER MANAGEMENT */}
      {activeTab === "users" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">User &amp; Role Management</h2>
              <p className="text-xs text-slate-400">
                Assign roles, committee memberships, portfolios, and EB tiers (Chairperson / Deputy Chairperson / EB Member).
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowCreateUser((v) => !v)}
                className="px-4 py-2 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 text-white text-xs font-mono uppercase flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Create Account
              </button>
              <button
                onClick={() => setShowCsvImport((v) => !v)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono uppercase flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4" /> Import CSV
              </button>
            </div>
          </div>

          {showCreateUser && (
            <form onSubmit={handleCreateUser} className="p-5 rounded-2xl bg-[#0B1526] border border-blue-500/40 space-y-4">
              <h3 className="text-sm font-bold text-white">Create User Account</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name *"
                  value={userForm.fullName}
                  onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                  className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address *"
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Mobile Number"
                  value={userForm.mobile}
                  onChange={(e) => setUserForm({ ...userForm, mobile: e.target.value })}
                  className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                />
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  <option value="DEL">DEL (Delegate)</option>
                  <option value="EB">EB (Executive Board)</option>
                  <option value="SEC">SEC (Secretariat)</option>
                </select>
                {userForm.role !== "SEC" && (
                  <select
                    value={userForm.committeeCode}
                    onChange={(e) => setUserForm({ ...userForm, committeeCode: e.target.value })}
                    className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="UNCSW">UNCSW</option>
                    <option value="AIPPM">AIPPM</option>
                  </select>
                )}
                {userForm.role === "EB" && (
                  <select
                    value={userForm.ebTier}
                    onChange={(e) => setUserForm({ ...userForm, ebTier: e.target.value })}
                    className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="CHAIRPERSON">Chairperson</option>
                    <option value="DEPUTY_CHAIRPERSON">Deputy Chairperson</option>
                    <option value="EB_MEMBER">EB Member</option>
                  </select>
                )}
                <input
                  type="text"
                  placeholder="Portfolio (e.g. India) or Title"
                  value={userForm.portfolio}
                  onChange={(e) => setUserForm({ ...userForm, portfolio: e.target.value })}
                  className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#2E5AA7] text-white text-xs font-mono uppercase">
                Save User
              </button>
            </form>
          )}

          {showCsvImport && (
            <form onSubmit={handleCsvImport} className="p-5 rounded-2xl bg-[#0B1526] border border-slate-700 space-y-3">
              <div className="text-xs text-slate-300">
                Paste CSV rows: <code>fullName,email,mobile,role,committeeCode,portfolio,ebTitle</code>
              </div>
              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder="Priya Nair,priya@example.com,9876543210,DEL,UNCSW,United Kingdom,"
                className="w-full rounded-xl bg-[#070E1A] border border-slate-700 p-3 text-xs font-mono text-white"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#2E5AA7] text-white text-xs font-mono uppercase">
                Import Users
              </button>
            </form>
          )}

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users..."
                className="w-full rounded-xl bg-[#0B1526] border border-slate-700 pl-9 pr-3 py-2 text-xs text-white"
              />
            </div>
            <select
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Roles</option>
              <option value="SEC">SEC</option>
              <option value="EB">EB</option>
              <option value="DEL">DEL</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0B1526]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400 font-mono uppercase">
                <tr>
                  <th className="p-3">User ID</th>
                  <th className="p-3">Name &amp; Email</th>
                  <th className="p-3">Role / Tier</th>
                  <th className="p-3">Committee</th>
                  <th className="p-3">Portfolio</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="p-3 font-mono text-blue-300">{u.userCode}</td>
                    <td className="p-3">
                      <div className="font-semibold text-white">{u.fullName}</div>
                      <div className="text-slate-400">{u.email}</div>
                    </td>
                    <td className="p-3 space-y-1">
                      <select
                        value={u.role}
                        onChange={(e) => handleUserAction(u.id, { role: e.target.value })}
                        className="rounded bg-[#070E1A] border border-slate-700 px-2 py-1 text-[11px] font-mono text-white block"
                      >
                        <option value="DEL">DEL</option>
                        <option value="EB">EB</option>
                        <option value="SEC">SEC</option>
                      </select>
                      {u.role === "EB" && (
                        <select
                          value={u.ebTier || "EB_MEMBER"}
                          onChange={(e) => handleUserAction(u.id, { ebTier: e.target.value })}
                          className="rounded bg-[#070E1A] border border-slate-700 px-2 py-0.5 text-[10px] font-mono text-blue-300 block"
                        >
                          <option value="CHAIRPERSON">Chairperson</option>
                          <option value="DEPUTY_CHAIRPERSON">Deputy Chair</option>
                          <option value="EB_MEMBER">EB Member</option>
                        </select>
                      )}
                    </td>
                    <td className="p-3">
                      {u.role === "SEC" ? (
                        <span className="text-slate-500 font-mono">ALL</span>
                      ) : (
                        <select
                          value={u.committee?.code || "UNCSW"}
                          onChange={(e) => handleUserAction(u.id, { committeeCode: e.target.value })}
                          className="rounded bg-[#070E1A] border border-slate-700 px-2 py-1 text-[11px] font-mono text-white"
                        >
                          <option value="UNCSW">UNCSW</option>
                          <option value="AIPPM">AIPPM</option>
                        </select>
                      )}
                    </td>
                    <td className="p-3 text-slate-300">{u.portfolio || "-"}</td>
                    <td className="p-3">
                      <span className={`font-mono text-[11px] ${u.status === "ACTIVE" ? "text-emerald-400" : "text-red-400"}`}>
                        {u.status}
                      </span>
                    </td>
                    <td className="p-3 flex flex-wrap gap-1.5">
                      <button
                        onClick={() => {
                          const actionLabel = u.status === "ACTIVE" ? "Suspend" : "Reactivate";
                          if (confirm(`${actionLabel} ${u.fullName}?`)) {
                            handleUserAction(u.id, { status: u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" });
                          }
                        }}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-200"
                      >
                        {u.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                      </button>
                      <button
                        onClick={() => handleUserAction(u.id, { revokeSessions: true })}
                        className="px-2 py-1 rounded bg-red-950/60 border border-red-500/30 text-[11px] font-mono text-red-300 flex items-center gap-1"
                      >
                        <LogOut className="w-3 h-3" /> Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* COMMITTEES */}
      {activeTab === "committees" && (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-white">Committee Management</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {committees.map((c: any) => (
              <div key={c.id} className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-lg font-bold text-white">{c.code}</div>
                    <div className="text-xs text-slate-400">{c.name}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await fetch("/api/tatva/sec/governance", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "UPDATE_COMMITTEE",
                          committeeId: c.id,
                          isLocked: !c.isLocked
                        })
                      });
                      loadAll();
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-mono uppercase flex items-center gap-1.5 ${
                      c.isLocked
                        ? "bg-red-950/60 border border-red-500/40 text-red-300"
                        : "bg-emerald-950/60 border border-emerald-500/40 text-emerald-300"
                    }`}
                  >
                    {c.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span>{c.isLocked ? "Unlock Committee" : "Lock Committee"}</span>
                  </button>
                </div>
                <div className="text-xs text-slate-300 space-y-1">
                  <div>Chairperson: <strong>{c.chairpersonName || "Unassigned"}</strong></div>
                  <div>Deputy Chair: <strong>{c.deputyChairName || "Unassigned"}</strong></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MASTER CHIT INBOX */}
      {activeTab === "inbox" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">Master Chit Inbox (UNCSW &amp; AIPPM)</h2>
              <p className="text-xs text-slate-400">Monitor, review, respond to, or resolve committee chits.</p>
            </div>
            <button
              onClick={exportMasterCsv}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={chitSearch}
              onChange={(e) => setChitSearch(e.target.value)}
              placeholder="Search Chit ID, sender, subject..."
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <select
              value={chitCommFilter}
              onChange={(e) => setChitCommFilter(e.target.value)}
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Committees</option>
              <option value="UNCSW">UNCSW</option>
              <option value="AIPPM">AIPPM</option>
            </select>
            <select
              value={chitStatusFilter}
              onChange={(e) => setChitStatusFilter(e.target.value)}
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="FORWARDED_TO_SEC">Forwarded to SEC</option>
              <option value="UNDER_SEC_REVIEW">Under SEC Review</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="REPLIED">Replied</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DECLINED">Declined</option>
            </select>
          </div>

          <div className="space-y-2.5">
            {filteredChits.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedChit(c)}
                className="w-full text-left p-4 rounded-2xl bg-[#0B1526] hover:bg-[#0F1C34] border border-slate-800 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold text-blue-400">{c.chitCode}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                      {c.committee?.code}
                    </span>
                    <ChitStatusBadge status={c.status} />
                    <PriorityBadge priority={c.priority} />
                    <span className="text-[11px] font-mono text-slate-400">{c.floorNameSnapshot}</span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">
                    {new Date(c.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                  </span>
                </div>
                <div className="text-sm font-semibold text-white mt-1.5">{c.subject}</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {c.senderName} ({c.portfolioSnapshot || c.senderCode})
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* DIRECT CHIT OVERSIGHT (Section 12.5 — Audited SEC Access Only) */}
      {activeTab === "direct-oversight" && (
        <div className="space-y-5">
          <div>
            <h2 className="text-2xl font-bold text-white">Direct Chit Oversight (Audited SEC Access)</h2>
            <p className="text-xs text-slate-400">
              Private delegate-to-delegate correspondence across UNCSW and AIPPM. Inaccessible to EB. Every view and moderation action is recorded in Audit Logs.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={dcSearch}
              onChange={(e) => setDcSearch(e.target.value)}
              placeholder="Search sender, recipient, ID..."
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <select
              value={dcCommFilter}
              onChange={(e) => setDcCommFilter(e.target.value)}
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Committees</option>
              <option value="UNCSW">UNCSW</option>
              <option value="AIPPM">AIPPM</option>
            </select>
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0B1526] border border-slate-700 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={dcFlaggedOnly}
                onChange={(e) => setDcFlaggedOnly(e.target.checked)}
              />
              <span>Show Flagged Records Only</span>
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              {directChits.length === 0 ? (
                <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 text-xs text-slate-400">
                  No Direct Chit records found.
                </div>
              ) : (
                directChits.map((dc) => (
                  <button
                    key={dc.id}
                    onClick={() => setSelectedDc(dc)}
                    className={`w-full text-left p-4 rounded-2xl border ${
                      selectedDc?.id === dc.id ? "bg-[#0F1D38] border-purple-500/50" : "bg-[#0B1526] border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-blue-400 font-bold">
                        {dc.directChitCode} · {dc.committee?.code}
                      </span>
                      {dc.isFlagged && (
                        <span className="px-2 py-0.5 rounded bg-red-950/60 border border-red-500/40 text-red-300">
                          FLAGGED ({dc.moderationStatus})
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-white mt-1">{dc.subject}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {dc.senderPortfolio || dc.senderName} → {dc.recipientPortfolio || dc.recipientName}
                    </div>
                  </button>
                ))
              )}
            </div>

            {selectedDc && (
              <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-700 space-y-4">
                <div>
                  <div className="text-xs font-mono text-purple-300">{selectedDc.directChitCode}</div>
                  <h3 className="text-lg font-bold text-white">{selectedDc.subject}</h3>
                  <div className="text-xs text-slate-400">
                    {selectedDc.senderName} ({selectedDc.senderPortfolio}) → {selectedDc.recipientName} ({selectedDc.recipientPortfolio})
                  </div>
                </div>
                {selectedDc.flagReason && (
                  <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200">
                    <strong>Flag Reason:</strong> {selectedDc.flagReason}
                  </div>
                )}
                <div className="p-3.5 rounded-xl bg-[#070E1A] border border-slate-800 text-sm text-slate-200 whitespace-pre-wrap">
                  {selectedDc.message}
                </div>
                {(selectedDc.replies || []).map((r: any) => (
                  <div key={r.id} className="p-2.5 rounded-xl bg-slate-900 text-xs text-slate-200">
                    <strong>{r.senderPortfolio || r.senderName}:</strong> {r.message}
                  </div>
                ))}
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <input
                    type="text"
                    value={secModerationNote}
                    onChange={(e) => setSecModerationNote(e.target.value)}
                    placeholder="Secretariat moderation note..."
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleModerateDirectChit(selectedDc.id, "REVIEWED")}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-mono"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      onClick={() => handleModerateDirectChit(selectedDc.id, "RESOLVED")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-mono"
                    >
                      Resolve Flag
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CHIT FLOOR CONTROL */}
      {activeTab === "floors" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">Secretariat Chit Floor Override Control</h2>
              <p className="text-xs text-slate-400">
                Override any committee floor status across UNCSW and AIPPM. Locking with SEC Override blocks EB changes.
              </p>
            </div>
            <select
              value={floorCommFilter}
              onChange={(e) => setFloorCommFilter(e.target.value)}
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Committees</option>
              <option value="UNCSW">UNCSW</option>
              <option value="AIPPM">AIPPM</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredFloors.map((f) => (
              <div key={f.id} className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono text-blue-400">{f.committee?.code}</span>
                    <h3 className="text-sm font-bold text-white">{f.name}</h3>
                  </div>
                  <FloorStatusBadge status={f.status} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleFloorOverride(f.id, { status: "OPEN" })}
                    className="px-2.5 py-1 rounded bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono"
                  >
                    Force Open
                  </button>
                  <button
                    onClick={() => handleFloorOverride(f.id, { status: "CLOSED" })}
                    className="px-2.5 py-1 rounded bg-red-950/60 border border-red-500/30 text-red-300 text-[11px] font-mono"
                  >
                    Force Close
                  </button>
                  <button
                    onClick={() => handleFloorOverride(f.id, { secOverride: !f.secOverride })}
                    className={`px-2.5 py-1 rounded border text-[11px] font-mono ${
                      f.secOverride
                        ? "bg-purple-950/70 border-purple-400 text-purple-200"
                        : "bg-slate-800 border-slate-700 text-slate-300"
                    }`}
                  >
                    {f.secOverride ? "SEC Lock: ON" : "SEC Lock: OFF"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CHIT PERMISSIONS OVERVIEW (Section 12.2 & 12.6) */}
      {activeTab === "permissions" && (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-white">Committee Permissions &amp; Direct Chit Controls</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {committees.map((c: any) => (
              <div key={c.id} className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-lg font-bold text-white">{c.code}</div>
                  <span className="text-xs font-mono text-slate-300">
                    Direct Chits: {c.directChitEnabled && !c.directChitPaused ? "OPEN" : c.directChitPaused ? "PAUSED" : "DISABLED"}
                  </span>
                </div>
                <div className="text-xs text-slate-300 space-y-1">
                  <div>Internal Notes (EB): <strong>{c.internalNotesEbVisibility}</strong></div>
                  <div>Internal Notes (SEC Access): <strong>{c.internalNotesSecAccess ? "ALLOWED" : "RESTRICTED"}</strong></div>
                  <div>
                    Submission Limits:{" "}
                    <strong>
                      {c.submissionLimitEnabled
                        ? `${c.submissionLimitCount} / ${c.submissionLimitPeriod} (${c.submissionLimitScope})`
                        : "DISABLED"}
                    </strong>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
                  <button
                    onClick={() =>
                      handleDirectChitControl(c.id, { directChitEnabled: true, directChitPaused: false })
                    }
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-mono"
                  >
                    Enable Direct Chits
                  </button>
                  <button
                    onClick={() =>
                      handleDirectChitControl(c.id, { directChitEnabled: false, directChitPaused: false })
                    }
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-mono"
                  >
                    Disable Direct Chits
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ANNOUNCEMENTS */}
      {activeTab === "announcements" && (
        <div className="space-y-6 max-w-3xl">
          <form onSubmit={handlePublishAnnouncement} className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
            <h2 className="text-lg font-bold text-white">Publish Secretariat Announcement</h2>
            <input
              type="text"
              required
              value={annForm.title}
              onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
              placeholder="Announcement title"
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2 text-sm text-white"
            />
            <textarea
              rows={3}
              required
              value={annForm.message}
              onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })}
              placeholder="Announcement message..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2 text-sm text-white"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={annForm.scope}
                onChange={(e) => setAnnForm({ ...annForm, scope: e.target.value })}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="CONFERENCE">Conference-Wide</option>
                <option value="COMMITTEE">Committee-Specific</option>
                <option value="ROLE">Role-Specific</option>
              </select>
              {annForm.scope === "COMMITTEE" && (
                <select
                  value={annForm.committeeCode}
                  onChange={(e) => setAnnForm({ ...annForm, committeeCode: e.target.value })}
                  className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  <option value="UNCSW">UNCSW</option>
                  <option value="AIPPM">AIPPM</option>
                </select>
              )}
              {annForm.scope === "ROLE" && (
                <select
                  value={annForm.targetRole}
                  onChange={(e) => setAnnForm({ ...annForm, targetRole: e.target.value })}
                  className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  <option value="DEL">Delegates (DEL)</option>
                  <option value="EB">Executive Board (EB)</option>
                  <option value="SEC">Secretariat (SEC)</option>
                </select>
              )}
              <select
                value={annForm.priority}
                onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="NORMAL">Normal</option>
                <option value="IMPORTANT">Important</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#2E5AA7] text-white text-xs font-mono uppercase">
              Publish Announcement
            </button>
          </form>

          <div className="space-y-3">
            {announcements.map((a) => (
              <div key={a.id} className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
                <div className="flex justify-between text-sm font-bold text-white">
                  <span>{a.title}</span>
                  <span className="text-[10px] font-mono text-purple-300">
                    {a.scope} {a.committee?.code ? `(${a.committee.code})` : ""}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1">{a.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ANALYTICS */}
      {activeTab === "analytics" && (
        <div className="space-y-6">
          <h2 className="text-2xl font-bold text-white">Conference Analytics</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {committees.map((c: any) => {
              const commChits = chits.filter((ch) => ch.committee?.code === c.code);
              const commResolved = commChits.filter((ch) => ch.status === "RESOLVED").length;
              return (
                <div key={c.id} className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-2">
                  <div className="text-base font-bold text-white">{c.code}</div>
                  <div className="text-xs text-slate-300">Floor Chits: {commChits.length}</div>
                  <div className="text-xs text-slate-300">Direct Chits: {c._count?.directChits ?? 0}</div>
                  <div className="text-xs text-emerald-300">Resolved: {commResolved}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* AUDIT LOGS */}
      {activeTab === "audit" && (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-white">Immutable Audit Logs</h2>
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0B1526]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400 font-mono uppercase">
                <tr>
                  <th className="p-3">Time (IST)</th>
                  <th className="p-3">Actor</th>
                  <th className="p-3">Committee</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Target</th>
                  <th className="p-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {auditLogs.map((log: any) => (
                  <tr key={log.id} className={log.isOverride ? "bg-purple-950/20" : ""}>
                    <td className="p-3 font-mono text-[11px] text-slate-400">
                      {new Date(log.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </td>
                    <td className="p-3 text-white">
                      {log.actorName} <span className="text-slate-500">({log.actorRole})</span>
                    </td>
                    <td className="p-3 font-mono text-blue-300">{log.committeeCode || "-"}</td>
                    <td className="p-3 font-mono text-slate-200">{log.action}</td>
                    <td className="p-3 font-mono text-slate-400">{log.targetId || log.targetType}</td>
                    <td className="p-3 text-slate-300">{log.newValue || log.reason || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TEST THE PORTAL */}
      {activeTab === "test-portal" && <TestPortalPanel role="SEC" />}

      {/* SPREADSHEET SYNC (THE TATVA CORE GOOGLE SHEET) */}
      {activeTab === "spreadsheet-sync" && (
        <div className="space-y-6 max-w-4xl">
          <div className="p-6 rounded-2xl bg-[#0B1526] border border-blue-500/30 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.2em] text-blue-400">
                  CORE DELEGATE DATABASE BRIDGE
                </div>
                <h2 className="text-2xl font-bold text-white mt-1">
                  THE TATVĀ Core Spreadsheet Sync
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Synchronizes UNCSW, AIPPM, ALLOTMENTS, and DELEGATE_MASTER from the server-protected spreadsheet configuration into the Chit Portal.
                </p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-xs font-mono flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{sheetSyncInfo?.envConfigured ? "ENV PROTECTED · PRIVATE" : "WEBHOOK MODE"}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-[#070E1A] border border-slate-800">
                <div className="text-[11px] font-mono uppercase text-slate-400">Synced Delegates</div>
                <div className="text-xl font-bold text-white mt-1">
                  {sheetSyncInfo?.counts?.totalDelegates ?? 0}{" "}
                  <span className="text-xs font-mono text-slate-400">
                    ({sheetSyncInfo?.counts?.uncsw ?? 0} UNCSW · {sheetSyncInfo?.counts?.aippm ?? 0} AIPPM)
                  </span>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#070E1A] border border-slate-800">
                <div className="text-[11px] font-mono uppercase text-slate-400">Last Sync (IST)</div>
                <div className="text-xs font-mono text-emerald-300 mt-1.5">
                  {sheetSyncInfo?.lastSyncAt
                    ? new Date(sheetSyncInfo.lastSyncAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                    : "Not synced yet"}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#070E1A] border border-slate-800">
                <div className="text-[11px] font-mono uppercase text-slate-400">Apps Script Webhook</div>
                <div className="text-xs font-mono text-slate-200 mt-1.5">
                  {sheetSyncInfo?.webhookConfigured ? "CONFIGURED" : "ENDPOINT READY"}
                </div>
              </div>
            </div>

            {syncResultMsg && (
              <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-500/40 text-xs text-blue-200">
                {syncResultMsg}
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                disabled={syncBusy}
                onClick={async () => {
                  setSyncBusy(true);
                  setSyncResultMsg(null);
                  try {
                    const res = await fetch("/api/tatva/sheets-sync", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "pull_from_sheet" })
                    });
                    const d = await res.json();
                    setSyncResultMsg(
                      res.ok
                        ? `Pull Sync complete (${d.source}): ${d.created} created, ${d.updated} updated, ${d.skipped} skipped.`
                        : d.error || "Pull sync failed."
                    );
                    await loadAll();
                  } finally {
                    setSyncBusy(false);
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-mono uppercase font-semibold flex items-center gap-2"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? "animate-spin" : ""}`} />
                <span>Pull Sync from Google Sheet</span>
              </button>

              <button
                disabled={syncBusy}
                onClick={async () => {
                  setSyncBusy(true);
                  setSyncResultMsg(null);
                  try {
                    const res = await fetch("/api/tatva/sheets-sync", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "push_to_sheet" })
                    });
                    const d = await res.json();
                    setSyncResultMsg(
                      res.ok
                        ? `Pushed ${d.delegatesCount} delegates to THE TATVA Sheet (CHIT_PORTAL_SYNC).`
                        : d.error || "Push sync failed."
                    );
                  } finally {
                    setSyncBusy(false);
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-mono uppercase flex items-center gap-2"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Push Portal Data to Sheet</span>
              </button>
            </div>
          </div>

          {/* Direct Paste Sync from Sheet Tab */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSyncBusy(true);
              setSyncResultMsg(null);
              try {
                const lines = manualPasteText
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean);
                const parsed = lines
                  .filter((l, i) => !(i === 0 && l.toLowerCase().includes("delegate id")))
                  .map((line) => {
                    const cols = line.includes("\t") ? line.split("\t") : line.split(",");
                    // Supports copying UNCSW/AIPPM tab rows directly:
                    // S.No | Delegate ID | Portfolio | Delegate Name | Contact Number | Email | Institution | Allotment Status
                    const hasSno = /^\d+(\.\d+)?$/.test((cols[0] || "").trim());
                    const offset = hasSno ? 1 : 0;
                    return {
                      delegateId: (cols[offset] || "").trim(),
                      portfolio: (cols[offset + 1] || "").trim(),
                      fullName: (cols[offset + 2] || "").trim(),
                      mobile: (cols[offset + 3] || "").trim(),
                      email: (cols[offset + 4] || "").trim(),
                      institution: (cols[offset + 5] || "").trim(),
                      allotmentStatus: (cols[offset + 6] || "ALLOTTED").trim(),
                      committeeCode: manualPasteCommittee
                    };
                  })
                  .filter((r) => r.delegateId && r.email && r.fullName);

                const res = await fetch("/api/tatva/sheets-sync", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "sync_tatva_delegates", delegates: parsed })
                });
                const d = await res.json();
                setSyncResultMsg(
                  res.ok
                    ? `Synced ${parsed.length} rows (${manualPasteCommittee}): ${d.created} created, ${d.updated} updated.`
                    : d.error || "Sync failed."
                );
                if (res.ok) setManualPasteText("");
                await loadAll();
              } finally {
                setSyncBusy(false);
              }
            }}
            className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">Direct Paste Sync from UNCSW / AIPPM Sheet Tabs</h3>
                <p className="text-xs text-slate-400">
                  Copy rows directly from the UNCSW or AIPPM tabs of THE TATVA spreadsheet and paste below to sync immediately.
                </p>
              </div>
              <select
                value={manualPasteCommittee}
                onChange={(e) => setManualPasteCommittee(e.target.value as "UNCSW" | "AIPPM")}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="UNCSW">UNCSW</option>
                <option value="AIPPM">AIPPM</option>
              </select>
            </div>
            <textarea
              rows={4}
              value={manualPasteText}
              onChange={(e) => setManualPasteText(e.target.value)}
              placeholder="Paste tab-separated or CSV rows copied from THE TATVA -> UNCSW or AIPPM sheet..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 p-3 text-xs font-mono text-white"
            />
            <button
              type="submit"
              disabled={syncBusy || !manualPasteText.trim()}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-mono uppercase font-semibold"
            >
              Sync Pasted Rows
            </button>
          </form>
        </div>
      )}

      {/* SYSTEM SETTINGS & EMERGENCY LOCKDOWN */}
      {activeTab === "settings" && (
        <div className="space-y-6 max-w-2xl">
          <div className="p-6 rounded-2xl bg-[#0B1526] border border-red-500/30 space-y-4">
            <h2 className="text-xl font-bold text-red-300">Emergency Conference Lockdown</h2>
            <p className="text-xs text-slate-300">
              Activating Emergency Lockdown immediately disables all new chit submissions, closes active Chit Floors, and publishes an urgent conference-wide notice while preserving all existing records.
            </p>
            <input
              type="text"
              value={lockReason}
              onChange={(e) => setLockReason(e.target.value)}
              placeholder="Reason for lockdown (displayed to all users)"
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2.5 text-sm text-white"
            />
            {lockdown.active ? (
              <button
                onClick={() => handleToggleLockdown(false)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono uppercase font-semibold"
              >
                Lift Emergency Lockdown
              </button>
            ) : (
              <button
                onClick={() => handleToggleLockdown(true)}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-mono uppercase font-semibold"
              >
                Activate Emergency Lockdown
              </button>
            )}
          </div>
        </div>
      )}
    </TatvaShell>
  );
}
