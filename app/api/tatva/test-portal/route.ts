import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getTestingPortalStatus, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

type PhaseStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "PASSED"
  | "FAILED"
  | "NEEDS_RETEST";

interface TestingPhaseDefinition {
  id: string;
  number: number;
  code: string;
  title: string;
  whatToTest: string;
  tasks: string[];
  expectedResult: string;
  simulator?: "floors" | "chits" | "direct" | "eb-ops" | null;
}

const TESTING_PHASES: TestingPhaseDefinition[] = [
  {
    id: "phase_01",
    number: 1,
    code: "PHASE 01",
    title: "ACCESS & AUTHENTICATION",
    whatToTest:
      "Verify passwordless email OTP authentication, validation, resend cooldowns, expiry handling, and role-based dashboard redirection.",
    tasks: [
      "Enter a registered test email address",
      "Click SEND EMAIL VERIFICATION",
      "Check the verification email and enter the correct 6-digit OTP",
      "Try an incorrect OTP and confirm error + attempt counter",
      "Test expired OTP handling and resend verification cooldown (45s)",
      "Verify correct role-based redirection (SEC / EB / DEL)"
    ],
    expectedResult:
      "Only authorised accounts receive OTPs, invalid/expired codes are rejected, and verified users land on their assigned dashboard.",
    simulator: null
  },
  {
    id: "phase_02",
    number: 2,
    code: "PHASE 02",
    title: "DASHBOARD & ACCOUNT",
    whatToTest:
      "Verify dashboard navigation, profile details, role permissions, committee access boundaries, and session logout/expiry.",
    tasks: [
      "Verify all sidebar navigation items for your role load cleanly",
      "Check profile information (name, user ID, role, committee/portfolio)",
      "Verify role-specific permissions (no restricted controls visible)",
      "Verify committee access scope matches assignment",
      "Test logout and automatic session expiry / test-mode isolation"
    ],
    expectedResult:
      "Each role sees only its authorised navigation, accurate profile data, and clean logout/session enforcement.",
    simulator: null
  },
  {
    id: "phase_03",
    number: 3,
    code: "PHASE 03",
    title: "CHIT FLOOR MANAGEMENT",
    whatToTest:
      "Verify Chit Floor viewing, custom floor creation, instruction editing, OPEN/CLOSED/PAUSED controls, scheduling/archiving, and CLOSED floor visibility.",
    tasks: [
      "View existing default Chit Floors",
      "Create a custom test Chit Floor below",
      "Edit floor description / delegate instructions",
      "Toggle floor status between OPEN, CLOSED, and PAUSED",
      "Test floor scheduling and archiving behaviour",
      "Verify CLOSED floors remain visible to delegates with a CLOSED label"
    ],
    expectedResult:
      "Authorised EB/SEC can manage custom and default floors; CLOSED floors remain visible while blocking new submissions.",
    simulator: "floors"
  },
  {
    id: "phase_04",
    number: 4,
    code: "PHASE 04",
    title: "DELEGATE CHIT SUBMISSION",
    whatToTest:
      "Verify selecting an open Chit Floor, submitting a test Chit, unique TEST- ID generation, submission limits, closed-floor blocking, and EB inbox delivery.",
    tasks: [
      "Select an open Chit Floor and review its instructions",
      "Submit a simulated test Chit below",
      "Verify unique TEST-UNCSW / TEST-AIPPM Chit ID generation",
      "Test delegate submission limits (when enabled)",
      "Verify submissions to CLOSED floors are rejected",
      "Confirm the submitted test Chit appears in the committee EB inbox"
    ],
    expectedResult:
      "Valid submissions generate unique TEST- IDs and appear in the correct committee inbox; closed floors and limits block excess submissions.",
    simulator: "chits"
  },
  {
    id: "phase_05",
    number: 5,
    code: "PHASE 05",
    title: "DIRECT CHITS",
    whatToTest:
      "Verify delegate-to-delegate Direct Chits, sent/received folders, read status, EB blindness, SEC audited oversight, and committee isolation.",
    tasks: [
      "Send a simulated delegate-to-delegate Direct Chit below",
      "Verify received and sent Direct Chit folders",
      "Check read status tracking",
      "Verify Executive Board accounts cannot view Direct Chit content",
      "Verify Secretariat retains audited oversight across committees",
      "Confirm cross-committee Direct Chits (UNCSW ↔ AIPPM) are blocked"
    ],
    expectedResult:
      "Delegates communicate privately within their own committee; EB has zero access; SEC has audited oversight.",
    simulator: "direct"
  },
  {
    id: "phase_06",
    number: 6,
    code: "PHASE 06",
    title: "EB OPERATIONS & PERMISSIONS",
    whatToTest:
      "Verify EB Chit lifecycle actions, internal notes visibility settings, SEC access toggles, and Chairperson/SEC floor override permissions.",
    tasks: [
      "Reply to a simulated test Chit below",
      "Request clarification from delegate",
      "Forward an escalated test Chit to Secretariat",
      "Resolve and decline a Chit with explanation",
      "Test Internal Notes visibility (Entire EB vs Assigned EB only)",
      "Test SEC access toggle for internal notes",
      "Verify Chairperson / SEC floor override permissions"
    ],
    expectedResult:
      "All lifecycle transitions update status history, internal notes stay hidden from delegates, and configured visibility rules apply.",
    simulator: "eb-ops"
  },
  {
    id: "phase_07",
    number: 7,
    code: "PHASE 07",
    title: "NOTIFICATIONS & COMMUNICATION",
    whatToTest:
      "Verify in-app Chit, Direct Chit, announcement, and floor status notifications, read/unread state, and search/filter controls.",
    tasks: [
      "Verify Chit submission and reply notifications",
      "Verify Direct Chit arrival notifications (without exposing content to EB)",
      "Publish and pin a test announcement",
      "Verify floor open/close notifications",
      "Test notification read/unread badges and mark-all-read",
      "Test search by Chit ID, delegate, and status/floor filters"
    ],
    expectedResult:
      "Notifications reach only intended recipients without touching real delegates, and search/filters respect role permissions.",
    simulator: null
  },
  {
    id: "phase_08",
    number: 8,
    code: "PHASE 08",
    title: "SECURITY & FINAL VERIFICATION",
    whatToTest:
      "Verify strict UNCSW/AIPPM isolation, unauthorised/suspended account blocks, session security, audit logs, and test/production data separation.",
    tasks: [
      "Verify UNCSW and AIPPM records are strictly isolated",
      "Verify delegates and unregistered emails cannot access /tatva/test",
      "Verify suspended accounts are blocked immediately",
      "Verify auto-logout on tab switch/close and session security",
      "Inspect audit logs for administrative actions",
      "Confirm zero test records appear in production tables",
      "Proceed to Final Testing Review & submit committee report"
    ],
    expectedResult:
      "All security boundaries, isolation rules, and audit logs hold firm with zero impact on production conference data.",
    simulator: null
  }
];

