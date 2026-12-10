"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  FlaskConical,
  CheckCircle2,
  Circle,
  Clock,
  Send,
  Layers,
  MessageSquarePlus,
  Star,
  RotateCcw,
  ShieldAlert
} from "lucide-react";

interface TestPortalPanelProps {
  role: "EB" | "SEC";
  committeeCode?: string | null;
}

export default function TestPortalPanel({ role, committeeCode }: TestPortalPanelProps) {
  const [data, setData] = useState<any>(null);
  const [subTab, setSubTab] = useState<
    "checklist" | "floors" | "chits" | "direct" | "issues" | "feedback" | "sec-oversight"
  >("checklist");
  const [selectedComm, setSelectedComm] = useState<string>(committeeCode || "UNCSW");
  const [countdownText, setCountdownText] = useState("");
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>("mod_01_login");

  // Issue Reporting Form
  const [issueTitle, setIssueTitle] = useState("");
  const [issueModuleId, setIssueModuleId] = useState("mod_01_login");
  const [issueSeverity, setIssueSeverity] = useState<"CRITICAL" | "HIGH" | "MEDIUM" | "LOW">("MEDIUM");
  const [issueDesc, setIssueDesc] = useState("");
  const [issueSteps, setIssueSteps] = useState("");
  const [issueExpected, setIssueExpected] = useState("");
  const [issueActual, setIssueActual] = useState("");
  const [finalReportStatus, setFinalReportStatus] = useState<
    "TESTING_COMPLETED" | "TESTING_COMPLETED_WITH_ISSUES" | "TESTING_INCOMPLETE"
  >("TESTING_COMPLETED");
  const [finalReportRemarks, setFinalReportRemarks] = useState("");
  const [readinessNotes, setReadinessNotes] = useState("");

  // Simulation Forms
  const [floorName, setFloorName] = useState("");
  const [floorDesc, setFloorDesc] = useState("");
  const [chitSubject, setChitSubject] = useState("");
  const [chitMsg, setChitMsg] = useState("");
  const [dcRecipient, setDcRecipient] = useState("Delegate of France (Simulated)");
  const [dcSubject, setDcSubject] = useState("");
  const [dcMsg, setDcMsg] = useState("");
  const [fbCategory, setFbCategory] = useState("Chit Workflow");
  const [fbRating, setFbRating] = useState(5);
  const [fbText, setFbText] = useState("");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [extendDate, setExtendDate] = useState("2026-12-19T12:00");

  const loadTestPortal = useCallback(async () => {
    const res = await fetch(`/api/tatva/test-portal?committeeCode=${role === "SEC" ? "ALL" : selectedComm}`);
    if (res.ok) {
      setData(await res.json());
    }
  }, [role, selectedComm]);

  useEffect(() => {
    loadTestPortal();
  }, [loadTestPortal]);

  useEffect(() => {
    if (!data?.testingStatus?.deadlineIso) return;
    const updateCountdown = () => {
      const diff = new Date(data.testingStatus.deadlineIso).getTime() - Date.now();
      if (diff <= 0) {
        setCountdownText("CLOSED (Deadline Reached)");
        return;
      }
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hrs = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const mins = Math.floor((diff / (1000 * 60)) % 60);
      const secs = Math.floor((diff / 1000) % 60);
      setCountdownText(`${days}d ${hrs}h ${mins}m ${secs}s remaining`);
    };
    updateCountdown();
    const t = setInterval(updateCountdown, 1000);
    return () => clearInterval(t);
  }, [data?.testingStatus?.deadlineIso]);

  const postTestAction = async (payload: Record<string, any>, successMsg?: string) => {
    setStatusNote(null);
    const res = await fetch("/api/tatva/test-portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ committeeCode: selectedComm, ...payload })
    });
    const json = await res.json();
    if (!res.ok) {
      setStatusNote(json.error || "Test action failed.");
    } else {
      if (successMsg) setStatusNote(successMsg);
      await loadTestPortal();
    }
    return res.ok;
  };

  if (!data) {
    return (
      <div className="p-8 rounded-2xl bg-[#0B1526] border border-slate-800 text-xs font-mono text-slate-400">
        Loading TEST THE PORTAL environment...
      </div>
    );
  }

  const testingStatus = data.testingStatus;
  const steps: { id: string; label: string }[] = data.checklistSteps || [];
  const completedSteps: string[] = data.completedSteps || [];
  const progressPct = steps.length > 0 ? Math.round((completedSteps.length / steps.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Persistent Mandatory Test Banner */}
      <div className="p-4 rounded-2xl bg-amber-950/70 border border-amber-500/50 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <FlaskConical className="w-5 h-5 text-amber-300 shrink-0" />
          <div>
            <div className="text-xs font-mono font-bold uppercase tracking-[0.2em] text-amber-200">
              TEST MODE — SIMULATED DATA ONLY
            </div>
            <div className="text-xs text-amber-100/80 mt-0.5">
              All simulated Chits use <code>TEST-</code> prefixes. Zero test records or notifications touch live delegates or production floors.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-amber-200 bg-black/30 px-3 py-1.5 rounded-xl border border-amber-500/30">
          <Clock className="w-3.5 h-3.5" />
          <span>Closes 19 Dec 2026 · 12:00 AM IST ({countdownText})</span>
        </div>
      </div>

      {/* Automatic Closure State */}
      {!testingStatus.isOpen && (
        <div className="p-6 rounded-2xl bg-red-950/70 border border-red-500/50 space-y-2">
          <div className="text-base font-bold font-mono text-red-200 uppercase">
            {testingStatus.closureTitle}
          </div>
          <p className="text-sm text-red-100/80">{testingStatus.closureMessage}</p>
        </div>
      )}

      {statusNote && (
        <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-500/40 text-xs text-blue-200">
          {statusNote}
        </div>
      )}

      {/* SEC Committee Switcher & Emergency Testing Controls */}
      {role === "SEC" && (
        <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono uppercase text-slate-400">Simulate Committee:</span>
            <select
              value={selectedComm}
              onChange={(e) => setSelectedComm(e.target.value)}
              className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-1.5 text-xs text-white"
            >
              <option value="UNCSW">UNCSW</option>
              <option value="AIPPM">AIPPM</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                postTestAction(
                  { action: "SEC_TOGGLE_TESTING", enabled: testingStatus.isManuallyDisabled },
                  testingStatus.isManuallyDisabled ? "Testing Portal enabled." : "Testing Portal disabled."
                )
              }
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200"
            >
              {testingStatus.isManuallyDisabled ? "Enable Testing" : "Disable Testing"}
            </button>
            <button
              onClick={() => {
                if (confirm("Reset all simulated TEST- chits, floors, and progress? Live conference records are untouched.")) {
                  postTestAction({ action: "SEC_RESET_TEST_DATA" }, "Simulated test data reset.");
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-red-950/60 border border-red-500/30 text-xs font-mono text-red-300 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Test Data
            </button>
          </div>
        </div>
      )}

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "checklist", label: `13 Modules (${progressPct}%)` },
          { id: "floors", label: `Test Floors (${data.testFloors?.length || 0})` },
          { id: "chits", label: `Test Chits (${data.testChits?.length || 0})` },
          { id: "direct", label: `Test Direct Chits (${data.testDirectChits?.length || 0})` },
          { id: "issues", label: `Issues (${data.testIssues?.length || 0})` },
          { id: "feedback", label: "Feedback & Final Report" },
          ...(role === "SEC" ? [{ id: "sec-oversight", label: "SEC Oversight & Readiness" }] : [])
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-mono uppercase transition-colors ${
              subTab === t.id
                ? "bg-blue-600 text-white"
                : "bg-[#0B1526] text-slate-300 border border-slate-800 hover:border-slate-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. 13-MODULE CHECKLIST & SIMULATED ACCOUNTS */}
      {subTab === "checklist" && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">Pre-Conference Testing Checklist (13 Modules)</h3>
                <p className="text-xs text-slate-400">
                  Explore. Test. Verify. Report. Explicitly mark each module status after verifying scenarios (never auto-completed on visit).
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold text-blue-400 font-mono">{progressPct}%</div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {completedSteps.length} / {steps.length} completed
                </div>
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
              <div className="h-full bg-blue-500 transition-all" style={{ width: `${progressPct}%` }} />
            </div>

            <div className="space-y-2.5 pt-2">
              {(data.modules || []).map((mod: any) => {
                const modStatus = data.moduleStatuses?.[mod.id] || "NOT_STARTED";
                const isExpanded = expandedModuleId === mod.id;
                const badgeClass =
                  modStatus === "COMPLETED"
                    ? "bg-emerald-950/60 text-emerald-300 border-emerald-500/40"
                    : modStatus === "ISSUE_REPORTED"
                    ? "bg-red-950/60 text-red-300 border-red-500/40"
                    : modStatus === "NEEDS_RETEST"
                    ? "bg-amber-950/60 text-amber-300 border-amber-500/40"
                    : modStatus === "IN_PROGRESS"
                    ? "bg-blue-950/60 text-blue-300 border-blue-500/40"
                    : "bg-slate-900 text-slate-400 border-slate-700";

                return (
                  <div key={mod.id} className="rounded-xl bg-[#070E1A] border border-slate-800 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedModuleId(isExpanded ? null : mod.id)}
                      className="w-full p-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-900/40 transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        {modStatus === "COMPLETED" ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-600 shrink-0" />
                        )}
                        <span className="text-[11px] font-mono text-blue-400">{mod.code}</span>
                        <span className="text-xs font-semibold text-white">{mod.label}</span>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${badgeClass}`}>
                        {modStatus.replace(/_/g, " ")}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-4 pt-2 border-t border-slate-800/70 space-y-3 text-xs">
                        <p className="text-slate-300">
                          <strong className="text-slate-200">Purpose:</strong> {mod.purpose}
                        </p>
                        <div>
                          <div className="text-[11px] font-mono uppercase text-slate-400 mb-1">Test Scenarios</div>
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-300">
                            {(mod.scenarios || []).map((s: string, idx: number) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </div>
                        <p className="text-emerald-300/90">
                          <strong>Expected Result:</strong> {mod.expectedResult}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {(["IN_PROGRESS", "COMPLETED", "NEEDS_RETEST"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={!testingStatus.isOpen}
                              onClick={() =>
                                postTestAction(
                                  { action: "SET_MODULE_STATUS", moduleId: mod.id, status: st },
                                  `${mod.code} marked ${st.replace(/_/g, " ")}.`
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-mono uppercase border transition-colors disabled:opacity-50 ${
                                modStatus === st
                                  ? "bg-blue-600 border-blue-500 text-white"
                                  : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                              }`}
                            >
                              {st === "COMPLETED" ? "Mark as Completed" : st.replace(/_/g, " ")}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={!testingStatus.isOpen}
                            onClick={() => {
                              setIssueModuleId(mod.id);
                              setSubTab("issues");
                            }}
                            className="px-3 py-1.5 rounded-lg text-[11px] font-mono uppercase bg-red-950/60 border border-red-500/40 text-red-200 hover:bg-red-900/60 disabled:opacity-50"
                          >
                            Report an Issue
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Simulated Test Identities */}
          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
            <h4 className="text-xs font-mono uppercase tracking-wider text-slate-300 font-bold">
              Simulated Test Identities (TEST ONLY — Isolated From Live Users)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(data.simulatedAccounts || []).map((acc: any) => (
                <div key={acc.id} className="p-2.5 rounded-xl bg-[#070E1A] border border-slate-800 text-xs">
                  <div className="font-mono text-[10px] text-amber-300">{acc.id} · {acc.committee}</div>
                  <div className="text-slate-200 font-medium mt-0.5">{acc.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. TEST FLOOR MANAGER */}
      {subTab === "floors" && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await postTestAction(
                  { action: "CREATE_TEST_FLOOR", name: floorName, description: floorDesc },
                  "Simulated test Chit Floor created."
                )
              ) {
                setFloorName("");
                setFloorDesc("");
              }
            }}
            className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Layers className="w-4 h-4 text-blue-400" />
              <span>Create Simulated Custom Chit Floor ({selectedComm})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                disabled={!testingStatus.isOpen}
                value={floorName}
                onChange={(e) => setFloorName(e.target.value)}
                placeholder="Floor Name (e.g. Procedural Query)"
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                disabled={!testingStatus.isOpen}
                value={floorDesc}
                onChange={(e) => setFloorDesc(e.target.value)}
                placeholder="Simulated floor description"
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={!testingStatus.isOpen}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase"
            >
              Create Test Floor
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(data.testFloors || []).map((f: any) => (
              <div key={f.id} className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{f.name}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                    {f.committeeCode} · {f.status}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{f.description}</p>
                <div className="flex gap-2 pt-1">
                  {["OPEN", "PAUSED", "CLOSED"].map((st) => (
                    <button
                      key={st}
                      disabled={!testingStatus.isOpen}
                      onClick={() => postTestAction({ action: "UPDATE_TEST_FLOOR_STATUS", floorId: f.id, status: st })}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-200"
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. TEST CHITS & REPLIES */}
      {subTab === "chits" && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await postTestAction(
                  { action: "CREATE_TEST_CHIT", subject: chitSubject, message: chitMsg },
                  "Simulated TEST- Chit submitted."
                )
              ) {
                setChitSubject("");
                setChitMsg("");
              }
            }}
            className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3"
          >
            <div className="text-sm font-bold text-white">Simulate Chit Submission ({selectedComm})</div>
            <input
              type="text"
              required
              disabled={!testingStatus.isOpen}
              value={chitSubject}
              onChange={(e) => setChitSubject(e.target.value)}
              placeholder="Test Chit Subject"
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <textarea
              rows={2}
              required
              disabled={!testingStatus.isOpen}
              value={chitMsg}
              onChange={(e) => setChitMsg(e.target.value)}
              placeholder="Simulated delegate message..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={!testingStatus.isOpen}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Simulate Chit Submission
            </button>
          </form>

          <div className="space-y-3">
            {(data.testChits || []).map((tc: any) => (
              <div key={tc.id} className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold text-amber-300">
                    {tc.chitCode} · {tc.committeeCode} · {tc.status}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">{tc.floorName}</span>
                </div>
                <div className="text-sm font-semibold text-white">{tc.subject}</div>
                <p className="text-xs text-slate-300">{tc.message}</p>
                {tc.replyMessage && (
                  <div className="p-2 rounded bg-blue-950/40 border border-blue-500/30 text-xs text-blue-200">
                    <strong>Simulated Reply:</strong> {tc.replyMessage}
                  </div>
                )}
                {tc.internalNote && (
                  <div className="p-2 rounded bg-amber-950/30 border border-amber-500/30 text-xs text-amber-200">
                    <strong>Simulated Internal Note:</strong> {tc.internalNote}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    disabled={!testingStatus.isOpen}
                    onClick={() =>
                      postTestAction({
                        action: "ACT_ON_TEST_CHIT",
                        chitId: tc.id,
                        subAction: "REPLY",
                        replyMessage: "Simulated EB response verified."
                      })
                    }
                    className="px-2.5 py-1 rounded bg-blue-950/60 border border-blue-500/30 text-[11px] font-mono text-blue-300"
                  >
                    Simulate Reply
                  </button>
                  <button
                    disabled={!testingStatus.isOpen}
                    onClick={() =>
                      postTestAction({
                        action: "ACT_ON_TEST_CHIT",
                        chitId: tc.id,
                        subAction: "FORWARD_TO_SEC"
                      })
                    }
                    className="px-2.5 py-1 rounded bg-purple-950/60 border border-purple-500/30 text-[11px] font-mono text-purple-300"
                  >
                    Forward to SEC
                  </button>
                  <button
                    disabled={!testingStatus.isOpen}
                    onClick={() =>
                      postTestAction({
                        action: "ACT_ON_TEST_CHIT",
                        chitId: tc.id,
                        subAction: "ADD_NOTE",
                        internalNote: "Simulated internal EB deliberation note."
                      })
                    }
                    className="px-2.5 py-1 rounded bg-amber-950/60 border border-amber-500/30 text-[11px] font-mono text-amber-300"
                  >
                    Add Internal Note
                  </button>
                  <button
                    disabled={!testingStatus.isOpen}
                    onClick={() =>
                      postTestAction({
                        action: "ACT_ON_TEST_CHIT",
                        chitId: tc.id,
                        subAction: "RESOLVE"
                      })
                    }
                    className="px-2.5 py-1 rounded bg-emerald-950/60 border border-emerald-500/30 text-[11px] font-mono text-emerald-300"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. TEST DIRECT CHITS */}
      {subTab === "direct" && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await postTestAction(
                  {
                    action: "CREATE_TEST_DIRECT_CHIT",
                    recipientLabel: dcRecipient,
                    subject: dcSubject,
                    message: dcMsg
                  },
                  "Simulated TEST-DC Direct Chit created."
                )
              ) {
                setDcSubject("");
                setDcMsg("");
              }
            }}
            className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <MessageSquarePlus className="w-4 h-4 text-blue-400" />
              <span>Simulate Delegate-to-Delegate Direct Chit ({selectedComm})</span>
            </div>
            <input
              type="text"
              required
              disabled={!testingStatus.isOpen}
              value={dcRecipient}
              onChange={(e) => setDcRecipient(e.target.value)}
              placeholder="Simulated Recipient Portfolio"
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              required
              disabled={!testingStatus.isOpen}
              value={dcSubject}
              onChange={(e) => setDcSubject(e.target.value)}
              placeholder="Direct Chit Subject"
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <textarea
              rows={2}
              required
              disabled={!testingStatus.isOpen}
              value={dcMsg}
              onChange={(e) => setDcMsg(e.target.value)}
              placeholder="Simulated peer-to-peer message..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={!testingStatus.isOpen}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase"
            >
              Simulate Direct Chit
            </button>
          </form>

          <div className="space-y-2.5">
            {(data.testDirectChits || []).map((dc: any) => (
              <div key={dc.id} className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800 text-xs space-y-1">
                <div className="font-mono font-bold text-amber-300">
                  {dc.directChitCode} · To: {dc.recipientLabel}
                </div>
                <div className="text-sm font-semibold text-white">{dc.subject}</div>
                <div className="text-slate-300">{dc.message}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. TEST ISSUE REPORTING */}
      {subTab === "issues" && (
        <div className="space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await postTestAction(
                  {
                    action: "REPORT_TEST_ISSUE",
                    title: issueTitle,
                    moduleId: issueModuleId,
                    severity: issueSeverity,
                    description: issueDesc,
                    stepsToReproduce: issueSteps,
                    expectedResult: issueExpected,
                    actualResult: issueActual
                  },
                  "Test issue reported to Secretariat."
                )
              ) {
                setIssueTitle("");
                setIssueDesc("");
                setIssueSteps("");
                setIssueExpected("");
                setIssueActual("");
              }
            }}
            className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3"
          >
            <h3 className="text-sm font-bold text-white">Report Testing Issue</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                disabled={!testingStatus.isOpen}
                value={issueTitle}
                onChange={(e) => setIssueTitle(e.target.value)}
                placeholder="Issue Title"
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
              <select
                value={issueModuleId}
                onChange={(e) => setIssueModuleId(e.target.value)}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                {(data.modules || []).map((m: any) => (
                  <option key={m.id} value={m.id}>
                    {m.code}: {m.label}
                  </option>
                ))}
              </select>
              <select
                value={issueSeverity}
                onChange={(e) => setIssueSeverity(e.target.value as any)}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <textarea
              required
              rows={2}
              disabled={!testingStatus.isOpen}
              value={issueDesc}
              onChange={(e) => setIssueDesc(e.target.value)}
              placeholder="Issue description..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={issueSteps}
                onChange={(e) => setIssueSteps(e.target.value)}
                placeholder="Steps to reproduce (optional)"
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
              <input
                value={issueExpected}
                onChange={(e) => setIssueExpected(e.target.value)}
                placeholder="Expected result"
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
              <input
                value={issueActual}
                onChange={(e) => setIssueActual(e.target.value)}
                placeholder="Actual result"
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={!testingStatus.isOpen}
              className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-mono uppercase"
            >
              Submit Issue Report
            </button>
          </form>

          <div className="space-y-2">
            {(data.testIssues || []).map((iss: any) => (
              <div key={iss.id} className="p-4 rounded-xl bg-[#0B1526] border border-slate-800 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-amber-300 mr-2">{iss.id}</span>
                    <strong className="text-white">{iss.title}</strong>
                    <span className="ml-2 text-[10px] font-mono text-slate-400">
                      ({iss.committeeCode} · {iss.severity})
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[10px] text-blue-300">
                    {iss.status}
                  </span>
                </div>
                <p className="text-slate-300">{iss.description}</p>
                {role === "SEC" && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {["UNDER_REVIEW", "IN_PROGRESS", "FIXED", "READY_FOR_RETEST", "VERIFIED", "CLOSED"].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          postTestAction(
                            { action: "SEC_UPDATE_TEST_ISSUE", issueId: iss.id, status: st },
                            `${iss.id} updated to ${st}.`
                          )
                        }
                        className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300"
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5B. SUBMIT TEST FEEDBACK & FINAL REPORT */}
      {subTab === "feedback" && (
        <div className="space-y-4 max-w-2xl">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await postTestAction(
                  {
                    action: "SUBMIT_FINAL_TEST_REPORT",
                    finalStatus: finalReportStatus,
                    remarks: finalReportRemarks
                  },
                  "Final testing report submitted to Secretariat."
                )
              ) {
                setFinalReportRemarks("");
              }
            }}
            className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3"
          >
            <h3 className="text-sm font-bold text-white">Submit Committee Final Testing Report</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={finalReportStatus}
                onChange={(e) => setFinalReportStatus(e.target.value as any)}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="TESTING_COMPLETED">TESTING COMPLETED</option>
                <option value="TESTING_COMPLETED_WITH_ISSUES">TESTING COMPLETED WITH ISSUES</option>
                <option value="TESTING_INCOMPLETE">TESTING INCOMPLETE</option>
              </select>
              <input
                value={finalReportRemarks}
                onChange={(e) => setFinalReportRemarks(e.target.value)}
                placeholder="Final committee remarks & observations..."
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={!testingStatus.isOpen}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-mono uppercase"
            >
              Submit Final Committee Report
            </button>
          </form>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await postTestAction(
                  { action: "SUBMIT_TEST_FEEDBACK", category: fbCategory, rating: fbRating, feedback: fbText },
                  "Thank you! Your testing feedback has been submitted to the Secretariat."
                )
              ) {
                setFbText("");
              }
            }}
            className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Star className="w-4 h-4 text-amber-400" />
              <span>Submit Pre-Conference Testing Feedback</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={fbCategory}
                onChange={(e) => setFbCategory(e.target.value)}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="Chit Workflow">Chit Workflow</option>
                <option value="Chit Floor Manager">Chit Floor Manager</option>
                <option value="Direct Chits">Direct Chits</option>
                <option value="Permissions & Limits">Permissions &amp; Limits</option>
                <option value="UI & Responsiveness">UI &amp; Responsiveness</option>
              </select>
              <select
                value={fbRating}
                onChange={(e) => setFbRating(Number(e.target.value))}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} / 5 Rating
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={3}
              required
              disabled={!testingStatus.isOpen}
              value={fbText}
              onChange={(e) => setFbText(e.target.value)}
              placeholder="Report any bugs, usability suggestions, or readiness sign-off notes..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={!testingStatus.isOpen}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase"
            >
              Submit Feedback to SEC
            </button>
          </form>

          {(data.testFeedback || []).length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-mono uppercase text-slate-400">Submitted Feedback</div>
              {data.testFeedback.map((fb: any) => (
                <div key={fb.id} className="p-3.5 rounded-xl bg-[#0B1526] border border-slate-800 text-xs">
                  <div className="flex justify-between font-semibold text-white">
                    <span>
                      {fb.userName} ({fb.userRole} · {fb.committeeCode || "ALL"})
                    </span>
                    <span className="text-amber-300 font-mono">
                      {fb.category} · {fb.rating}/5
                    </span>
                  </div>
                  <p className="text-slate-300 mt-1">{fb.feedback}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. SEC TESTING OVERSIGHT & SYSTEM READINESS */}
      {subTab === "sec-oversight" && role === "SEC" && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-white">
                Final System Readiness Classification:{" "}
                <span className="font-mono text-amber-300">
                  {(data.readiness?.status || "NOT_READY").replace(/_/g, " ")}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Issues: {(data.testIssues || []).length} · Critical:{" "}
                {(data.testIssues || []).filter((i: any) => i.severity === "CRITICAL" && i.status !== "CLOSED").length}
              </div>
            </div>
            <input
              value={readinessNotes}
              onChange={(e) => setReadinessNotes(e.target.value)}
              placeholder="Secretariat sign-off notes..."
              className="w-full rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
            />
            <div className="flex flex-wrap gap-2">
              {(["READY", "READY_WITH_KNOWN_ISSUES", "NOT_READY"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() =>
                    postTestAction(
                      { action: "SEC_SET_READINESS", status: st, notes: readinessNotes },
                      `System readiness set to ${st.replace(/_/g, " ")}.`
                    )
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono uppercase border ${
                    data.readiness?.status === st
                      ? "bg-blue-600 border-blue-500 text-white"
                      : "bg-slate-900 border-slate-700 text-slate-300"
                  }`}
                >
                  {st.replace(/_/g, " ")}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <ShieldAlert className="w-4 h-4 text-purple-400" />
              <span>Authorize Testing Window Extension (Before Deadline Only)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="datetime-local"
                value={extendDate}
                onChange={(e) => setExtendDate(e.target.value)}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-2 text-xs text-white"
              />
              <button
                disabled={testingStatus.isExpired}
                onClick={() =>
                  postTestAction(
                    { action: "SEC_EXTEND_DEADLINE", newDeadlineIso: `${extendDate}:00+05:30` },
                    "Testing deadline updated."
                  )
                }
                className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:opacity-50 text-white text-xs font-mono uppercase"
              >
                Update Deadline (IST)
              </button>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white">Committee-Wise EB Testing Progress</h3>
            {(data.allProgress || []).length === 0 ? (
              <div className="text-xs text-slate-400">No testing sessions recorded yet.</div>
            ) : (
              <div className="space-y-2">
                {data.allProgress.map((p: any) => {
                  const cnt = typeof p.completedCount === "number" ? p.completedCount : 0;
                  return (
                    <div key={p.id} className="p-3 rounded-xl bg-[#070E1A] border border-slate-800 flex justify-between text-xs">
                      <span className="text-white font-mono">
                        {p.committeeCode} · {p.userRole} ({p.userId.slice(0, 8)})
                      </span>
                      <span className="text-emerald-300 font-mono">
                        {cnt} / {steps.length} modules completed
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-2">
            <h3 className="text-sm font-bold text-white">Testing Audit Log</h3>
            <div className="space-y-1.5 max-h-60 overflow-y-auto text-xs">
              {(data.testAuditLogs || []).map((l: any) => (
                <div key={l.id} className="flex justify-between border-b border-slate-800/60 pb-1">
                  <span className="text-slate-300">
                    <strong className="text-amber-300 font-mono">{l.action}</strong> — {l.actorName} ({l.committeeCode || "ALL"}) {l.details ? `: ${l.details}` : ""}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(l.createdAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
