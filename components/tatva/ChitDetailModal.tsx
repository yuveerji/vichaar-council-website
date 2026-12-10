"use client";

import React, { useState } from "react";
import { X, Send, ArrowUpRight, CheckCircle2, XCircle, RotateCcw, Lock, MessageSquare } from "lucide-react";
import { ChitStatusBadge, PriorityBadge } from "./TatvaStatusBadge";

export interface TatvaChitRecord {
  id: string;
  chitCode: string;
  committee?: { id: string; code: string; name: string };
  senderName: string;
  senderCode: string;
  portfolioSnapshot?: string | null;
  floorNameSnapshot: string;
  chitType: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  declineReason?: string | null;
  assignedTo?: { id: string; fullName: string; ebTitle?: string | null; role: string } | null;
  createdAt: string;
  resolvedAt?: string | null;
  responses: {
    id: string;
    authorName: string;
    authorRole: string;
    responseType: string;
    message: string;
    createdAt: string;
  }[];
  events: {
    id: string;
    actorName: string;
    actorRole: string;
    fromStatus?: string | null;
    toStatus: string;
    note?: string | null;
    createdAt: string;
  }[];
  internalNotes?: {
    id: string;
    authorName: string;
    authorRole: string;
    note: string;
    createdAt: string;
  }[];
}

interface ChitDetailModalProps {
  chit: TatvaChitRecord | null;
  viewerRole: "DEL" | "EB" | "SEC";
  assignableMembers?: { id: string; fullName: string; role: string; ebTitle?: string | null }[];
  onClose: () => void;
  onActionSuccess: () => void;
}