const SIMULATED_TEST_ACCOUNTS = [
  { id: "TEST-SEC-01", label: "SEC Administrator (TEST ONLY)", role: "SEC", committee: "ALL" },
  { id: "TEST-UNCSW-CHAIR", label: "UNCSW Chairperson (TEST ONLY)", role: "EB", committee: "UNCSW" },
  { id: "TEST-UNCSW-DEP", label: "UNCSW Deputy Chairperson (TEST ONLY)", role: "EB", committee: "UNCSW" },
  { id: "TEST-UNCSW-EB", label: "UNCSW EB Member (TEST ONLY)", role: "EB", committee: "UNCSW" },
  { id: "TEST-AIPPM-CHAIR", label: "AIPPM Chairperson (TEST ONLY)", role: "EB", committee: "AIPPM" },
  { id: "TEST-AIPPM-DEP", label: "AIPPM Deputy Chairperson (TEST ONLY)", role: "EB", committee: "AIPPM" },
  { id: "TEST-AIPPM-EB", label: "AIPPM EB Member (TEST ONLY)", role: "EB", committee: "AIPPM" },
  { id: "TEST-UNCSW-DEL", label: "UNCSW Delegate — Simulated (TEST ONLY)", role: "DEL", committee: "UNCSW" },
  { id: "TEST-AIPPM-DEL", label: "AIPPM Delegate — Simulated (TEST ONLY)", role: "DEL", committee: "AIPPM" }
];

const ISSUES_CONFIG_KEY = "TEST_PORTAL_ISSUES_JSON";
const FINAL_REPORTS_CONFIG_KEY = "TEST_PORTAL_FINAL_REPORTS_JSON";
const READINESS_CONFIG_KEY = "TEST_PORTAL_READINESS_JSON";

