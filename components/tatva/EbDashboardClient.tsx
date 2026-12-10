"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  Inbox,
  Layers,
  Users,
  Megaphone,
  BarChart3,
  Sliders,
  FlaskConical,
  Settings,
  Plus,
  Search,
  Download,
  CheckSquare,
  Square,
  Edit3
} from "lucide-react";
import TatvaShell, { TatvaNavItem, TatvaNotificationItem } from "./TatvaShell";
import { ChitStatusBadge, FloorStatusBadge, PriorityBadge } from "./TatvaStatusBadge";
import ChitDetailModal, { TatvaChitRecord } from "./ChitDetailModal";
import TestPortalPanel from "./TestPortalPanel";

interface EbUser {
  id: string;
  userCode: string;
  fullName: string;
  email: string;
  role: string;
  portfolio?: string | null;
  ebTitle?: string | null;
  ebTier?: string | null;
  committee?: {
    id: string;
    code: string;
    name: string;
    chairpersonName?: string | null;
    deputyChairName?: string | null;
    directChitEnabled: boolean;
    directChitPaused: boolean;
    directChitInstructions?: string | null;
  } | null;
}

export default function EbDashboardClient({ initialUser }: { initialUser: EbUser }) {
  const [user, setUser] = useState<EbUser>(initialUser);
  const [activeTab, setActiveTab] = useState("overview");
  const [chits, setChits] = useState<TatvaChitRecord[]>([]);
  const [floors, setFloors] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [committee, setCommittee] = useState<any>(initialUser.committee || null);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<TatvaNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lockdown, setLockdown] = useState<{ active: boolean; reason: string }>({ active: false, reason: "" });
  const [selectedChit, setSelectedChit] = useState<TatvaChitRecord | null>(null);

  // Inbox Filters & Bulk Selection
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [floorFilter, setFloorFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Create / Edit Floor Modal State
  const [showFloorForm, setShowFloorForm] = useState(false);
  const [editingFloorId, setEditingFloorId] = useState<string | null>(null);
  const [floorForm, setFloorForm] = useState({
    name: "",
    description: "",
    instructions: "",
    status: "OPEN",
    visibility: "VISIBLE",
    maxLength: 2000,
    submissionLimit: "",
    scheduledOpenAt: "",
    scheduledCloseAt: ""
  });

  // Permissions & Limits State
  const [permForm, setPermForm] = useState({
    internalNotesEbVisibility: "ENTIRE_EB",
    internalNotesSecAccess: true,
    submissionLimitEnabled: false,
    submissionLimitCount: 5,
    submissionLimitPeriod: "SESSION",
    submissionLimitScope: "ALL_FLOORS",
    submissionLimitWindowMins: 120
  });
  const [permFeedback, setPermFeedback] = useState<string | null>(null);

  // Announcement form
  const [annForm, setAnnForm] = useState({ title: "", message: "", priority: "NORMAL", isPinned: false });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam) setActiveTab(tabParam);
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [meRes, chitsRes, floorsRes, membersRes, permRes, annRes, notifRes] = await Promise.all([
        fetch("/api/tatva/auth/me"),
        fetch("/api/tatva/chits"),
        fetch("/api/tatva/floors"),
        fetch("/api/tatva/committee/members"),
        fetch("/api/tatva/committee/permissions"),
        fetch("/api/tatva/announcements"),
        fetch("/api/tatva/notifications")
      ]);

      if (meRes.ok) {
        const me = await meRes.json();
        if (me.user) setUser((prev) => ({ ...prev, ...me.user }));
        if (me.lockdown) setLockdown(me.lockdown);
      }
      if (chitsRes.ok) {
        const cData = await chitsRes.json();
        setChits(cData.chits || []);
        if (selectedChit) {
          const updated = (cData.chits || []).find((c: TatvaChitRecord) => c.id === selectedChit.id);
          if (updated) setSelectedChit(updated);
        }
      }
      if (floorsRes.ok) setFloors((await floorsRes.json()).floors || []);
      if (membersRes.ok) {
        const mData = await membersRes.json();
        setMembers(mData.members || []);
        if (mData.committee) setCommittee(mData.committee);
      }
      if (permRes.ok) {
        const pData = await permRes.json();
        if (pData.committee) {
          setCommittee(pData.committee);
          setPermForm({
            internalNotesEbVisibility: pData.committee.internalNotesEbVisibility || "ENTIRE_EB",
            internalNotesSecAccess: Boolean(pData.committee.internalNotesSecAccess),
            submissionLimitEnabled: Boolean(pData.committee.submissionLimitEnabled),
            submissionLimitCount: pData.committee.submissionLimitCount || 5,
            submissionLimitPeriod: pData.committee.submissionLimitPeriod || "SESSION",
            submissionLimitScope: pData.committee.submissionLimitScope || "ALL_FLOORS",
            submissionLimitWindowMins: pData.committee.submissionLimitWindowMins || 120
          });
        }
      }
      if (annRes.ok) setAnnouncements((await annRes.json()).announcements || []);
      if (notifRes.ok) {
        const nData = await notifRes.json();
        setNotifications(nData.notifications || []);
        setUnreadCount(nData.unreadCount || 0);
      }
    } catch {
      // silent retry
    }
  }, [selectedChit]);

  useEffect(() => {
    loadAll();
    const interval = setInterval(loadAll, 8000);
    return () => clearInterval(interval);
  }, [loadAll]);

  const handleMarkAllRead = async () => {
    await fetch("/api/tatva/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true })
    });
    loadAll();
  };

  const isChairperson =
    user.ebTier === "CHAIRPERSON" ||
    ((user.ebTitle || "").toLowerCase().includes("chair") && !(user.ebTitle || "").toLowerCase().includes("deputy")) ||
    (user.ebTitle || "").toLowerCase() === "moderator";

  const canCreateFloors =
    isChairperson ||
    user.ebTier === "DEPUTY_CHAIRPERSON" ||
    (user.ebTitle || "").toLowerCase().includes("deputy");

  const handleSaveFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: floorForm.name,
      description: floorForm.description,
      instructions: floorForm.instructions || null,
      status: floorForm.status,
      visibility: floorForm.visibility,
      maxLength: Number(floorForm.maxLength) || 2000,
      submissionLimit: floorForm.submissionLimit ? Number(floorForm.submissionLimit) : null,
      scheduledOpenAt: floorForm.scheduledOpenAt ? new Date(floorForm.scheduledOpenAt).toISOString() : null,
      scheduledCloseAt: floorForm.scheduledCloseAt ? new Date(floorForm.scheduledCloseAt).toISOString() : null
    };

    const url = editingFloorId ? `/api/tatva/floors/${editingFloorId}` : "/api/tatva/floors";
    const method = editingFloorId ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      setShowFloorForm(false);
      setEditingFloorId(null);
      setFloorForm({
        name: "",
        description: "",
        instructions: "",
        status: "OPEN",
        visibility: "VISIBLE",
        maxLength: 2000,
        submissionLimit: "",
        scheduledOpenAt: "",
        scheduledCloseAt: ""
      });
      loadAll();
    } else {
      const d = await res.json();
      alert(d.error || "Failed to save Chit Floor.");
    }
  };

  const handleFloorStatusChange = async (floorId: string, status: string) => {
    const res = await fetch(`/api/tatva/floors/${floorId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status })
    });
    if (!res.ok) {
      const d = await res.json();
      alert(d.error || "Unable to update floor status.");
    }
    loadAll();
  };

  const handleBulkFloorAction = async (action: "OPEN_ALL" | "CLOSE_ALL" | "PAUSE_ALL") => {
    if (!confirm(`Confirm ${action.replace("_", " ")} for all non-archived floors in ${committee?.code}?`)) {
      return;
    }
    const res = await fetch("/api/tatva/floors/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action })
    });
    if (!res.ok) {
      const d = await res.json();
      alert(d.error || "Bulk action failed.");
    }
    loadAll();
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm(`Confirm saving updated Chit Permissions & Submission Limits for ${committee?.code}? This action is audited.`)) {
      return;
    }
    setPermFeedback(null);
    const res = await fetch("/api/tatva/committee/permissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(permForm)
    });
    if (res.ok) {
      setPermFeedback("Committee permissions & submission limits updated and logged.");
      loadAll();
    } else {
      const d = await res.json();
      alert(d.error || "Failed to update permissions.");
    }
  };

  const handleBulkChitAction = async (action: "MARK_UNDER_REVIEW" | "RESOLVE") => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Apply ${action.replace(/_/g, " ")} to ${selectedIds.length} selected chits?`)) return;
    await Promise.all(
      selectedIds.map((id) =>
        fetch(`/api/tatva/chits/${id}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action })
        })
      )
    );
    setSelectedIds([]);
    loadAll();
  };

  const exportChitsCsv = (rows: TatvaChitRecord[]) => {
    const headers = ["Chit ID", "Committee", "Sender", "Portfolio", "Floor", "Subject", "Status", "Created At"];
    const csvRows = [
      headers.join(","),
      ...rows.map((r) =>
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
    a.download = `tatva-${committee?.code || "eb"}-chits.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/tatva/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(annForm)
    });
    if (res.ok) {
      setAnnForm({ title: "", message: "", priority: "NORMAL", isPinned: false });
      loadAll();
    }
  };

  const ebOfficers = members.filter((m) => m.role === "EB" || m.role === "SEC");
  const delegates = members.filter((m) => m.role === "DEL");

  const filteredInbox = chits.filter((c) => {
    if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
    if (floorFilter !== "ALL" && c.floorNameSnapshot !== floorFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.chitCode.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.senderName.toLowerCase().includes(q) ||
        (c.portfolioSnapshot || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingCount = chits.filter((c) =>
    ["SUBMITTED", "RECEIVED", "UNDER_REVIEW", "REOPENED"].includes(c.status)
  ).length;
  const resolvedCount = chits.filter((c) => c.status === "RESOLVED").length;
  const forwardedCount = chits.filter((c) =>
    ["FORWARDED_TO_SEC", "UNDER_SEC_REVIEW"].includes(c.status)
  ).length;
  const activeFloorsCount = floors.filter((f) => f.status === "OPEN").length;
  const closedFloorsCount = floors.filter((f) => f.status === "CLOSED").length;

  const navItems: TatvaNavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "inbox", label: "Chit Inbox", icon: Inbox, badge: chits.length },
    { id: "floors", label: "Chit Floor Manager", icon: Layers, badge: activeFloorsCount },
    { id: "delegates", label: "Delegate Directory", icon: Users, badge: delegates.length },
    { id: "announcements", label: "Announcements", icon: Megaphone },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    { id: "permissions", label: "Chit Permissions & Limits", icon: Sliders },
    { id: "test-portal", label: "TEST THE PORTAL", icon: FlaskConical },
    { id: "settings", label: "Settings", icon: Settings }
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
        viewerRole="EB"
        assignableMembers={ebOfficers}
        onClose={() => setSelectedChit(null)}
        onActionSuccess={loadAll}
      />

      {/* OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800">
            <div className="text-xs font-mono uppercase tracking-[0.2em] text-blue-400">
              EXECUTIVE BOARD COMMAND CENTRE
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1">
              {committee?.code} — {committee?.name}
            </h1>
            <div className="mt-3 flex flex-wrap gap-3 text-xs font-mono text-slate-300">
              <span>Chairperson: <strong>{committee?.chairpersonName || user.fullName}</strong></span>
              <span>·</span>
              <span>Deputy Chair: <strong>{committee?.deputyChairName || "Assigned EB"}</strong></span>
              <span>·</span>
              <span>Registered Delegates: <strong>{delegates.length}</strong></span>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-slate-400">Total Chits</div>
              <div className="text-2xl font-bold text-white mt-1">{chits.length}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-amber-400">Pending</div>
              <div className="text-2xl font-bold text-amber-300 mt-1">{pendingCount}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-emerald-400">Resolved</div>
              <div className="text-2xl font-bold text-emerald-300 mt-1">{resolvedCount}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-purple-400">Forwarded</div>
              <div className="text-2xl font-bold text-purple-300 mt-1">{forwardedCount}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-blue-400">Active / Closed Floors</div>
              <div className="text-2xl font-bold text-blue-300 mt-1">
                {activeFloorsCount} / {closedFloorsCount}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-[11px] font-mono uppercase text-slate-400">Direct Chits</div>
              <div className="text-xs font-mono font-bold mt-2 text-slate-200">
                {committee?.directChitEnabled && !committee?.directChitPaused ? "ACTIVE (PRIVATE TO DEL)" : "DISABLED"}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CHIT INBOX */}
      {activeTab === "inbox" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">Committee Chit Inbox ({committee?.code})</h2>
              <p className="text-xs text-slate-400">Manage committee floor Chits submitted to the Executive Board.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedIds.length > 0 && (
                <>
                  <button
                    onClick={() => handleBulkChitAction("MARK_UNDER_REVIEW")}
                    className="px-3 py-1.5 rounded-xl bg-blue-600/20 border border-blue-500/40 text-blue-300 text-xs font-mono"
                  >
                    Mark Review ({selectedIds.length})
                  </button>
                  <button
                    onClick={() => handleBulkChitAction("RESOLVE")}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-mono"
                  >
                    Resolve ({selectedIds.length})
                  </button>
                </>
              )}
              <button
                onClick={() => exportChitsCsv(filteredInbox)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Chit ID, delegate, portfolio, subject..."
                className="w-full rounded-xl bg-[#0B1526] border border-slate-700 pl-9 pr-3 py-2 text-xs text-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="SUBMITTED">New / Submitted</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="REPLIED">Replied</option>
              <option value="FORWARDED_TO_SEC">Forwarded to SEC</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DECLINED">Declined</option>
              <option value="REOPENED">Reopened</option>
            </select>
            <select
              value={floorFilter}
              onChange={(e) => setFloorFilter(e.target.value)}
              className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All Chit Floors</option>
              {floors.map((f) => (
                <option key={f.id} value={f.name}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            {filteredInbox.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#0B1526] border border-slate-800 text-center text-xs text-slate-400">
                No chits match the selected filters.
              </div>
            ) : (
              filteredInbox.map((c) => {
                const isSelected = selectedIds.includes(c.id);
                return (
                  <div
                    key={c.id}
                    className="p-4 rounded-2xl bg-[#0B1526] hover:bg-[#0F1C34] border border-slate-800 flex items-start gap-3 transition-colors"
                  >
                    <button
                      onClick={() =>
                        setSelectedIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                      className="mt-1 text-slate-400 hover:text-blue-400"
                    >
                      {isSelected ? <CheckSquare className="w-4 h-4 text-blue-400" /> : <Square className="w-4 h-4" />}
                    </button>
                    <button onClick={() => setSelectedChit(c)} className="flex-1 text-left min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-bold text-blue-400">{c.chitCode}</span>
                          <ChitStatusBadge status={c.status} />
                          <PriorityBadge priority={c.priority} />
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {c.floorNameSnapshot}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {new Date(c.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-white mt-1.5">{c.subject}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {c.senderName} ({c.portfolioSnapshot || c.senderCode})
                        {c.assignedTo && ` · Assigned: ${c.assignedTo.fullName}`}
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* CHIT FLOOR MANAGER */}
      {activeTab === "floors" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">Chit Floor Manager ({committee?.code})</h2>
              <p className="text-xs text-slate-400">
                Chairperson &amp; Deputy Chairperson can create custom Chit Floors. Floor closure &amp; override controls require Chairperson or SEC clearance.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canCreateFloors && (
                <button
                  onClick={() => {
                    setEditingFloorId(null);
                    setShowFloorForm(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 text-white text-xs font-mono uppercase flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Custom Floor</span>
                </button>
              )}
              {isChairperson && (
                <>
                  <button
                    onClick={() => handleBulkFloorAction("OPEN_ALL")}
                    className="px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-xs font-mono uppercase"
                  >
                    Open All
                  </button>
                  <button
                    onClick={() => handleBulkFloorAction("PAUSE_ALL")}
                    className="px-3 py-2 rounded-xl bg-amber-950/60 border border-amber-500/30 text-amber-300 text-xs font-mono uppercase"
                  >
                    Pause All
                  </button>
                  <button
                    onClick={() => handleBulkFloorAction("CLOSE_ALL")}
                    className="px-3 py-2 rounded-xl bg-red-950/60 border border-red-500/30 text-red-300 text-xs font-mono uppercase"
                  >
                    Close All
                  </button>
                </>
              )}
            </div>
          </div>

          {showFloorForm && (
            <form onSubmit={handleSaveFloor} className="p-6 rounded-2xl bg-[#0B1526] border border-blue-500/40 space-y-4">
              <h3 className="text-base font-bold text-white">
                {editingFloorId ? "Edit Chit Floor" : "Create New Custom Chit Floor"}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Chit Floor Name *</label>
                  <input
                    type="text"
                    required
                    value={floorForm.name}
                    onChange={(e) => setFloorForm({ ...floorForm, name: e.target.value })}
                    placeholder="e.g. Request for Clarification"
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Initial Status</label>
                  <select
                    value={floorForm.status}
                    onChange={(e) => setFloorForm({ ...floorForm, status: e.target.value })}
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-sm text-white"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="CLOSED">CLOSED</option>
                    <option value="PAUSED">PAUSED</option>
                    <option value="SCHEDULED">SCHEDULED</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  value={floorForm.description}
                  onChange={(e) => setFloorForm({ ...floorForm, description: e.target.value })}
                  className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Instructions</label>
                <input
                  type="text"
                  value={floorForm.instructions}
                  onChange={(e) => setFloorForm({ ...floorForm, instructions: e.target.value })}
                  className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#2E5AA7] text-white text-xs font-mono uppercase">
                  Save Floor
                </button>
                <button
                  type="button"
                  onClick={() => setShowFloorForm(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-mono uppercase"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {floors.map((f) => (
              <div key={f.id} className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-white">{f.name}</h3>
                      {f.secOverride && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950/60 text-purple-300 border border-purple-500/30">
                          SEC LOCKED
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{f.description}</p>
                  </div>
                  <FloorStatusBadge status={f.status} />
                </div>

                <div className="flex items-center gap-4 text-xs font-mono text-slate-400">
                  <span>Total: <strong className="text-white">{f.stats?.total || 0}</strong></span>
                  <span>Pending: <strong className="text-amber-300">{f.stats?.pending || 0}</strong></span>
                  <span>Resolved: <strong className="text-emerald-300">{f.stats?.resolved || 0}</strong></span>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
                  {isChairperson && (
                    <>
                      <button
                        onClick={() => handleFloorStatusChange(f.id, "OPEN")}
                        className="px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono"
                      >
                        Open
                      </button>
                      <button
                        onClick={() => handleFloorStatusChange(f.id, "PAUSED")}
                        className="px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-500/30 text-amber-300 text-[11px] font-mono"
                      >
                        Pause
                      </button>
                      <button
                        onClick={() => handleFloorStatusChange(f.id, "CLOSED")}
                        className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/30 text-red-300 text-[11px] font-mono"
                      >
                        Close
                      </button>
                      <button
                        onClick={() => handleFloorStatusChange(f.id, "ARCHIVED")}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-mono"
                      >
                        Archive
                      </button>
                    </>
                  )}
                  {canCreateFloors && (
                    <button
                      onClick={() => {
                        setEditingFloorId(f.id);
                        setFloorForm({
                          name: f.name,
                          description: f.description,
                          instructions: f.instructions || "",
                          status: f.status,
                          visibility: f.visibility,
                          maxLength: f.maxLength,
                          submissionLimit: f.submissionLimit ? String(f.submissionLimit) : "",
                          scheduledOpenAt: "",
                          scheduledCloseAt: ""
                        });
                        setShowFloorForm(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-blue-950/60 border border-blue-500/30 text-blue-300 text-[11px] font-mono flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CHIT PERMISSIONS & LIMITS (Section 11.6) */}
      {activeTab === "permissions" && (
        <form onSubmit={handleSavePermissions} className="space-y-6 max-w-2xl">
          <div>
            <h2 className="text-2xl font-bold text-white">Chit Permissions &amp; Limits ({committee?.code})</h2>
            <p className="text-xs text-slate-400">
              Configure internal EB note visibility and delegate submission limits. Every change is audited.
            </p>
          </div>

          {permFeedback && (
            <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200">
              {permFeedback}
            </div>
          )}

          {/* Internal Note Visibility */}
          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
            <div className="text-xs font-mono uppercase tracking-wider text-blue-400 font-bold">
              INTERNAL NOTE VISIBILITY
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">EB Visibility Scope</label>
                <select
                  value={permForm.internalNotesEbVisibility}
                  onChange={(e) => setPermForm({ ...permForm, internalNotesEbVisibility: e.target.value })}
                  className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-sm text-white"
                >
                  <option value="ENTIRE_EB">Entire Committee EB</option>
                  <option value="ASSIGNED_ONLY">Assigned EB Member Only</option>
                </select>
              </div>
              <label className="flex items-center gap-3 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permForm.internalNotesSecAccess}
                  onChange={(e) => setPermForm({ ...permForm, internalNotesSecAccess: e.target.checked })}
                  className="rounded border-slate-600"
                />
                <span>Allow SEC Access to Internal EB Notes</span>
              </label>
            </div>
          </div>

          {/* Delegate Submission Limits */}
          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
            <div className="text-xs font-mono uppercase tracking-wider text-blue-400 font-bold">
              DELEGATE SUBMISSION LIMITS
            </div>
            <label className="flex items-center gap-3 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={permForm.submissionLimitEnabled}
                onChange={(e) => setPermForm({ ...permForm, submissionLimitEnabled: e.target.checked })}
                className="rounded border-slate-600"
              />
              <span>Enable Delegate Chit Submission Limits</span>
            </label>

            {permForm.submissionLimitEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Max Chits</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={permForm.submissionLimitCount}
                    onChange={(e) => setPermForm({ ...permForm, submissionLimitCount: Number(e.target.value) })}
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Reset Period</label>
                  <select
                    value={permForm.submissionLimitPeriod}
                    onChange={(e) => setPermForm({ ...permForm, submissionLimitPeriod: e.target.value })}
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="HOURLY">Per Hour</option>
                    <option value="SESSION">Per Session</option>
                    <option value="DAILY">Per Day</option>
                    <option value="CUSTOM">Custom Window</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">Limit Scope</label>
                  <select
                    value={permForm.submissionLimitScope}
                    onChange={(e) => setPermForm({ ...permForm, submissionLimitScope: e.target.value })}
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="ALL_FLOORS">Shared Across All Floors</option>
                    <option value="PER_FLOOR">Per Floor</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 text-white text-xs font-mono uppercase font-semibold"
          >
            Save Permissions &amp; Limits
          </button>
        </form>
      )}

      {/* TEST THE PORTAL */}
      {activeTab === "test-portal" && (
        <TestPortalPanel role="EB" committeeCode={committee?.code} />
      )}

      {/* DELEGATE DIRECTORY */}
      {activeTab === "delegates" && (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-white">Delegate Directory ({committee?.code})</h2>
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-[#0B1526]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400 font-mono uppercase">
                <tr>
                  <th className="p-3.5">Delegate ID</th>
                  <th className="p-3.5">Name</th>
                  <th className="p-3.5">Portfolio</th>
                  <th className="p-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {delegates.map((d) => (
                  <tr key={d.id}>
                    <td className="p-3.5 font-mono text-blue-300">{d.userCode}</td>
                    <td className="p-3.5 font-semibold text-white">{d.fullName}</td>
                    <td className="p-3.5 text-slate-300">{d.portfolio || "-"}</td>
                    <td className="p-3.5 font-mono text-emerald-400">{d.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ANNOUNCEMENTS */}
      {activeTab === "announcements" && (
        <div className="space-y-6 max-w-3xl">
          <form onSubmit={handlePublishAnnouncement} className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
            <h2 className="text-lg font-bold text-white">Publish Committee Announcement ({committee?.code})</h2>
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
              placeholder="Write your announcement for committee delegates..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2 text-sm text-white"
            />
            <div className="flex items-center justify-between">
              <select
                value={annForm.priority}
                onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="NORMAL">Normal Priority</option>
                <option value="IMPORTANT">Important</option>
                <option value="URGENT">Urgent</option>
              </select>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#2E5AA7] text-white text-xs font-mono uppercase">
                Publish Announcement
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {announcements.map((a) => (
              <div key={a.id} className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800">
                <div className="flex justify-between text-sm font-bold text-white">
                  <span>{a.title}</span>
                  <span className="text-[10px] font-mono text-blue-300">{a.scope}</span>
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
          <h2 className="text-2xl font-bold text-white">Committee Analytics ({committee?.code})</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
              <h3 className="text-sm font-mono uppercase text-slate-400">Chits by Floor</h3>
              {floors.map((f) => (
                <div key={f.id} className="flex items-center justify-between text-xs border-b border-slate-800/60 pb-2">
                  <span className="text-slate-200">{f.name}</span>
                  <span className="font-mono text-blue-300">{f.stats?.total || 0}</span>
                </div>
              ))}
            </div>
            <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
              <h3 className="text-sm font-mono uppercase text-slate-400">Operational Summary</h3>
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Total Floor Chits</span>
                <span className="font-mono text-white">{chits.length}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Aggregate Direct Chit Count (Content Private)</span>
                <span className="font-mono text-white">{committee?._count?.directChits ?? 0}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Resolution Rate</span>
                <span className="font-mono text-emerald-300">
                  {chits.length > 0 ? Math.round((resolvedCount / chits.length) * 100) : 0}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {activeTab === "settings" && (
        <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3 max-w-2xl">
          <h2 className="text-xl font-bold text-white">Executive Board Profile &amp; Clearance</h2>
          <p className="text-xs text-slate-300">
            Name: {user.fullName} ({user.email}) · Committee: {committee?.code} · Tier:{" "}
            <strong className="text-blue-300">{user.ebTier || user.ebTitle}</strong>
          </p>
          <p className="text-xs text-slate-400">
            Note: Executive Board accounts cannot access delegate-to-delegate Direct Chit records. Role assignments are managed by the Secretariat.
          </p>
        </div>
      )}
    </TatvaShell>
  );
}
