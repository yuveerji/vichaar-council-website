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
  const [subTab, setSubTab] = useState<"checklist" | "floors" | "chits" | "direct" | "feedback" | "sec-oversight">("checklist");
  const [selectedComm, setSelectedComm] = useState<string>(committeeCode || "UNCSW");
  const [countdownText, setCountdownText] = useState("");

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
          { id: "checklist", label: `Testing Checklist (${progressPct}%)` },
          { id: "floors", label: `Test Floor Manager (${data.testFloors?.length || 0})` },
          { id: "chits", label: `Test Chits & Replies (${data.testChits?.length || 0})` },
          { id: "direct", label: `Test Direct Chits (${data.testDirectChits?.length || 0})` },
          { id: "feedback", label: "Submit Test Feedback" },
          ...(role === "SEC" ? [{ id: "sec-oversight", label: "SEC Test Reports & Logs" }] : [])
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

      {/* 1. CHECKLIST */}
      {subTab === "checklist" && (
        <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-white">Pre-Conference Testing Checklist</h3>
              <p className="text-xs text-slate-400">
                Complete simulated tests below or click steps manually to track readiness before 19 Dec 12:00 AM IST.
              </p>
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-blue-400 font-mono">{progressPct}%</div>
              <div className="text-[11px] text-slate-500 font-mono">
                {completedSteps.length} / {steps.length} complete
              </div>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
            <div className="h-full bg-blue-500 transition-all" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            {steps.map((step) => {
              const done = completedSteps.includes(step.id);
              return (
                <button
                  key={step.id}
                  disabled={!testingStatus.isOpen}
                  onClick={() => postTestAction({ action: "TOGGLE_CHECKLIST_STEP", stepId: step.id })}
                  className={`p-3 rounded-xl border text-left text-xs flex items-center gap-3 transition-colors ${
                    done
                      ? "bg-emerald-950/30 border-emerald-500/40 text-emerald-200"
                      : "bg-[#070E1A] border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-600 shrink-0" />
                  )}
                  <span>{step.label}</span>
                </button>
              );
            })}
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

      {/* 5. SUBMIT TEST FEEDBACK */}
      {subTab === "feedback" && (
        <div className="space-y-4 max-w-2xl">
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

      {/* 6. SEC TESTING OVERSIGHT */}
      {subTab === "sec-oversight" && role === "SEC" && (
        <div className="space-y-6">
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
                  const cnt = (() => {
                    try {
                      return JSON.parse(p.completedStepsJson).length;
                    } catch {
                      return 0;
                    }
                  })();
                  return (
                    <div key={p.id} className="p-3 rounded-xl bg-[#070E1A] border border-slate-800 flex justify-between text-xs">
                      <span className="text-white font-mono">
                        {p.committeeCode} · {p.userRole} ({p.userId.slice(0, 8)})
                      </span>
                      <span className="text-emerald-300 font-mono">
                        {cnt} / {steps.length} steps completed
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
