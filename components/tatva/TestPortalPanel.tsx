"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  FlaskConical,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  ShieldAlert,
  Send,
  Layers,
  Play
} from "lucide-react";

interface TestPortalPanelProps {
  role: "EB" | "SEC";
  committeeCode?: string | null;
}

export default function TestPortalPanel({ role, committeeCode }: TestPortalPanelProps) {
  const [data, setData] = useState<any>(null);
  const [activeView, setActiveView] = useState<"journey" | "sec-oversight">("journey");
  const [simulatedRole, setSimulatedRole] = useState<"DEL" | "EB" | "SEC">(role);
  const [selectedComm, setSelectedComm] = useState<string>(committeeCode || "UNCSW");
  const [countdownText, setCountdownText] = useState("");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [showIssueModal, setShowIssueModal] = useState(false);

  const effectiveRole: "DEL" | "EB" | "SEC" = role === "SEC" ? simulatedRole : role;

  // Simulator states
  const [floorName, setFloorName] = useState("");
  const [floorDesc, setFloorDesc] = useState("");
  const [chitSubject, setChitSubject] = useState("");
  const [chitMsg, setChitMsg] = useState("");
  const [dcRecipient, setDcRecipient] = useState("Simulated Delegate B");
  const [dcSubject, setDcSubject] = useState("");
  const [dcMsg, setDcMsg] = useState("");

  // Issue reporting
  const [issueTitle, setIssueTitle] = useState("");
  const [issueSeverity, setIssueSeverity] = useState<"CRITICAL" | "HIGH" | "MEDIUM" | "LOW">("MEDIUM");
  const [issueDesc, setIssueDesc] = useState("");
  const [issueSteps, setIssueSteps] = useState("");
  const [issueExpected, setIssueExpected] = useState("");
  const [issueActual, setIssueActual] = useState("");

  // Final Review & SEC controls
  const [finalStatus, setFinalStatus] = useState<
    "TESTING_COMPLETED" | "COMPLETED_WITH_ISSUES" | "TESTING_INCOMPLETE"
  >("TESTING_COMPLETED");
  const [finalRemarks, setFinalRemarks] = useState("");
  const [readinessNotes, setReadinessNotes] = useState("");
  const [extendDate, setExtendDate] = useState("2026-12-19T12:00");

  const storageKey = `tatva_test_journey_v1_${role}_${selectedComm}`;

  const saveLocalJourney = useCallback(
    (nextJourney: any) => {
      try {
        if (typeof window !== "undefined" && nextJourney) {
          localStorage.setItem(
            storageKey,
            JSON.stringify({ ...nextJourney, updatedAt: nextJourney.updatedAt || Date.now() })
          );
        }
      } catch {
        // ignore storage quota errors
      }
    },
    [storageKey]
  );

  const loadTestPortal = useCallback(async () => {
    const res = await fetch(
      `/api/tatva/test-portal?committeeCode=${role === "SEC" ? selectedComm : committeeCode || "UNCSW"}`
    );
    if (res.ok) {
      const serverData = await res.json();
      let localJourney: any = null;
      try {
        const raw = typeof window !== "undefined" ? localStorage.getItem(storageKey) : null;
        if (raw) localJourney = JSON.parse(raw);
      } catch {
        localJourney = null;
      }

      const serverUpdatedAt = Number(serverData?.journey?.updatedAt || 0);
      const localUpdatedAt = Number(localJourney?.updatedAt || 0);
      if (localJourney && localUpdatedAt > serverUpdatedAt) {
        serverData.journey = localJourney;
        const phasesList = serverData.phases || [];
        serverData.completedPhasesCount = phasesList.filter(
          (p: any) => localJourney.phaseStatuses?.[p.id] === "PASSED"
        ).length;
        // Re-sync local state back to server container
        fetch("/api/tatva/test-portal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            committeeCode: selectedComm,
            action: "SYNC_JOURNEY_STATE",
            journey: localJourney
          })
        }).catch(() => {});
      } else if (serverData?.journey && serverUpdatedAt > 0) {
        saveLocalJourney(serverData.journey);
      }

      setData(serverData);
    }
  }, [role, selectedComm, committeeCode, storageKey, saveLocalJourney]);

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

    // Optimistic update for task toggles and phase navigation so status stays immediately
    if (payload.action === "TOGGLE_PHASE_TASK" && data?.journey) {
      const nextJourney = structuredClone(data.journey);
      const pid = String(payload.phaseId || "");
      const idx = Number(payload.taskIndex);
      const result = String(payload.result || "PASS").toUpperCase();
      const passed = new Set<number>(nextJourney.checkedTasks?.[pid] || []);
      const failed = new Set<number>(nextJourney.failedTasks?.[pid] || []);
      if (result === "PASS") {
        passed.add(idx);
        failed.delete(idx);
      } else if (result === "FAIL") {
        failed.add(idx);
        passed.delete(idx);
        nextJourney.phaseStatuses[pid] = "FAILED";
      } else {
        passed.delete(idx);
        failed.delete(idx);
      }
      nextJourney.checkedTasks = { ...(nextJourney.checkedTasks || {}), [pid]: Array.from(passed) };
      nextJourney.failedTasks = { ...(nextJourney.failedTasks || {}), [pid]: Array.from(failed) };
      if (
        nextJourney.phaseStatuses?.[pid] !== "PASSED" &&
        nextJourney.phaseStatuses?.[pid] !== "FAILED"
      ) {
        nextJourney.phaseStatuses = { ...(nextJourney.phaseStatuses || {}), [pid]: "IN_PROGRESS" };
      }
      if (failed.size > 0 && nextJourney.phaseStatuses?.[pid] === "PASSED") {
        nextJourney.phaseStatuses[pid] = "FAILED";
      }
      nextJourney.updatedAt = Date.now();
      saveLocalJourney(nextJourney);
      setData((prev: any) => (prev ? { ...prev, journey: nextJourney } : prev));
    }

    const res = await fetch("/api/tatva/test-portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ committeeCode: selectedComm, ...payload })
    });
    const json = await res.json();
    if (!res.ok) {
      setStatusNote(json.error || "Test action failed.");
      await loadTestPortal();
      return false;
    }
    if (json.journey) {
      saveLocalJourney(json.journey);
      setData((prev: any) => {
        if (!prev) return prev;
        const phasesList = prev.phases || [];
        const completedCount = phasesList.filter(
          (p: any) => json.journey.phaseStatuses?.[p.id] === "PASSED"
        ).length;
        return { ...prev, journey: json.journey, completedPhasesCount: completedCount };
      });
    } else {
      await loadTestPortal();
    }
    if (successMsg) setStatusNote(successMsg);
    return true;
  };

  if (!data) {
    return (
      <div className="p-8 rounded-2xl bg-[#0B1526] border border-slate-800 text-xs font-mono text-slate-400">
        Loading TEST THE PORTAL guided journey...
      </div>
    );
  }

  const testingStatus = data.testingStatus;
  const phases: any[] = data.phases || [];
  const journey = data.journey || {
    currentPhase: 1,
    phaseStatuses: {},
    checkedTasks: {},
    failedTasks: {}
  };
  const currentPhaseNum: number = journey.currentPhase || 1;
  const currentPhase = phases.find((p) => p.number === currentPhaseNum) || null;
  const completedPhasesCount: number = data.completedPhasesCount || 0;
  const totalPhases: number = data.totalPhases || 8;
  const progressPct = Math.round((completedPhasesCount / totalPhases) * 100);

  const openIssues = (data.testIssues || []).filter(
    (i: any) => !["VERIFIED", "CLOSED"].includes(i.status)
  );
  const retestPhases = phases.filter((p) => journey.phaseStatuses[p.id] === "NEEDS_RETEST");
  const totalFailedChecks = Object.values(journey.failedTasks || {}).reduce(
    (acc: number, arr: any) => acc + (Array.isArray(arr) ? arr.length : 0),
    0
  );

  const currentPhaseFailedCount = currentPhase
    ? (journey.failedTasks?.[currentPhase.id] || []).length
    : 0;
  const currentPhaseCriticalOpen = currentPhase
    ? openIssues.some(
        (i: any) => i.phaseId === currentPhase.id && i.severity === "CRITICAL"
      )
    : false;
  const canPassCurrentPhase =
    testingStatus.isOpen && currentPhaseFailedCount === 0 && !currentPhaseCriticalOpen;

  const handleTaskTestRedirect = (phaseId: string, taskIdx: number) => {
    const baseRolePath =
      effectiveRole === "SEC" ? "/tatva/sec" : effectiveRole === "EB" ? "/tatva/eb" : "/tatva/del";
    const scrollToSim = (simId: string) => {
      const el = document.getElementById(simId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        const input = el.querySelector("input, button") as HTMLElement | null;
        if (input) setTimeout(() => input.focus(), 250);
      }
    };

    if (phaseId === "phase_01") {
      window.location.assign("/tatva/login");
      return;
    }
    if (phaseId === "phase_02") {
      const targets = [
        `${baseRolePath}?tab=overview`,
        `${baseRolePath}?tab=settings`,
        `${baseRolePath}?tab=permissions`,
        `${baseRolePath}?tab=${role === "SEC" ? "committees" : "delegates"}`,
        "/tatva/login"
      ];
      window.location.assign(targets[taskIdx] || baseRolePath);
      return;
    }
    if (phaseId === "phase_03") {
      if (taskIdx === 5) {
        window.location.assign("/tatva/floors");
      } else {
        scrollToSim("sim-floors");
      }
      return;
    }
    if (phaseId === "phase_04") {
      if (taskIdx === 5) {
        window.location.assign(`${baseRolePath}?tab=inbox`);
      } else {
        scrollToSim("sim-chits");
      }
      return;
    }
    if (phaseId === "phase_05") {
      if (taskIdx >= 3 && role === "SEC") {
        window.location.assign("/tatva/sec?tab=direct-oversight");
      } else {
        scrollToSim("sim-direct");
      }
      return;
    }
    if (phaseId === "phase_06") {
      if (taskIdx >= 4) {
        window.location.assign(`${baseRolePath}?tab=permissions`);
      } else {
        scrollToSim("sim-eb-ops");
      }
      return;
    }
    if (phaseId === "phase_07") {
      if (taskIdx === 2) {
        window.location.assign(`${baseRolePath}?tab=announcements`);
      } else if (taskIdx === 5) {
        window.location.assign(`${baseRolePath}?tab=inbox`);
      } else {
        window.location.assign(`${baseRolePath}?tab=overview`);
      }
      return;
    }
    if (phaseId === "phase_08") {
      if (taskIdx === 6) {
        postTestAction({ action: "SET_CURRENT_PHASE", phaseNumber: 9 });
        return;
      }
      const targets = [
        `${baseRolePath}?tab=${role === "SEC" ? "committees" : "delegates"}`,
        role === "SEC" ? "/tatva/sec?tab=users" : "/tatva/login",
        role === "SEC" ? "/tatva/sec?tab=users" : "/tatva/login",
        "/tatva/test",
        role === "SEC" ? "/tatva/sec?tab=audit" : "/tatva/eb?tab=analytics",
        `${baseRolePath}?tab=inbox`
      ];
      window.location.assign(targets[taskIdx] || baseRolePath);
    }
  };

  return (
    <div className="space-y-6">
      {/* Persistent TEST MODE Banner */}
      <div className="p-4 rounded-2xl bg-amber-950/70 border border-amber-500/50 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <FlaskConical className="w-5 h-5 text-amber-300 shrink-0" />
          <div>
            <div className="text-xs font-mono font-bold uppercase tracking-[0.2em] text-amber-200">
              TEST MODE — SIMULATED DATA ONLY
            </div>
            <div className="text-xs text-amber-100/80 mt-0.5">
              Isolated pre-conference testing environment ({effectiveRole} · {selectedComm}
              {role === "SEC" && effectiveRole !== "SEC" ? " — Founder Role Preview" : ""}). Zero test data touches live conference records.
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

      {/* SEC / Founder Master Controls */}
      {role === "SEC" && (
        <div className="p-4 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-mono uppercase text-slate-400">Founder Role Switch (0 → Top End):</span>
              <div className="inline-flex rounded-xl bg-[#070E1A] border border-slate-700 p-0.5">
                {(["DEL", "EB", "SEC"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setSimulatedRole(r);
                      if (r !== "SEC" && activeView === "sec-oversight") {
                        setActiveView("journey");
                      }
                      setStatusNote(
                        `Switched Founder Test View to ${
                          r === "DEL"
                            ? "DEL (Delegate — Level 0)"
                            : r === "EB"
                            ? "EB (Executive Board)"
                            : "SEC (Secretariat — Top End)"
                        } in ${selectedComm}.`
                      );
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-mono uppercase transition-colors ${
                      effectiveRole === r
                        ? r === "DEL"
                          ? "bg-emerald-600 text-white"
                          : r === "EB"
                          ? "bg-blue-600 text-white"
                          : "bg-purple-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <span className="text-xs font-mono uppercase text-slate-400">Committee:</span>
              <select
                value={selectedComm}
                onChange={(e) => setSelectedComm(e.target.value)}
                className="rounded-xl bg-[#070E1A] border border-slate-700 px-3 py-1.5 text-xs text-white"
              >
                <option value="UNCSW">UNCSW</option>
                <option value="AIPPM">AIPPM</option>
              </select>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setActiveView("journey")}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono uppercase ${
                  activeView === "journey"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-900 text-slate-300 border border-slate-700"
                }`}
              >
                8-Phase Journey
              </button>
              <button
                type="button"
                onClick={() => setActiveView("sec-oversight")}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono uppercase ${
                  activeView === "sec-oversight"
                    ? "bg-purple-600 text-white"
                    : "bg-slate-900 text-slate-300 border border-slate-700"
                }`}
              >
                SEC Oversight &amp; Readiness
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
            <div className="text-[11px] font-mono text-slate-400">
              Active Perspective:{" "}
              <strong className="text-white">
                {effectiveRole === "DEL"
                  ? `Delegate (${selectedComm}) — Floor submissions & private Direct Chits`
                  : effectiveRole === "EB"
                  ? `Executive Board (${selectedComm}) — Floor control & committee Chits (Direct Chits hidden)`
                  : "Secretariat (UNCSW & AIPPM) — Full governance, Direct Chit oversight & readiness"}
              </strong>
            </div>
            <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                postTestAction(
                  { action: "SEC_TOGGLE_TESTING", enabled: testingStatus.isManuallyDisabled },
                  testingStatus.isManuallyDisabled
                    ? "TEST PORTAL → ON (Saved progress preserved)."
                    : "TEST PORTAL → OFF (Saved progress & reports preserved)."
                )
              }
              className={`px-3 py-1.5 rounded-xl text-xs font-mono uppercase border ${
                testingStatus.isManuallyDisabled
                  ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300"
                  : "bg-amber-950/60 border-amber-500/40 text-amber-200"
              }`}
            >
              {testingStatus.isManuallyDisabled ? "TEST PORTAL: OFF → Turn ON" : "TEST PORTAL: ON → Turn OFF"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm("Reset all simulated TEST- chits, floors, and phase progress? Production is untouched.")) {
                  try {
                    localStorage.removeItem(storageKey);
                  } catch {}
                  postTestAction({ action: "SEC_RESET_TEST_DATA" }, "Simulated test data reset.");
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-red-950/60 border border-red-500/30 text-xs font-mono text-red-300 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Test Data
            </button>
          </div>
          </div>
        </div>
      )}

      {/* MAIN VIEW: GUIDED 8-PHASE JOURNEY */}
      {activeView === "journey" && (
        <div className="space-y-6">
          {/* Journey Header & Progress */}
          <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-emerald-300">
                  <span>TEST PORTAL</span>
                  <span>·</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40">
                    {testingStatus.isOpen ? "ENABLED" : "CLOSED"}
                  </span>
                </div>
                <h2 className="text-2xl font-bold text-white mt-2">Let&apos;s test the portal.</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Follow each phase in order. Complete the required checks, report any problems, and proceed to the next phase.
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold font-mono text-blue-400">
                  {completedPhasesCount} of {totalPhases}
                </div>
                <div className="text-[11px] font-mono text-slate-400">phases completed ({progressPct}%)</div>
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
              <div className="h-full bg-blue-500 transition-all" style={{ width: `${progressPct}%` }} />
            </div>

            {/* Phase Stepper */}
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-9 gap-2 pt-2">
              {phases.map((ph) => {
                const st = journey.phaseStatuses?.[ph.id] || "NOT_STARTED";
                const isActive = currentPhaseNum === ph.number;
                const statusColor =
                  st === "PASSED"
                    ? "border-emerald-500/50 bg-emerald-950/30 text-emerald-300"
                    : st === "FAILED"
                    ? "border-red-500/50 bg-red-950/30 text-red-300"
                    : st === "NEEDS_RETEST"
                    ? "border-amber-500/50 bg-amber-950/30 text-amber-300"
                    : isActive
                    ? "border-blue-500 bg-blue-950/40 text-white"
                    : "border-slate-800 bg-[#070E1A] text-slate-400";

                return (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() =>
                      postTestAction({ action: "SET_CURRENT_PHASE", phaseNumber: ph.number })
                    }
                    className={`p-2.5 rounded-xl border text-left transition-colors ${statusColor} ${
                      isActive ? "ring-2 ring-blue-500/50" : ""
                    }`}
                  >
                    <div className="text-[10px] font-mono font-bold">
                      {String(ph.number).padStart(2, "0")}
                    </div>
                    <div className="text-[11px] font-semibold truncate mt-0.5">{ph.title}</div>
                    <div className="text-[9px] font-mono uppercase opacity-80 mt-0.5">
                      {st.replace(/_/g, " ")}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => postTestAction({ action: "SET_CURRENT_PHASE", phaseNumber: 9 })}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  currentPhaseNum === 9
                    ? "border-purple-500 bg-purple-950/40 text-white ring-2 ring-purple-500/50"
                    : "border-slate-800 bg-[#070E1A] text-slate-400"
                }`}
              >
                <div className="text-[10px] font-mono font-bold">FINAL</div>
                <div className="text-[11px] font-semibold truncate mt-0.5">REVIEW</div>
                <div className="text-[9px] font-mono uppercase opacity-80 mt-0.5">SUBMISSION</div>
              </button>
            </div>
          </div>

          {/* ACTIVE PHASE SCREEN (01 - 08) */}
          {currentPhase && (
            <div className="p-6 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="text-xs font-mono uppercase tracking-[0.2em] text-blue-400">
                    {currentPhase.code} · PHASE COMPLETION ({completedPhasesCount}/{totalPhases})
                  </div>
                  <h3 className="text-xl font-bold text-white mt-1">{currentPhase.title}</h3>
                </div>
                <span className="px-3 py-1 rounded-xl bg-[#070E1A] border border-slate-700 text-xs font-mono text-slate-200">
                  Status: {(journey.phaseStatuses?.[currentPhase.id] || "NOT_STARTED").replace(/_/g, " ")}
                </span>
              </div>

              {/* 1. What to test */}
              <div className="p-4 rounded-xl bg-[#070E1A] border border-slate-800/80 space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-wider text-blue-300 font-bold">
                  1. What to test
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{currentPhase.whatToTest}</p>
              </div>

              {/* 2. Step-by-step tasks */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-blue-300 font-bold">
                  2. Step-by-step tasks (progress auto-saves)
                </div>
                <div className="space-y-2">
                  {currentPhase.tasks.map((task: string, idx: number) => {
                    const isPassed = (journey.checkedTasks?.[currentPhase.id] || []).includes(idx);
                    const isFailed = (journey.failedTasks?.[currentPhase.id] || []).includes(idx);

                    return (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                          isPassed
                            ? "bg-emerald-950/20 border-emerald-500/40"
                            : isFailed
                            ? "bg-red-950/20 border-red-500/40"
                            : "bg-[#070E1A] border-slate-800"
                        }`}
                      >
                        <div className="text-xs text-slate-200 flex items-center gap-2.5">
                          <span className="font-mono text-[11px] text-slate-500">
                            {String(idx + 1).padStart(2, "0")}.
                          </span>
                          <span>{task}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTaskTestRedirect(currentPhase.id, idx)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-mono flex items-center gap-1 border bg-blue-950/70 border-blue-500/40 text-blue-200 hover:bg-blue-900/70"
                          >
                            <Play className="w-3 h-3" /> Test
                          </button>
                          <button
                            type="button"
                            disabled={!testingStatus.isOpen}
                            onClick={() =>
                              postTestAction({
                                action: "TOGGLE_PHASE_TASK",
                                phaseId: currentPhase.id,
                                taskIndex: idx,
                                result: isPassed ? "CLEAR" : "PASS"
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono flex items-center gap-1 border ${
                              isPassed
                                ? "bg-emerald-600 border-emerald-500 text-white"
                                : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                          </button>
                          <button
                            type="button"
                            disabled={!testingStatus.isOpen}
                            onClick={() =>
                              postTestAction({
                                action: "TOGGLE_PHASE_TASK",
                                phaseId: currentPhase.id,
                                taskIndex: idx,
                                result: isFailed ? "CLEAR" : "FAIL"
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono flex items-center gap-1 border ${
                              isFailed
                                ? "bg-red-600 border-red-500 text-white"
                                : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                            }`}
                          >
                            <XCircle className="w-3.5 h-3.5" /> Fail
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. Expected Result */}
              <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/30 space-y-1">
                <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-300 font-bold">
                  3. Expected result
                </div>
                <p className="text-xs text-emerald-100/90 leading-relaxed">{currentPhase.expectedResult}</p>
              </div>

              {/* Inline Interactive Simulators for Phases 03 - 06 */}
              {currentPhase.simulator === "floors" && (
                <div id="sim-floors" className="p-4 rounded-xl bg-[#070E1A] border border-slate-800 space-y-3">
                  <div className="text-xs font-mono uppercase text-amber-300 font-bold flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" /> Simulated Chit Floor Sandbox
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={floorName}
                      onChange={(e) => setFloorName(e.target.value)}
                      placeholder="Custom Test Floor Name"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={floorDesc}
                      onChange={(e) => setFloorDesc(e.target.value)}
                      placeholder="Floor description / instructions"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={!testingStatus.isOpen || !floorName.trim()}
                      onClick={async () => {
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
                      className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase"
                    >
                      Create Test Floor
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {(data.testFloors || []).slice(0, 5).map((f: any) => (
                      <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0B1526] border border-slate-800 text-xs">
                        <span className="text-white font-medium">{f.name} ({f.status})</span>
                        <div className="flex gap-1.5">
                          {(["OPEN", "PAUSED", "CLOSED"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                postTestAction(
                                  { action: "UPDATE_TEST_FLOOR_STATUS", floorId: f.id, status: st },
                                  `${f.name} set to ${st}.`
                                )
                              }
                              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-300"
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

              {currentPhase.simulator === "chits" && (
                <div id="sim-chits" className="p-4 rounded-xl bg-[#070E1A] border border-slate-800 space-y-3">
                  <div className="text-xs font-mono uppercase text-amber-300 font-bold flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5" /> Simulated Test Chit Submission
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={chitSubject}
                      onChange={(e) => setChitSubject(e.target.value)}
                      placeholder="Test Chit Subject"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={chitMsg}
                      onChange={(e) => setChitMsg(e.target.value)}
                      placeholder="Test Chit Message"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={!testingStatus.isOpen || !chitSubject.trim() || !chitMsg.trim()}
                      onClick={async () => {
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
                      className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase"
                    >
                      Submit TEST- Chit
                    </button>
                  </div>
                </div>
              )}

              {currentPhase.simulator === "direct" && (
                <div id="sim-direct" className="p-4 rounded-xl bg-[#070E1A] border border-slate-800 space-y-3">
                  <div className="text-xs font-mono uppercase text-amber-300 font-bold">
                    Simulated Delegate-to-Delegate Direct Chit
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      value={dcRecipient}
                      onChange={(e) => setDcRecipient(e.target.value)}
                      placeholder="Recipient Delegate"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={dcSubject}
                      onChange={(e) => setDcSubject(e.target.value)}
                      placeholder="Subject"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={dcMsg}
                      onChange={(e) => setDcMsg(e.target.value)}
                      placeholder="Private Direct Chit message"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={!testingStatus.isOpen || !dcSubject.trim() || !dcMsg.trim()}
                      onClick={async () => {
                        if (
                          await postTestAction(
                            {
                              action: "CREATE_TEST_DIRECT_CHIT",
                              recipientLabel: dcRecipient,
                              subject: dcSubject,
                              message: dcMsg
                            },
                            "Simulated TEST-DC- Direct Chit created."
                          )
                        ) {
                          setDcSubject("");
                          setDcMsg("");
                        }
                      }}
                      className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-mono uppercase"
                    >
                      Send TEST-DC-
                    </button>
                  </div>
                </div>
              )}

              {currentPhase.simulator === "eb-ops" && (
                <div id="sim-eb-ops" className="p-4 rounded-xl bg-[#070E1A] border border-slate-800 space-y-2">
                  <div className="text-xs font-mono uppercase text-amber-300 font-bold">
                    Simulated EB Chit Operations
                  </div>
                  {(data.testChits || []).length === 0 ? (
                    <div className="text-xs text-slate-400">
                      No TEST- Chits yet. Submit one in Phase 04 first to test replies &amp; forwarding.
                    </div>
                  ) : (
                    (data.testChits || []).slice(0, 4).map((c: any) => (
                      <div key={c.id} className="p-3 rounded-lg bg-[#0B1526] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-mono text-amber-300 mr-2">{c.chitCode}</span>
                          <span className="text-white font-semibold">{c.subject}</span>
                          <span className="ml-2 text-slate-400">({c.status})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => postTestAction({ action: "ACT_ON_TEST_CHIT", chitId: c.id, subAction: "REPLY" })}
                            className="px-2 py-1 rounded bg-blue-950 border border-blue-500/40 text-blue-200 text-[10px] font-mono"
                          >
                            Reply
                          </button>
                          <button
                            type="button"
                            onClick={() => postTestAction({ action: "ACT_ON_TEST_CHIT", chitId: c.id, subAction: "ADD_NOTE" })}
                            className="px-2 py-1 rounded bg-amber-950 border border-amber-500/40 text-amber-200 text-[10px] font-mono"
                          >
                            Internal Note
                          </button>
                          <button
                            type="button"
                            onClick={() => postTestAction({ action: "ACT_ON_TEST_CHIT", chitId: c.id, subAction: "FORWARD_TO_SEC" })}
                            className="px-2 py-1 rounded bg-purple-950 border border-purple-500/40 text-purple-200 text-[10px] font-mono"
                          >
                            Forward SEC
                          </button>
                          <button
                            type="button"
                            onClick={() => postTestAction({ action: "ACT_ON_TEST_CHIT", chitId: c.id, subAction: "RESOLVE" })}
                            className="px-2 py-1 rounded bg-emerald-950 border border-emerald-500/40 text-emerald-200 text-[10px] font-mono"
                          >
                            Resolve
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Phase Validation Warning */}
              {(currentPhaseFailedCount > 0 || currentPhaseCriticalOpen) && (
                <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    {currentPhaseCriticalOpen
                      ? "This phase has an unresolved CRITICAL issue and cannot be marked as passed."
                      : "One or more checks are marked Failed. Resolve or report an issue — failed checks cannot be marked as passed."}
                  </span>
                </div>
              )}

              {/* 4, 5, 6: Mark as Passed / Report an Issue / Save & Continue */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={currentPhaseNum <= 1}
                    onClick={() =>
                      postTestAction({ action: "SET_CURRENT_PHASE", phaseNumber: currentPhaseNum - 1 })
                    }
                    className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-slate-300 disabled:opacity-40 flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <button
                    type="button"
                    disabled={!testingStatus.isOpen}
                    onClick={() => setShowIssueModal((v) => !v)}
                    className="px-3.5 py-2 rounded-xl bg-red-950/60 hover:bg-red-900/60 border border-red-500/40 text-red-200 text-xs font-mono uppercase"
                  >
                    5. Report an Issue
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!canPassCurrentPhase}
                    onClick={() =>
                      postTestAction(
                        { action: "MARK_PHASE_PASSED", phaseId: currentPhase.id, advance: false },
                        `${currentPhase.code} marked as PASSED.`
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 text-white text-xs font-mono uppercase"
                  >
                    4. Mark as Passed
                  </button>
                  <button
                    type="button"
                    disabled={!testingStatus.isOpen}
                    onClick={async () => {
                      if (canPassCurrentPhase) {
                        await postTestAction(
                          { action: "MARK_PHASE_PASSED", phaseId: currentPhase.id, advance: true },
                          `${currentPhase.code} saved.`
                        );
                      } else {
                        await postTestAction({
                          action: "SET_CURRENT_PHASE",
                          phaseNumber: Math.min(9, currentPhaseNum + 1)
                        });
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-mono uppercase flex items-center gap-1.5"
                  >
                    <span>6. Save &amp; Continue</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline Issue Reporting Form */}
              {showIssueModal && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (
                      await postTestAction(
                        {
                          action: "REPORT_TEST_ISSUE",
                          phaseId: currentPhase.id,
                          title: issueTitle,
                          severity: issueSeverity,
                          description: issueDesc,
                          stepsToReproduce: issueSteps,
                          expectedResult: issueExpected,
                          actualResult: issueActual
                        },
                        `Issue reported for ${currentPhase.code}.`
                      )
                    ) {
                      setIssueTitle("");
                      setIssueDesc("");
                      setIssueSteps("");
                      setIssueExpected("");
                      setIssueActual("");
                      setShowIssueModal(false);
                    }
                  }}
                  className="p-4 rounded-xl bg-[#070E1A] border border-red-500/40 space-y-3"
                >
                  <div className="text-xs font-mono uppercase text-red-300 font-bold">
                    Report Issue in {currentPhase.code} — {currentPhase.title}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      required
                      value={issueTitle}
                      onChange={(e) => setIssueTitle(e.target.value)}
                      placeholder="Issue Title"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={issueSeverity}
                      onChange={(e) => setIssueSeverity(e.target.value as any)}
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    >
                      <option value="CRITICAL">CRITICAL (Blocks Phase Pass)</option>
                      <option value="HIGH">HIGH</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="LOW">LOW</option>
                    </select>
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={issueDesc}
                    onChange={(e) => setIssueDesc(e.target.value)}
                    placeholder="Describe the failed or incorrect behaviour..."
                    className="w-full rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={issueSteps}
                      onChange={(e) => setIssueSteps(e.target.value)}
                      placeholder="Steps to reproduce"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={issueExpected}
                      onChange={(e) => setIssueExpected(e.target.value)}
                      placeholder="Expected result"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      value={issueActual}
                      onChange={(e) => setIssueActual(e.target.value)}
                      placeholder="Actual result"
                      className="rounded-lg bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-600 text-white text-xs font-mono uppercase"
                  >
                    Submit Issue to Secretariat
                  </button>
                </form>
              )}
            </div>
          )}

          {/* FINAL TESTING REVIEW SCREEN (Phase 9) */}
          {currentPhaseNum === 9 && (
            <div className="p-6 rounded-2xl bg-[#0B1526] border border-purple-500/40 space-y-6">
              <div>
                <div className="text-xs font-mono uppercase tracking-[0.2em] text-purple-300">
                  TESTING REVIEW
                </div>
                <h3 className="text-2xl font-bold text-white mt-1">
                  Your testing journey is complete.
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Final submission is sent to the Secretariat for review. It does not automatically certify the portal as ready.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl bg-[#070E1A] border border-slate-800">
                  <div className="text-[11px] font-mono text-slate-400">Phases Completed</div>
                  <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">
                    {completedPhasesCount}/{totalPhases}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-[#070E1A] border border-slate-800">
                  <div className="text-[11px] font-mono text-slate-400">Failed Checks</div>
                  <div className="text-2xl font-bold font-mono text-red-400 mt-1">
                    {totalFailedChecks}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-[#070E1A] border border-slate-800">
                  <div className="text-[11px] font-mono text-slate-400">Open Issues</div>
                  <div className="text-2xl font-bold font-mono text-amber-400 mt-1">
                    {openIssues.length}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-[#070E1A] border border-slate-800">
                  <div className="text-[11px] font-mono text-slate-400">Retests Required</div>
                  <div className="text-2xl font-bold font-mono text-blue-400 mt-1">
                    {retestPhases.length}
                  </div>
                </div>
              </div>

              {openIssues.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-mono uppercase text-slate-300">Open Issues</div>
                  {openIssues.map((iss: any) => (
                    <div key={iss.id} className="p-3 rounded-xl bg-[#070E1A] border border-slate-800 text-xs flex justify-between">
                      <span>
                        <strong className="text-amber-300 font-mono mr-2">{iss.id}</strong>
                        <span className="text-white">{iss.title}</span>
                      </span>
                      <span className="font-mono text-red-300">{iss.severity} · {iss.status}</span>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await postTestAction(
                      { action: "SUBMIT_FINAL_TEST_REPORT", finalStatus, remarks: finalRemarks },
                      "Final testing submission sent to the Secretariat."
                    )
                  ) {
                    setFinalRemarks("");
                  }
                }}
                className="p-5 rounded-xl bg-[#070E1A] border border-slate-800 space-y-3"
              >
                <div className="text-xs font-mono uppercase text-slate-200 font-bold">
                  Final Submission
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={finalStatus}
                    onChange={(e) => setFinalStatus(e.target.value as any)}
                    className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="TESTING_COMPLETED">TESTING COMPLETED</option>
                    <option value="COMPLETED_WITH_ISSUES">COMPLETED WITH ISSUES</option>
                    <option value="TESTING_INCOMPLETE">TESTING INCOMPLETE</option>
                  </select>
                  <input
                    value={finalRemarks}
                    onChange={(e) => setFinalRemarks(e.target.value)}
                    placeholder="Final remarks for Secretariat..."
                    className="rounded-xl bg-[#0B1526] border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!testingStatus.isOpen}
                  className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:opacity-50 text-white text-xs font-mono uppercase"
                >
                  Submit Final Review to Secretariat
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* SEC OVERSIGHT & READINESS */}
      {activeView === "sec-oversight" && role === "SEC" && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-[#0B1526] border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-white">
                System Readiness Classification:{" "}
                <span className="font-mono text-amber-300">
                  {(data.readiness?.status || "NOT_READY").replace(/_/g, " ")}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Open Issues: {openIssues.length} · Critical:{" "}
                {openIssues.filter((i: any) => i.severity === "CRITICAL").length}
              </div>
            </div>
            <input
              value={readinessNotes}
              onChange={(e) => setReadinessNotes(e.target.value)}
              placeholder="Secretariat certification notes..."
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
                      `Readiness set to ${st.replace(/_/g, " ")}.`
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
            <h3 className="text-sm font-bold text-white">Committee-Wise Phase Progress &amp; Retest Control</h3>
            {(data.allProgress || []).length === 0 ? (
              <div className="text-xs text-slate-400">No testing sessions recorded yet.</div>
            ) : (
              <div className="space-y-3">
                {data.allProgress.map((p: any) => (
                  <div key={p.id} className="p-3.5 rounded-xl bg-[#070E1A] border border-slate-800 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-white font-mono">
                        {p.committeeCode} · {p.userRole} ({p.userId.slice(0, 8)})
                      </span>
                      <span className="text-emerald-300 font-mono">
                        {p.passedCount || 0} / {p.totalPhases || 8} phases passed
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {phases.map((ph) => {
                        const st = p.journey?.phaseStatuses?.[ph.id] || "NOT_STARTED";
                        return (
                          <button
                            key={ph.id}
                            type="button"
                            title={`Reopen ${ph.code} for retesting`}
                            onClick={() =>
                              postTestAction(
                                { action: "SEC_REOPEN_PHASE", userId: p.userId, phaseId: ph.id },
                                `Reopened ${ph.code} for retesting.`
                              )
                            }
                            className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-300 hover:border-amber-500/50"
                          >
                            P{ph.number}: {st.replace(/_/g, " ")}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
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
                type="button"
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
        </div>
      )}
    </div>
  );
}