export default function ChitDetailModal({
  chit,
  viewerRole,
  assignableMembers = [],
  onClose,
  onActionSuccess
}: ChitDetailModalProps) {
  const [replyText, setReplyText] = useState("");
  const [declineReason, setDeclineReason] = useState("");
  const [internalNoteText, setInternalNoteText] = useState("");
  const [showDeclineBox, setShowDeclineBox] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  if (!chit) return null;

  const performAction = async (action: string, payload: Record<string, any> = {}) => {
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/tatva/chits/${chit.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Action failed.");
      } else {
        setReplyText("");
        setDeclineReason("");
        setInternalNoteText("");
        setShowDeclineBox(false);
        onActionSuccess();
      }
    } catch {
      setErrorMsg("Network error while updating chit.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#0B1526] border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-start justify-between gap-4 bg-[#08101E]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono font-bold text-blue-400">{chit.chitCode}</span>
              <ChitStatusBadge status={chit.status} />
              <PriorityBadge priority={chit.priority} />
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {chit.chitType === "DIRECT" ? "DIRECT CHIT" : chit.floorNameSnapshot}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white mt-2">{chit.subject}</h2>
            <p className="text-xs text-slate-400 mt-1">
              From: <strong className="text-slate-200">{chit.senderName}</strong> ({chit.portfolioSnapshot || chit.senderCode})
              {chit.committee && ` · ${chit.committee.code}`}
              {" · "}
              {new Date(chit.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {/* Original Submission */}
          <div className="p-4 rounded-xl bg-[#070E1A] border border-slate-800">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
              Original Chit Submission
            </div>
            <p className="text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">{chit.message}</p>
            {chit.declineReason && (
              <div className="mt-3 p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-xs text-red-200">
                <strong>Decline Reason:</strong> {chit.declineReason}
              </div>
            )}
          </div>

          {/* Conversation & Responses */}
          <div>
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
              <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
              <span>Official Conversation Record ({chit.responses.length})</span>
            </h3>
            {chit.responses.length === 0 ? (
              <div className="text-xs text-slate-500 italic">No responses issued yet.</div>
            ) : (
              <div className="space-y-3">
                {chit.responses.map((r) => (
                  <div
                    key={r.id}
                    className={`p-3.5 rounded-xl border text-sm ${
                      r.authorRole === "DEL"
                        ? "bg-slate-900/70 border-slate-700"
                        : r.authorRole === "SEC"
                        ? "bg-purple-950/30 border-purple-500/30"
                        : "bg-blue-950/30 border-blue-500/30"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold text-white">
                        {r.authorName}{" "}
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 ml-1">
                          {r.authorRole} · {r.responseType.replace(/_/g, " ")}
                        </span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {new Date(r.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                      </span>
                    </div>
                    <p className="text-slate-200 whitespace-pre-wrap">{r.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Delegate Clarification Reply */}
          {viewerRole === "DEL" && chit.status !== "RESOLVED" && chit.status !== "DECLINED" && (
            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3">
              <div className="text-xs font-mono uppercase tracking-wider text-slate-300">
                Add Clarification / Follow-up
              </div>
              <textarea
                rows={2}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Provide clarification requested by the Executive Board..."
                className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              />
              <button
                disabled={submitting || !replyText.trim()}
                onClick={() => performAction("DELEGATE_CLARIFICATION", { message: replyText })}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase tracking-wider flex items-center gap-2"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Clarification</span>
              </button>
            </div>
          )}

          {/* EB & SEC Controls */}
          {(viewerRole === "EB" || viewerRole === "SEC") && (
            <div className="space-y-4 pt-2 border-t border-slate-800">
              {/* Assignment & Priority Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                    Assign To EB / SEC Officer
                  </label>
                  <select
                    value={chit.assignedTo?.id || ""}
                    onChange={(e) => performAction("ASSIGN", { assignedToId: e.target.value || null })}
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Unassigned (Shared Inbox)</option>
                    {assignableMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.ebTitle || m.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-slate-400 mb-1">
                    Priority Label
                  </label>
                  <select
                    value={chit.priority}
                    onChange={(e) => performAction("SET_PRIORITY", { priority: e.target.value })}
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="IMPORTANT">Important</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>

              {/* Response Box */}
              <div className="space-y-2">
                <label className="block text-[11px] font-mono uppercase text-slate-400">
                  Official Response / Clarification Request
                </label>
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write an official response to the delegate..."
                  className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={submitting || !replyText.trim()}
                    onClick={() => performAction("REPLY", { message: replyText })}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Reply</span>
                  </button>
                  <button
                    disabled={submitting || !replyText.trim()}
                    onClick={() => performAction("REQUEST_CLARIFICATION", { message: replyText })}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-mono uppercase"
                  >
                    Request Clarification
                  </button>
                  <button
                    disabled={submitting}
                    onClick={() => performAction("MARK_UNDER_REVIEW")}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono uppercase"
                  >
                    Under Review
                  </button>
                  <button
                    disabled={submitting}
                    onClick={() => performAction("RESOLVE", { message: replyText || undefined })}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono uppercase flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Resolve</span>
                  </button>
                  {viewerRole === "EB" && chit.status !== "FORWARDED_TO_SEC" && (
                    <button
                      disabled={submitting}
                      onClick={() => performAction("FORWARD_TO_SEC")}
                      className="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-600 text-white text-xs font-mono uppercase flex items-center gap-1.5"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>Forward to SEC</span>
                    </button>
                  )}
                  {(chit.status === "RESOLVED" || chit.status === "DECLINED") && (
                    <button
                      disabled={submitting}
                      onClick={() => performAction("REOPEN")}
                      className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-600 text-white text-xs font-mono uppercase flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reopen</span>
                    </button>
                  )}
                  <button
                    disabled={submitting}
                    onClick={() => setShowDeclineBox((v) => !v)}
                    className="px-3.5 py-2 rounded-xl bg-red-950/60 hover:bg-red-900/70 border border-red-500/40 text-red-200 text-xs font-mono uppercase flex items-center gap-1.5"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Decline</span>
                  </button>
                </div>

                {showDeclineBox && (
                  <div className="p-3 rounded-xl bg-red-950/30 border border-red-500/30 space-y-2 mt-2">
                    <input
                      type="text"
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                      placeholder="Mandatory reason for declining this chit..."
                      className="w-full rounded-lg bg-[#070E1A] border border-red-500/40 px-3 py-2 text-xs text-white"
                    />
                    <button
                      disabled={submitting || !declineReason.trim()}
                      onClick={() => performAction("DECLINE", { reason: declineReason })}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-mono uppercase"
                    >
                      Confirm Decline
                    </button>
                  </div>
                )}
              </div>

              {/* Internal EB/SEC Notes (NEVER visible to Delegates) */}
              <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-300">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Internal EB / SEC Notes (Private — Hidden from Delegates)</span>
                </div>
                {chit.internalNotes && chit.internalNotes.length > 0 && (
                  <div className="space-y-2">
                    {chit.internalNotes.map((n) => (
                      <div key={n.id} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs">
                        <div className="flex justify-between text-slate-400 mb-1">
                          <span className="font-semibold text-amber-200">
                            {n.authorName} ({n.authorRole})
                          </span>
                          <span className="font-mono text-[10px]">
                            {new Date(n.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                          </span>
                        </div>
                        <p className="text-slate-200">{n.note}</p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={internalNoteText}
                    onChange={(e) => setInternalNoteText(e.target.value)}
                    placeholder="Add private internal note..."
                    className="flex-1 rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                  <button
                    disabled={submitting || !internalNoteText.trim()}
                    onClick={() => performAction("ADD_INTERNAL_NOTE", { message: internalNoteText })}
                    className="px-3.5 py-2 rounded-xl bg-amber-700/80 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-mono uppercase"
                  >
                    Save Note
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Append-only Status History */}
          <div className="pt-2 border-t border-slate-800">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-400 mb-3">
              Append-Only Status History
            </h3>
            <div className="space-y-2">
              {chit.events.map((ev) => (
                <div key={ev.id} className="flex items-start justify-between gap-4 text-xs text-slate-300">
                  <div>
                    <span className="font-mono text-blue-300">{ev.toStatus}</span>
                    {ev.note && <span className="text-slate-400"> — {ev.note}</span>}
                    <span className="text-slate-500"> ({ev.actorName})</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 shrink-0">
                    {new Date(ev.createdAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
