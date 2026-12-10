"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  Send,
  MessageSquarePlus,
  FileText,
  Bell,
  Megaphone,
  Building2,
  User,
  HelpCircle,
  Save,
  Trash2,
  CheckCircle2,
  Lock,
  Flag,
  Eye
} from "lucide-react";
import TatvaShell, { TatvaNavItem, TatvaNotificationItem } from "./TatvaShell";
import { ChitStatusBadge, FloorStatusBadge } from "./TatvaStatusBadge";
import ChitDetailModal, { TatvaChitRecord } from "./ChitDetailModal";

interface DelUser {
  id: string;
  userCode: string;
  fullName: string;
  email: string;
  mobile?: string | null;
  role: string;
  portfolio?: string | null;
  status: string;
  createdAt: string;
  lastLoginAt?: string | null;
  committee?: {
    id: string;
    code: string;
    name: string;
    description?: string | null;
    chairpersonName?: string | null;
    deputyChairName?: string | null;
    directChitEnabled: boolean;
    directChitPaused: boolean;
    directChitInstructions?: string | null;
  } | null;
}

interface FloorItem {
  id: string;
  name: string;
  description: string;
  instructions?: string | null;
  status: string;
  visibility: string;
  maxLength: number;
  submissionLimit?: number | null;
}