interface JourneyState {
  currentPhase: number; // 1..8, or 9 for Review screen
  phaseStatuses: Record<string, PhaseStatus>;
  checkedTasks: Record<string, number[]>;
  failedTasks: Record<string, number[]>;
  updatedAt?: number;
}

function parseJourneyState(rawJson?: string | null): JourneyState {
  const empty: JourneyState = {
    currentPhase: 1,
    phaseStatuses: {},
    checkedTasks: {},
    failedTasks: {},
    updatedAt: 0
  };
  if (!rawJson) return empty;
  try {
    const parsed = JSON.parse(rawJson);
    if (parsed && typeof parsed === "object" && parsed.phaseStatuses) {
      return {
        currentPhase: Number(parsed.currentPhase) || 1,
        phaseStatuses: parsed.phaseStatuses || {},
        checkedTasks: parsed.checkedTasks || {},
        failedTasks: parsed.failedTasks || {},
        updatedAt: Number(parsed.updatedAt) || 0
      };
    }
  } catch {
    // ignore malformed json
  }
  return empty;
}

async function getJsonConfig<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.tatvaSystemConfig.findUnique({ where: { key } });
  if (!row?.value) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

async function setJsonConfig(key: string, value: unknown) {
  await prisma.tatvaSystemConfig.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value) }
  });
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const status = await getTestingPortalStatus();
  const { searchParams } = new URL(req.url);
  const committeeFilter =
    user.role === "SEC"
      ? searchParams.get("committeeCode") || "ALL"
      : user.committee?.code || "UNCSW";

  const whereComm = committeeFilter !== "ALL" ? { committeeCode: committeeFilter } : {};

  const [
    testFloors,
    testChits,
    testDirectChits,
    testFeedback,
    myProgress,
    allProgress,
    testAuditLogs,
    issues,
    finalReports,
    readiness
  ] = await Promise.all([
    prisma.tatvaTestFloor.findMany({ where: whereComm, orderBy: { createdAt: "desc" } }),
    prisma.tatvaTestChit.findMany({ where: whereComm, orderBy: { createdAt: "desc" } }),
    prisma.tatvaTestDirectChit.findMany({ where: whereComm, orderBy: { createdAt: "desc" } }),
    user.role === "SEC"
      ? prisma.tatvaTestFeedback.findMany({ orderBy: { createdAt: "desc" } })
      : prisma.tatvaTestFeedback.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    prisma.tatvaTestProgress.findUnique({ where: { userId: user.id } }),
    user.role === "SEC" ? prisma.tatvaTestProgress.findMany({ orderBy: { updatedAt: "desc" } }) : Promise.resolve([]),
    user.role === "SEC"
      ? prisma.tatvaTestAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 80 })
      : prisma.tatvaTestAuditLog.findMany({ where: whereComm, orderBy: { createdAt: "desc" }, take: 30 }),
    getJsonConfig<any[]>(ISSUES_CONFIG_KEY, []),
    getJsonConfig<any[]>(FINAL_REPORTS_CONFIG_KEY, []),
    getJsonConfig<{ status: string; updatedBy?: string; updatedAt?: string; notes?: string }>(
      READINESS_CONFIG_KEY,
      { status: "NOT_READY" }
    )
  ]);

  const journey = parseJourneyState(myProgress?.completedStepsJson);
  const completedPhasesCount = TESTING_PHASES.filter(
    (p) => journey.phaseStatuses[p.id] === "PASSED"
  ).length;

  const visibleIssues =
    user.role === "SEC"
      ? issues
      : issues.filter((i) => i.committeeCode === (user.committee?.code || "UNCSW"));

  return NextResponse.json({
    testingStatus: status,
    phases: TESTING_PHASES,
    journey,
    completedPhasesCount,
    totalPhases: TESTING_PHASES.length,
    simulatedAccounts: SIMULATED_TEST_ACCOUNTS,
    testFloors,
    testChits,
    testDirectChits,
    testFeedback,
    testIssues: visibleIssues,
    finalReports:
      user.role === "SEC"
        ? finalReports
        : finalReports.filter((r) => r.committeeCode === (user.committee?.code || "UNCSW")),
    readiness,
    allProgress: allProgress.map((p) => {
      const j = parseJourneyState(p.completedStepsJson);
      const passedCount = TESTING_PHASES.filter((ph) => j.phaseStatuses[ph.id] === "PASSED").length;
      return {
        ...p,
        journey: j,
        passedCount,
        totalPhases: TESTING_PHASES.length
      };
    }),
    testAuditLogs
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase();

  // SEC administrative controls (do not delete saved progress on toggle off)
  if (user.role === "SEC" && action === "SEC_TOGGLE_TESTING") {
    const enable = Boolean(body.enabled);
    await prisma.tatvaSystemConfig.upsert({
      where: { key: "TESTING_ENABLED" },
      update: { value: enable ? "true" : "false" },
      create: { key: "TESTING_ENABLED", value: enable ? "true" : "false" }
    });
    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: "SEC",
        action: enable ? "SEC_ENABLE_TESTING" : "SEC_DISABLE_TESTING",
        details: `Testing portal set to ${enable ? "ENABLED" : "DISABLED"} (saved progress preserved)`
      }
    });
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      action: enable ? "ENABLE_TEST_PORTAL" : "DISABLE_TEST_PORTAL",
      targetType: "TatvaSystemConfig",
      newValue: String(enable)
    });
    return NextResponse.json({ success: true });
  }

  if (user.role === "SEC" && action === "SEC_EXTEND_DEADLINE") {
    const status = await getTestingPortalStatus();
    if (status.isExpired) {
      return NextResponse.json(
        { error: "Deadline already passed. Extensions must be authorised before the deadline." },
        { status: 400 }
      );
    }
    const newDeadlineIso = String(body.newDeadlineIso || "").trim();
    if (!newDeadlineIso || isNaN(new Date(newDeadlineIso).getTime())) {
      return NextResponse.json({ error: "Valid deadline timestamp is required." }, { status: 400 });
    }
    await prisma.tatvaSystemConfig.upsert({
      where: { key: "TESTING_DEADLINE_OVERRIDE" },
      update: { value: newDeadlineIso },
      create: { key: "TESTING_DEADLINE_OVERRIDE", value: newDeadlineIso }
    });
    return NextResponse.json({ success: true, newDeadlineIso });
  }

  if (user.role === "SEC" && action === "SEC_RESET_TEST_DATA") {
    await prisma.$transaction([
      prisma.tatvaTestChit.deleteMany({}),
      prisma.tatvaTestDirectChit.deleteMany({}),
      prisma.tatvaTestFloor.deleteMany({}),
      prisma.tatvaTestProgress.deleteMany({})
    ]);
    await setJsonConfig(ISSUES_CONFIG_KEY, []);
    await setJsonConfig(FINAL_REPORTS_CONFIG_KEY, []);
    await setJsonConfig(READINESS_CONFIG_KEY, { status: "NOT_READY" });
    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: "SEC",
        action: "SEC_RESET_TEST_DATA",
        details: "Cleared all simulated test records and phase progress. Production untouched."
      }
    });
    return NextResponse.json({ success: true });
  }

  if (user.role === "SEC" && action === "SEC_REOPEN_PHASE") {
    const targetUserId = String(body.userId || "").trim();
    const phaseId = String(body.phaseId || "").trim();
    const existing = await prisma.tatvaTestProgress.findUnique({ where: { userId: targetUserId } });
    if (!existing) {
      return NextResponse.json({ error: "Tester progress record not found." }, { status: 404 });
    }
    const j = parseJourneyState(existing.completedStepsJson);
    j.phaseStatuses[phaseId] = "NEEDS_RETEST";
    const phaseDef = TESTING_PHASES.find((p) => p.id === phaseId);
    if (phaseDef) j.currentPhase = phaseDef.number;
    await prisma.tatvaTestProgress.update({
      where: { userId: targetUserId },
      data: { completedStepsJson: JSON.stringify(j) }
    });
    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: "SEC",
        committeeCode: existing.committeeCode,
        action: "SEC_REOPEN_PHASE",
        details: `Reopened ${phaseId} for retesting`
      }
    });
    return NextResponse.json({ success: true });
  }

  if (user.role === "SEC" && action === "SEC_SET_READINESS") {
    const allowed = ["READY", "READY_WITH_KNOWN_ISSUES", "NOT_READY"];
    const readinessStatus = allowed.includes(body.status) ? body.status : "NOT_READY";
    const updated = {
      status: readinessStatus,
      notes: String(body.notes || "").trim(),
      updatedBy: user.fullName,
      updatedAt: new Date().toISOString()
    };
    await setJsonConfig(READINESS_CONFIG_KEY, updated);
    return NextResponse.json({ readiness: updated });
  }

  if (user.role === "SEC" && action === "SEC_UPDATE_TEST_ISSUE") {
    const issueId = String(body.issueId || "").trim();
    const validStatuses = [
      "REPORTED",
      "UNDER_REVIEW",
      "IN_PROGRESS",
      "FIXED",
      "READY_FOR_RETEST",
      "VERIFIED",
      "CLOSED"
    ];
    const nextStatus = validStatuses.includes(body.status) ? body.status : "UNDER_REVIEW";
    const issues = await getJsonConfig<any[]>(ISSUES_CONFIG_KEY, []);
    const idx = issues.findIndex((i) => i.id === issueId);
    if (idx < 0) return NextResponse.json({ error: "Test issue not found." }, { status: 404 });
    issues[idx] = {
      ...issues[idx],
      status: nextStatus,
      secRemarks: body.secRemarks !== undefined ? String(body.secRemarks) : issues[idx].secRemarks,
      updatedAt: new Date().toISOString()
    };
    await setJsonConfig(ISSUES_CONFIG_KEY, issues);
    return NextResponse.json({ issue: issues[idx] });
  }

  // Enforce automatic deadline closure for interactive journey actions
  const testingStatus = await getTestingPortalStatus();
  if (!testingStatus.isOpen) {
    return NextResponse.json(
      { error: `${testingStatus.closureTitle}: ${testingStatus.closureMessage}` },
      { status: 403 }
    );
  }

  const committeeCode =
    user.role === "SEC" && ["UNCSW", "AIPPM"].includes(body.committeeCode)
      ? body.committeeCode
      : user.committee?.code || "UNCSW";

  const saveJourney = async (mutator: (j: JourneyState) => void) => {
    const existing = await prisma.tatvaTestProgress.findUnique({ where: { userId: user.id } });
    const j = parseJourneyState(existing?.completedStepsJson);
    mutator(j);
    j.updatedAt = Date.now();
    await prisma.tatvaTestProgress.upsert({
      where: { userId: user.id },
      update: { completedStepsJson: JSON.stringify(j), committeeCode },
      create: {
        userId: user.id,
        committeeCode,
        userRole: user.role,
        completedStepsJson: JSON.stringify(j)
      }
    });
    return j;
  };

  if (action === "SYNC_JOURNEY_STATE" && body.journey && typeof body.journey === "object") {
    const incoming = body.journey;
    const journey = await saveJourney((j) => {
      j.currentPhase = Math.max(1, Math.min(9, Number(incoming.currentPhase) || 1));
      j.phaseStatuses = incoming.phaseStatuses || {};
      j.checkedTasks = incoming.checkedTasks || {};
      j.failedTasks = incoming.failedTasks || {};
    });
    return NextResponse.json({ journey });
  }

  if (action === "TOGGLE_PHASE_TASK") {
    const phaseId = String(body.phaseId || "");
    const taskIndex = Number(body.taskIndex);
    const result = String(body.result || "PASS").toUpperCase(); // "PASS" | "FAIL" | "CLEAR"
    const journey = await saveJourney((j) => {
      const passed = new Set(j.checkedTasks[phaseId] || []);
      const failed = new Set(j.failedTasks[phaseId] || []);
      if (result === "PASS") {
        passed.add(taskIndex);
        failed.delete(taskIndex);
      } else if (result === "FAIL") {
        failed.add(taskIndex);
        passed.delete(taskIndex);
        j.phaseStatuses[phaseId] = "FAILED";
      } else {
        passed.delete(taskIndex);
        failed.delete(taskIndex);
      }
      j.checkedTasks[phaseId] = Array.from(passed);
      j.failedTasks[phaseId] = Array.from(failed);
      if (j.phaseStatuses[phaseId] !== "PASSED" && j.phaseStatuses[phaseId] !== "FAILED") {
        j.phaseStatuses[phaseId] = "IN_PROGRESS";
      }
      // If a task was marked failed, phase cannot remain PASSED
      if (failed.size > 0 && j.phaseStatuses[phaseId] === "PASSED") {
        j.phaseStatuses[phaseId] = "FAILED";
      }
    });
    return NextResponse.json({ journey });
  }

  if (action === "SET_CURRENT_PHASE") {
    const phaseNumber = Math.max(1, Math.min(9, Number(body.phaseNumber) || 1));
    const journey = await saveJourney((j) => {
      j.currentPhase = phaseNumber;
    });
    return NextResponse.json({ journey });
  }

  if (action === "MARK_PHASE_PASSED") {
    const phaseId = String(body.phaseId || "");
    const phaseDef = TESTING_PHASES.find((p) => p.id === phaseId);
    if (!phaseDef) return NextResponse.json({ error: "Invalid phase." }, { status: 400 });

    const existing = await prisma.tatvaTestProgress.findUnique({ where: { userId: user.id } });
    const j = parseJourneyState(existing?.completedStepsJson);
    const failedCount = (j.failedTasks[phaseId] || []).length;
    if (failedCount > 0) {
      return NextResponse.json(
        { error: "Cannot mark a phase as passed while one or more checks are marked failed." },
        { status: 400 }
      );
    }

    const issues = await getJsonConfig<any[]>(ISSUES_CONFIG_KEY, []);
    const hasCriticalOpen = issues.some(
      (i) =>
        i.phaseId === phaseId &&
        i.committeeCode === committeeCode &&
        i.severity === "CRITICAL" &&
        !["VERIFIED", "CLOSED"].includes(i.status)
    );
    if (hasCriticalOpen) {
      return NextResponse.json(
        { error: "A phase with unresolved CRITICAL issues cannot be marked as passed." },
        { status: 400 }
      );
    }

    const advance = Boolean(body.advance);
    const journey = await saveJourney((state) => {
      state.phaseStatuses[phaseId] = "PASSED";
      if (advance) {
        state.currentPhase = Math.min(9, phaseDef.number + 1);
      }
    });

    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        committeeCode,
        action: "PHASE_PASSED",
        details: `${phaseDef.code}: ${phaseDef.title}`
      }
    });

    return NextResponse.json({ journey });
  }

  if (action === "CREATE_TEST_FLOOR") {
    const name = String(body.name || "").trim();
    const description = String(body.description || "Simulated test Chit Floor").trim();
    if (!name) return NextResponse.json({ error: "Test floor name required." }, { status: 400 });
    const floor = await prisma.tatvaTestFloor.create({
      data: {
        committeeCode,
        name: `[TEST] ${name}`,
        description,
        instructions: body.instructions ? String(body.instructions) : null,
        status: ["OPEN", "CLOSED", "PAUSED"].includes(body.status) ? body.status : "OPEN",
        createdByUserId: user.id
      }
    });
    return NextResponse.json({ floor }, { status: 201 });
  }

  if (action === "UPDATE_TEST_FLOOR_STATUS") {
    const floorId = String(body.floorId || "");
    const status = ["OPEN", "CLOSED", "PAUSED"].includes(body.status) ? body.status : "OPEN";
    await prisma.tatvaTestFloor.updateMany({
      where: { id: floorId, ...(user.role === "EB" ? { committeeCode } : {}) },
      data: { status }
    });
    return NextResponse.json({ success: true });
  }

  if (action === "CREATE_TEST_CHIT") {
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();
    const floorName = String(body.floorName || "Point of Information").trim();
    if (!subject || !message) {
      return NextResponse.json({ error: "Subject and message are required." }, { status: 400 });
    }
    const count = await prisma.tatvaTestChit.count();
    const chitCode = `TEST-${committeeCode}-${String(count + 1).padStart(6, "0")}`;
    const chit = await prisma.tatvaTestChit.create({
      data: {
        chitCode,
        committeeCode,
        actorUserId: user.id,
        actorName: user.fullName,
        floorName,
        subject,
        message,
        status: "SUBMITTED"
      }
    });
    return NextResponse.json({ chit }, { status: 201 });
  }

  if (action === "ACT_ON_TEST_CHIT") {
    const chitId = String(body.chitId || "");
    const subAction = String(body.subAction || "").toUpperCase();
    const existing = await prisma.tatvaTestChit.findUnique({ where: { id: chitId } });
    if (!existing) return NextResponse.json({ error: "Test chit not found." }, { status: 404 });
    if (user.role === "EB" && existing.committeeCode !== committeeCode) {
      return NextResponse.json({ error: "Forbidden across committees." }, { status: 403 });
    }

    const updateData: any = {};
    if (subAction === "REPLY") {
      updateData.replyMessage = String(body.replyMessage || "Simulated EB/SEC reply");
      updateData.status = "REPLIED";
    } else if (subAction === "FORWARD_TO_SEC") {
      updateData.forwardedToSec = true;
      updateData.status = "FORWARDED_TO_SEC";
    } else if (subAction === "RESOLVE") {
      updateData.status = "RESOLVED";
    } else if (subAction === "ADD_NOTE") {
      updateData.internalNote = String(body.internalNote || "Simulated private EB internal note");
    }

    const updated = await prisma.tatvaTestChit.update({ where: { id: chitId }, data: updateData });
    return NextResponse.json({ chit: updated });
  }

  if (action === "CREATE_TEST_DIRECT_CHIT") {
    const recipientLabel = String(body.recipientLabel || "Simulated Delegate B").trim();
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();
    if (!subject || !message) {
      return NextResponse.json({ error: "Subject and message are required." }, { status: 400 });
    }
    const count = await prisma.tatvaTestDirectChit.count();
    const directChitCode = `TEST-DC-${committeeCode}-${String(count + 1).padStart(6, "0")}`;
    const dc = await prisma.tatvaTestDirectChit.create({
      data: {
        directChitCode,
        committeeCode,
        senderUserId: user.id,
        senderName: user.fullName,
        recipientLabel,
        subject,
        message
      }
    });
    return NextResponse.json({ directChit: dc }, { status: 201 });
  }

  if (action === "REPORT_TEST_ISSUE") {
    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const phaseId = String(body.phaseId || "phase_01").trim();
    const severity = ["CRITICAL", "HIGH", "MEDIUM", "LOW"].includes(body.severity)
      ? body.severity
      : "MEDIUM";
    if (!title || !description) {
      return NextResponse.json({ error: "Issue title and description are required." }, { status: 400 });
    }
    const issues = await getJsonConfig<any[]>(ISSUES_CONFIG_KEY, []);
    const newIssue = {
      id: `TEST-ISS-${String(issues.length + 1).padStart(4, "0")}`,
      title,
      committeeCode,
      phaseId,
      description,
      stepsToReproduce: String(body.stepsToReproduce || "").trim(),
      expectedResult: String(body.expectedResult || "").trim(),
      actualResult: String(body.actualResult || "").trim(),
      severity,
      status: "REPORTED",
      reportedBy: `${user.fullName} (${user.role})`,
      createdAt: new Date().toISOString()
    };
    issues.unshift(newIssue);
    await setJsonConfig(ISSUES_CONFIG_KEY, issues);

    await saveJourney((j) => {
      if (severity === "CRITICAL" || j.phaseStatuses[phaseId] === "PASSED") {
        j.phaseStatuses[phaseId] = "FAILED";
      }
    });

    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        committeeCode,
        action: "REPORT_TEST_ISSUE",
        details: `${newIssue.id} [${severity}] ${title}`
      }
    });
    return NextResponse.json({ issue: newIssue }, { status: 201 });
  }

  if (action === "SUBMIT_FINAL_TEST_REPORT") {
    const finalStatus = [
      "TESTING_COMPLETED",
      "COMPLETED_WITH_ISSUES",
      "TESTING_INCOMPLETE"
    ].includes(body.finalStatus)
      ? body.finalStatus
      : "TESTING_COMPLETED";
    const remarks = String(body.remarks || "").trim();
    const reports = await getJsonConfig<any[]>(FINAL_REPORTS_CONFIG_KEY, []);
    const entry = {
      id: `REP-${committeeCode}-${Date.now()}`,
      committeeCode,
      submittedBy: `${user.fullName} (${user.role})`,
      finalStatus,
      remarks,
      submittedAt: new Date().toISOString()
    };
    reports.unshift(entry);
    await setJsonConfig(FINAL_REPORTS_CONFIG_KEY, reports);
    return NextResponse.json({ report: entry }, { status: 201 });
  }

  return NextResponse.json({ error: "Unsupported test portal action." }, { status: 400 });
}