export default function DelDashboardClient({ initialUser }: { initialUser: DelUser }) {
  const [user, setUser] = useState<DelUser>(initialUser);
  const [activeTab, setActiveTab] = useState("overview");
  const [floors, setFloors] = useState<FloorItem[]>([]);
  const [chits, setChits] = useState<TatvaChitRecord[]>([]);
  const [directChits, setDirectChits] = useState<any[]>([]);
  const [eligibleRecipients, setEligibleRecipients] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<TatvaNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [lockdown, setLockdown] = useState<{ active: boolean; reason: string }>({ active: false, reason: "" });
  const [selectedChit, setSelectedChit] = useState<TatvaChitRecord | null>(null);

  // Chit Floor Submission State
  const [selectedFloor, setSelectedFloor] = useState<FloorItem | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Direct Chit State (Delegate-to-Delegate)
  const [dcSubTab, setDcSubTab] = useState<"received" | "sent" | "compose">("received");
  const [dcRecipientId, setDcRecipientId] = useState("");
  const [dcSubject, setDcSubject] = useState("");
  const [dcMessage, setDcMessage] = useState("");
  const [selectedDc, setSelectedDc] = useState<any>(null);
  const [dcReply, setDcReply] = useState("");
  const [flagReason, setFlagReason] = useState("");
  const [showFlagInput, setShowFlagInput] = useState(false);

  // Read ?tab= from URL on mount for deep-linking (e.g. /tatva/floors -> /tatva/del?tab=submit)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam) setActiveTab(tabParam);
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [meRes, floorsRes, chitsRes, dcRes, annRes, notifRes, draftsRes] = await Promise.all([
        fetch("/api/tatva/auth/me"),
        fetch("/api/tatva/floors"),
        fetch("/api/tatva/chits"),
        fetch("/api/tatva/direct-chits"),
        fetch("/api/tatva/announcements"),
        fetch("/api/tatva/notifications"),
        fetch("/api/tatva/drafts")
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData.user) setUser((prev) => ({ ...prev, ...meData.user }));
        if (meData.lockdown) setLockdown(meData.lockdown);
      }
      if (floorsRes.ok) setFloors((await floorsRes.json()).floors || []);
      if (chitsRes.ok) {
        const cData = await chitsRes.json();
        setChits(cData.chits || []);
        if (selectedChit) {
          const updated = (cData.chits || []).find((c: TatvaChitRecord) => c.id === selectedChit.id);
          if (updated) setSelectedChit(updated);
        }
      }
      if (dcRes.ok) {
        const dcData = await dcRes.json();
        setDirectChits(dcData.directChits || []);
        setEligibleRecipients(dcData.eligibleRecipients || []);
        if (selectedDc) {
          const updatedDc = (dcData.directChits || []).find((d: any) => d.id === selectedDc.id);
          if (updatedDc) setSelectedDc(updatedDc);
        }
      }
      if (annRes.ok) setAnnouncements((await annRes.json()).announcements || []);
      if (notifRes.ok) {
        const nData = await notifRes.json();
        setNotifications(nData.notifications || []);
        setUnreadCount(nData.unreadCount || 0);
      }
      if (draftsRes.ok) setDrafts((await draftsRes.json()).drafts || []);
    } catch {
      // silent polling retry
    }
  }, [selectedChit, selectedDc]);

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

  const handleSubmitChit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitFeedback(null);
    setSubmitting(true);
    try {
      const idempotencyKey = `${user.id}-FLOOR-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch("/api/tatva/chits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chitType: "FLOOR",
          floorId: selectedFloor?.id,
          subject,
          message,
          idempotencyKey
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitFeedback({ type: "err", text: data.error || "Submission failed." });
      } else {
        setSubmitFeedback({
          type: "ok",
          text: `Chit ${data.chit.chitCode} submitted successfully!`
        });
        setSubject("");
        setMessage("");
        setSelectedFloor(null);
        await loadAll();
      }
    } catch {
      setSubmitFeedback({ type: "err", text: "Network error while submitting chit." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDraft = async () => {
    await fetch("/api/tatva/drafts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chitType: "FLOOR",
        floorId: selectedFloor?.id || null,
        subject,
        message
      })
    });
    setSubmitFeedback({ type: "ok", text: "Draft saved to your account." });
    loadAll();
  };

  const handleDeleteDraft = async (id: string) => {
    await fetch(`/api/tatva/drafts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    loadAll();
  };

  const handleSendDirectChit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/tatva/direct-chits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: dcRecipientId,
          subject: dcSubject,
          message: dcMessage
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitFeedback({ type: "err", text: data.error || "Failed to send Direct Chit." });
      } else {
        setSubmitFeedback({
          type: "ok",
          text: `Direct Chit ${data.directChit.directChitCode} delivered.`
        });
        setDcSubject("");
        setDcMessage("");
        setDcSubTab("sent");
        await loadAll();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDirectChit = async (dc: any) => {
    setSelectedDc(dc);
    setShowFlagInput(false);
    if (dc.recipientId === user.id && !dc.isRead) {
      await fetch(`/api/tatva/direct-chits/${dc.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MARK_READ" })
      });
      loadAll();
    }
  };

  const handleDirectChitAction = async (dcId: string, payload: Record<string, any>) => {
    const res = await fetch(`/api/tatva/direct-chits/${dcId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      setDcReply("");
      setFlagReason("");
      setShowFlagInput(false);
      await loadAll();
    } else {
      const d = await res.json();
      alert(d.error || "Action failed.");
    }
  };

  // Delegate Statistics
  const totalSubmitted = chits.length;
  const pendingCount = chits.filter((c) =>
    ["SUBMITTED", "RECEIVED", "UNDER_REVIEW", "REPLIED", "REOPENED"].includes(c.status)
  ).length;
  const resolvedCount = chits.filter((c) => c.status === "RESOLVED").length;
  const forwardedCount = chits.filter((c) =>
    ["FORWARDED_TO_SEC", "UNDER_SEC_REVIEW"].includes(c.status)
  ).length;

  const receivedDcs = directChits.filter((d) => d.recipientId === user.id);
  const sentDcs = directChits.filter((d) => d.senderId === user.id);
  const unreadDcCount = receivedDcs.filter((d) => !d.isRead).length;
  const directAvailable = Boolean(user.committee?.directChitEnabled && !user.committee?.directChitPaused);

  const navItems: TatvaNavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "submit", label: "Submit a Chit (Floors)", icon: Send },
    { id: "direct", label: "Direct Chits", icon: MessageSquarePlus, badge: unreadDcCount || receivedDcs.length },
    { id: "my-chits", label: "My Chits", icon: FileText, badge: totalSubmitted },
    { id: "notifications", label: "Notifications", icon: Bell, badge: unreadCount },
    { id: "announcements", label: "Announcements", icon: Megaphone, badge: announcements.length },
    { id: "committee", label: "Committee Info", icon: Building2 },
    { id: "profile", label: "Profile", icon: User },
    { id: "help", label: "Help & Privacy", icon: HelpCircle }
  ];

  return (
    <TatvaShell
      user={user}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={(t) => {
        setActiveTab(t);
        setSubmitFeedback(null);
      }}
      notifications={notifications}
      unreadCount={unreadCount}
      onMarkAllRead={handleMarkAllRead}
      onRefresh={loadAll}
      lockdown={lockdown}
    >
      <ChitDetailModal
        chit={selectedChit}
        viewerRole="DEL"
        onClose={() => setSelectedChit(null)}
        onActionSuccess={loadAll}
      />

      {/* OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 shadow-xl">
            <div
              style={{ fontFamily: "var(--font-cinzel), Cinzel, serif" }}
              className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400"
            >
              THE TATVĀ · 20 DECEMBER 2026
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1">
              Welcome, {user.fullName}.
            </h1>
            <div className="mt-3 flex flex-wrap gap-3 text-xs font-mono">
              <span className="px-3 py-1 rounded-lg bg-[#070E1A] border border-slate-700 text-slate-200">
                Committee: <strong className="text-blue-300">{user.committee?.code || "N/A"}</strong>
              </span>
              <span className="px-3 py-1 rounded-lg bg-[#070E1A] border border-slate-700 text-slate-200">
                Portfolio: <strong className="text-white">{user.portfolio || "Assigned Portfolio"}</strong>
              </span>
              <span className="px-3 py-1 rounded-lg bg-[#070E1A] border border-slate-700 text-slate-400">
                ID: {user.userCode}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-xs font-mono uppercase text-slate-400">Total Submitted</div>
              <div className="text-3xl font-bold text-white mt-2">{totalSubmitted}</div>
            </div>
            <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-xs font-mono uppercase text-amber-400">Pending</div>
              <div className="text-3xl font-bold text-amber-300 mt-2">{pendingCount}</div>
            </div>
            <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-xs font-mono uppercase text-emerald-400">Resolved</div>
              <div className="text-3xl font-bold text-emerald-300 mt-2">{resolvedCount}</div>
            </div>
            <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800">
              <div className="text-xs font-mono uppercase text-purple-400">Forwarded to SEC</div>
              <div className="text-3xl font-bold text-purple-300 mt-2">{forwardedCount}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              onClick={() => setActiveTab("submit")}
              className="p-6 rounded-2xl bg-[#0B1526] hover:bg-[#0F1C34] border border-blue-500/30 text-left transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-white">Submit a Chit (Chit Floors)</span>
                <Send className="w-5 h-5 text-blue-400" />
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                View all Chit Floors in {user.committee?.code} and send committee requests to the Executive Board.
              </p>
            </button>

            <button
              onClick={() => setActiveTab("direct")}
              className="p-6 rounded-2xl bg-[#0B1526] hover:bg-[#0F1C34] border border-slate-800 text-left transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-white">Delegate Direct Chits</span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    directAvailable
                      ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
                      : "bg-red-950/60 text-red-300 border-red-500/30"
                  }`}
                >
                  {directAvailable ? "ENABLED" : "DISABLED"}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                Private delegate-to-delegate messaging within {user.committee?.code} (invisible to EB).
              </p>
            </button>
          </div>
        </div>
      )}

      {/* SUBMIT A CHIT (CHIT FLOORS) */}
      {activeTab === "submit" && (
        <div className="space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-white">Chit Floors — {user.committee?.code}</h2>
            <p className="text-xs text-slate-400 mt-1">
              Closed floors remain visible with a CLOSED label. Select any OPEN floor to submit a Chit.
            </p>
          </div>

          {submitFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
                submitFeedback.type === "ok"
                  ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-200"
                  : "bg-red-950/60 border-red-500/40 text-red-200"
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{submitFeedback.text}</span>
            </div>
          )}

          {!selectedFloor ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {floors.map((floor) => {
                const isOpen = floor.status === "OPEN";
                return (
                  <div
                    key={floor.id}
                    className={`p-5 rounded-2xl border flex flex-col justify-between gap-4 ${
                      isOpen
                        ? "bg-[#0B1526] border-slate-700 hover:border-blue-500/50"
                        : "bg-[#08101E] border-slate-800/80 opacity-85"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-white">{floor.name}</h3>
                        <FloorStatusBadge status={floor.status} />
                      </div>
                      <p className="text-xs text-slate-300 mt-2">{floor.description}</p>
                      {!isOpen && (
                        <div className="mt-2.5 text-[11px] font-mono text-red-300">
                          New submissions are unavailable while floor is {floor.status}.
                        </div>
                      )}
                      {floor.instructions && (
                        <div className="mt-3 p-2.5 rounded-lg bg-[#070E1A] border border-slate-800 text-[11px] text-slate-400">
                          <strong className="text-slate-300">Instructions:</strong> {floor.instructions}
                        </div>
                      )}
                    </div>

                    <button
                      disabled={!isOpen || lockdown.active}
                      onClick={() => {
                        setSelectedFloor(floor);
                        setSubmitFeedback(null);
                      }}
                      className={`w-full py-2.5 rounded-xl text-xs font-mono uppercase tracking-wider font-semibold transition-colors ${
                        isOpen && !lockdown.active
                          ? "bg-[#2E5AA7] hover:bg-blue-600 text-white"
                          : "bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed"
                      }`}
                    >
                      {isOpen ? "Select & Write Chit" : `Floor ${floor.status}`}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <form
              onSubmit={handleSubmitChit}
              className="p-6 rounded-2xl bg-[#0B1526] border border-slate-700 space-y-5 max-w-2xl"
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <span className="text-[11px] font-mono uppercase text-blue-400">Chit Floor</span>
                  <h3 className="text-xl font-bold text-white">{selectedFloor.name}</h3>
                  {selectedFloor.instructions && (
                    <p className="text-xs text-slate-300 mt-1">{selectedFloor.instructions}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFloor(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  ← Change Floor
                </button>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-300 mb-1.5">Subject</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Concise subject of your chit"
                  className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-mono uppercase text-slate-300 mb-1.5">
                  <span>Message</span>
                  <span className="text-slate-500">
                    {message.length} / {selectedFloor.maxLength}
                  </span>
                </div>
                <textarea
                  rows={6}
                  required
                  maxLength={selectedFloor.maxLength}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write your formal chit message..."
                  className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-mono uppercase tracking-wider font-semibold flex items-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? "Submitting..." : "Submit Chit"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono uppercase flex items-center gap-2"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Draft</span>
                </button>
              </div>
            </form>
          )}

          {drafts.length > 0 && (
            <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3 max-w-2xl">
              <div className="text-xs font-mono uppercase text-slate-400">Saved Drafts ({drafts.length})</div>
              {drafts.map((d) => (
                <div
                  key={d.id}
                  className="p-3 rounded-xl bg-[#070E1A] border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {d.subject || "(Untitled Draft)"}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{d.message}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        setSubject(d.subject);
                        setMessage(d.message);
                        const f = floors.find((fl) => fl.id === d.floorId);
                        if (f && f.status === "OPEN") setSelectedFloor(f);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-blue-600/20 text-blue-300 text-[11px] font-mono"
                    >
                      Load
                    </button>
                    <button
                      onClick={() => handleDeleteDraft(d.id)}
                      className="p-1.5 text-slate-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DELEGATE-TO-DELEGATE DIRECT CHITS */}
      {activeTab === "direct" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold text-white">Direct Chits — Delegate-to-Delegate</h2>
              <p className="text-xs text-slate-400 mt-1">
                Private correspondence with fellow delegates in {user.committee?.code}. Executive Board cannot access Direct Chits; Secretariat retains audited oversight.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setDcSubTab("received")}
                className={`px-3.5 py-2 rounded-xl text-xs font-mono uppercase ${
                  dcSubTab === "received" ? "bg-[#2E5AA7] text-white" : "bg-[#0B1526] text-slate-300 border border-slate-800"
                }`}
              >
                Received ({receivedDcs.length})
              </button>
              <button
                onClick={() => setDcSubTab("sent")}
                className={`px-3.5 py-2 rounded-xl text-xs font-mono uppercase ${
                  dcSubTab === "sent" ? "bg-[#2E5AA7] text-white" : "bg-[#0B1526] text-slate-300 border border-slate-800"
                }`}
              >
                Sent ({sentDcs.length})
              </button>
              <button
                onClick={() => {
                  setDcSubTab("compose");
                  setSubmitFeedback(null);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-mono uppercase ${
                  dcSubTab === "compose" ? "bg-[#2E5AA7] text-white" : "bg-[#0B1526] text-slate-300 border border-slate-800"
                }`}
              >
                New Direct Chit
              </button>
            </div>
          </div>

          {submitFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs ${
                submitFeedback.type === "ok"
                  ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-200"
                  : "bg-red-950/60 border-red-500/40 text-red-200"
              }`}
            >
              {submitFeedback.text}
            </div>
          )}

          {dcSubTab === "compose" && (
            <div className="max-w-2xl">
              {!directAvailable || lockdown.active ? (
                <div className="p-6 rounded-2xl bg-[#0B1526] border border-red-500/30 text-xs text-red-200">
                  Direct Chits are currently disabled or paused for {user.committee?.code}. Historical records remain accessible.
                </div>
              ) : (
                <form
                  onSubmit={handleSendDirectChit}
                  className="p-6 rounded-2xl bg-[#0B1526] border border-slate-700 space-y-4"
                >
                  <div>
                    <label className="block text-xs font-mono uppercase text-slate-300 mb-1.5">
                      Select Recipient ({user.committee?.code} Delegates Only)
                    </label>
                    <select
                      required
                      value={dcRecipientId}
                      onChange={(e) => setDcRecipientId(e.target.value)}
                      className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2.5 text-sm text-white"
                    >
                      <option value="">Choose a fellow delegate...</option>
                      {eligibleRecipients.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.portfolio || r.fullName} — {r.fullName} ({r.userCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase text-slate-300 mb-1.5">Subject</label>
                    <input
                      type="text"
                      required
                      value={dcSubject}
                      onChange={(e) => setDcSubject(e.target.value)}
                      placeholder="Topic or lobby request"
                      className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase text-slate-300 mb-1.5">Message</label>
                    <textarea
                      rows={5}
                      required
                      value={dcMessage}
                      onChange={(e) => setDcMessage(e.target.value)}
                      placeholder="Write your Direct Chit..."
                      className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-mono uppercase font-semibold flex items-center gap-2"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submitting ? "Sending..." : "SEND DIRECT CHIT"}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {(dcSubTab === "received" || dcSubTab === "sent") && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                {(dcSubTab === "received" ? receivedDcs : sentDcs).length === 0 ? (
                  <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 text-xs text-slate-400">
                    No {dcSubTab} Direct Chits yet.
                  </div>
                ) : (
                  (dcSubTab === "received" ? receivedDcs : sentDcs).map((dc) => (
                    <button
                      key={dc.id}
                      onClick={() => handleOpenDirectChit(dc)}
                      className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                        selectedDc?.id === dc.id
                          ? "bg-[#0F1D38] border-blue-500/50"
                          : "bg-[#0B1526] border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-blue-400 font-bold">{dc.directChitCode}</span>
                        <span className={dc.isRead ? "text-emerald-400" : "text-amber-300"}>
                          {dc.isRead ? "READ" : "UNREAD"}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-white mt-1">{dc.subject}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {dcSubTab === "received"
                          ? `From: ${dc.senderPortfolio || dc.senderName}`
                          : `To: ${dc.recipientPortfolio || dc.recipientName}`}
                      </div>
                    </button>
                  ))
                )}
              </div>

              {selectedDc && (
                <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-700 space-y-4">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <div className="text-xs font-mono text-blue-400">{selectedDc.directChitCode}</div>
                      <h3 className="text-lg font-bold text-white">{selectedDc.subject}</h3>
                      <div className="text-xs text-slate-400">
                        {selectedDc.senderPortfolio || selectedDc.senderName} → {selectedDc.recipientPortfolio || selectedDc.recipientName}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {selectedDc.isRead && (
                        <span className="text-[10px] font-mono text-emerald-300 flex items-center gap-1">
                          <Eye className="w-3 h-3" /> Read
                        </span>
                      )}
                      <button
                        onClick={() => setShowFlagInput((v) => !v)}
                        className="px-2.5 py-1 rounded-lg bg-red-950/60 border border-red-500/30 text-red-300 text-[11px] font-mono flex items-center gap-1"
                      >
                        <Flag className="w-3 h-3" /> Report
                      </button>
                    </div>
                  </div>

                  {showFlagInput && (
                    <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/30 space-y-2">
                      <input
                        type="text"
                        value={flagReason}
                        onChange={(e) => setFlagReason(e.target.value)}
                        placeholder="Reason for reporting this Direct Chit to the Secretariat..."
                        className="w-full rounded-lg bg-[#070E1A] border border-red-500/40 px-3 py-2 text-xs text-white"
                      />
                      <button
                        onClick={() => handleDirectChitAction(selectedDc.id, { action: "FLAG", reason: flagReason })}
                        className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-mono uppercase"
                      >
                        Submit Report to SEC
                      </button>
                    </div>
                  )}

                  <div className="p-3.5 rounded-xl bg-[#070E1A] border border-slate-800 text-sm text-slate-200 whitespace-pre-wrap">
                    {selectedDc.message}
                  </div>

                  {(selectedDc.replies || []).length > 0 && (
                    <div className="space-y-2">
                      {selectedDc.replies.map((r: any) => (
                        <div key={r.id} className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs">
                          <div className="font-semibold text-blue-300">{r.senderPortfolio || r.senderName}</div>
                          <div className="text-slate-200 mt-1">{r.message}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {directAvailable && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={dcReply}
                        onChange={(e) => setDcReply(e.target.value)}
                        placeholder="Write a reply..."
                        className="flex-1 rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                      />
                      <button
                        disabled={!dcReply.trim()}
                        onClick={() => handleDirectChitAction(selectedDc.id, { action: "REPLY", message: dcReply })}
                        className="px-4 py-2 rounded-xl bg-[#2E5AA7] text-white text-xs font-mono uppercase"
                      >
                        Reply
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MY CHITS */}
      {activeTab === "my-chits" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-2xl font-bold text-white">My Committee Chits</h2>
            <p className="text-xs text-slate-400 mt-1">
              Track your Chit Floor submissions and responses from the Executive Board or Secretariat.
            </p>
          </div>
          {chits.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0B1526] border border-slate-800 text-center text-sm text-slate-400">
              You have not submitted any chits yet.
            </div>
          ) : (
            <div className="space-y-3">
              {chits.map((c) => {
                const latestResp = c.responses[c.responses.length - 1];
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedChit(c)}
                    className="w-full text-left p-4 sm:p-5 rounded-2xl bg-[#0B1526] hover:bg-[#0F1C34] border border-slate-800 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-mono font-bold text-blue-400">{c.chitCode}</span>
                        <ChitStatusBadge status={c.status} />
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {c.floorNameSnapshot}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {new Date(c.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                      </span>
                    </div>
                    <div className="text-base font-semibold text-white mt-2">{c.subject}</div>
                    {latestResp && (
                      <div className="mt-2 text-xs text-blue-300 truncate">
                        Latest ({latestResp.authorRole}): {latestResp.message}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* NOTIFICATIONS */}
      {activeTab === "notifications" && (
        <div className="space-y-4 max-w-3xl">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold text-white">Notifications</h2>
            <button onClick={handleMarkAllRead} className="text-xs font-mono text-blue-400">
              Mark all as read
            </button>
          </div>
          <div className="space-y-2.5">
            {notifications.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 text-xs text-slate-400">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border text-xs ${
                    n.isRead ? "bg-[#08101E] border-slate-800 text-slate-400" : "bg-[#0D1A33] border-blue-500/30 text-slate-100"
                  }`}
                >
                  <div className="flex justify-between gap-2">
                    <span className="font-bold text-white">{n.title}</span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {new Date(n.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                    </span>
                  </div>
                  <p className="mt-1">{n.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ANNOUNCEMENTS */}
      {activeTab === "announcements" && (
        <div className="space-y-4 max-w-3xl">
          <h2 className="text-2xl font-bold text-white">Announcements</h2>
          {announcements.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 text-xs text-slate-400">
              No active announcements.
            </div>
          ) : (
            announcements.map((a) => (
              <div key={a.id} className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-white">{a.title}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-950/60 text-blue-300 border border-blue-500/30">
                    {a.scope} · {a.priority}
                  </span>
                </div>
                <p className="text-sm text-slate-300 whitespace-pre-wrap">{a.message}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* COMMITTEE INFO */}
      {activeTab === "committee" && (
        <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4 max-w-2xl">
          <span className="text-xs font-mono uppercase tracking-wider text-blue-400">Assigned Committee</span>
          <h2 className="text-2xl font-bold text-white">
            {user.committee?.code} — {user.committee?.name}
          </h2>
          <p className="text-sm text-slate-300">{user.committee?.description}</p>
        </div>
      )}

      {/* PROFILE */}
      {activeTab === "profile" && (
        <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-5 max-w-2xl">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">Delegate Profile</h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400">
              <Lock className="w-3.5 h-3.5" /> Read-Only Record
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-xs font-mono text-slate-400">Full Name</div>
              <div className="text-white font-semibold mt-0.5">{user.fullName}</div>
            </div>
            <div>
              <div className="text-xs font-mono text-slate-400">Delegate ID</div>
              <div className="text-white font-mono mt-0.5">{user.userCode}</div>
            </div>
            <div>
              <div className="text-xs font-mono text-slate-400">Committee</div>
              <div className="text-blue-300 font-semibold mt-0.5">{user.committee?.code}</div>
            </div>
            <div>
              <div className="text-xs font-mono text-slate-400">Assigned Portfolio</div>
              <div className="text-white font-semibold mt-0.5">{user.portfolio || "N/A"}</div>
            </div>
          </div>
        </div>
      )}

      {/* HELP & PRIVACY NOTICE (Section 22) */}
      {activeTab === "help" && (
        <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4 max-w-2xl">
          <h2 className="text-xl font-bold text-white">Help &amp; Privacy Governance Notice</h2>
          <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
            <p>
              <strong>Committee Chits:</strong> Submitted through Chit Floors in your assigned committee ({user.committee?.code}) and reviewed by your Executive Board and the Secretariat.
            </p>
            <p>
              <strong>Direct Chits Privacy:</strong> Delegate-to-delegate Direct Chits are strictly private from Executive Board members. Only you, your recipient delegate, and the Secretariat (under audited administrative oversight) can view them.
            </p>
            <p>
              <strong>Support:</strong> For account or technical help, email{" "}
              <a href="mailto:thevichaarcouncil@gmail.com" className="text-blue-400 underline">
                thevichaarcouncil@gmail.com
              </a>.
            </p>
          </div>
        </div>
      )}
    </TatvaShell>
  );
}
