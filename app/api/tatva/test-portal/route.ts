import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getTestingPortalStatus, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export type TestModuleStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "ISSUE_REPORTED"
  | "NEEDS_RETEST";

export interface TestModuleDefinition {
  id: string;
  code: string;
  label: string;
  purpose: string;
  scenarios: string[];
  expectedResult: string;
}

const TEST_MODULES: TestModuleDefinition[] = [
  {
    id: "mod_01_login",
    code: "MODULE 01",
    label: "Email Verification Login",
    purpose: "Verify passwordless email OTP login, expiry, cooldowns, and role-based redirection.",
    scenarios: [
      "Email format validation & unregistered account rejection",
      "6-digit OTP verification, incorrect code & 5-attempt lockout",
      "45s resend cooldown & 5-minute expiry",
      "Role-based redirection (SEC / EB / DEL)"
    ],
    expectedResult: "Only authorised test accounts enter the testing dashboard after verification."
  },
  {
    id: "mod_02_navigation",
    code: "MODULE 02",
    label: "Dashboard Navigation",
    purpose: "Verify role-specific sidebars, overview metrics, responsiveness, and session logout.",
    scenarios: [
      "SEC, UNCSW EB, and AIPPM EB navigation & access boundaries",
      "Overview metrics & mobile drawer layout",
      "Auto-logout on tab switch, tab close, or /tatva return"
    ],
    expectedResult: "Users only see features permitted by their assigned role."
  },
  {
    id: "mod_03_floors",
    code: "MODULE 03",
    label: "Chit Floor Manager",
    purpose: "Verify Chit Floor creation, editing, status controls (OPEN/CLOSED/PAUSED/ARCHIVED), and visibility.",
    scenarios: [
      "Create custom floor as Chairperson / Deputy Chairperson",
      "Open, close, pause, and archive test floors",
      "Verify CLOSED label visibility to delegates"
    ],
    expectedResult: "Only authorised users perform permitted floor actions and records stay preserved."
  },
  {
    id: "mod_04_submission",
    code: "MODULE 04",
    label: "Chit Submission",
    purpose: "Verify delegate-to-EB submission workflow, TEST- ID generation, and closed floor blocking.",
    scenarios: [
      "Select open floor, read instructions, and submit test Chit",
      "Verify unique TEST-UNCSW / TEST-AIPPM ID generation",
      "Confirm closed floor blocks new submissions"
    ],
    expectedResult: "Valid submission creates a unique TEST- Chit in the correct committee EB inbox."
  },
  {
    id: "mod_05_direct_chits",
    code: "MODULE 05",
    label: "Direct Chits",
    purpose: "Verify private delegate-to-delegate Direct Chits are invisible to EB and auditable by SEC.",
    scenarios: [
      "Send & receive simulated Direct Chit within same committee",
      "Verify EB cannot read Direct Chit content",
      "Verify cross-committee Direct Chits are blocked and SEC retains oversight"
    ],
    expectedResult: "Same-committee delegates communicate privately; EB has zero access; SEC has audited oversight."
  },
  {
    id: "mod_06_internal_notes",
    code: "MODULE 06",
    label: "Internal EB Notes",
    purpose: "Verify configurable internal EB note visibility (Entire EB vs Assigned) and SEC access.",
    scenarios: [
      "Add private internal note on a test Chit",
      "Toggle Entire EB vs Assigned EB visibility and SEC access",
      "Confirm delegates never see internal notes"
    ],
    expectedResult: "System enforces selected visibility configuration and keeps notes private from delegates."
  },
  {
    id: "mod_07_limits",
    code: "MODULE 07",
    label: "Delegate Submission Limits",
    purpose: "Verify configurable per-delegate submission limits and reset windows.",
    scenarios: [
      "Enable/disable submission limits & set max Chits",
      "Configure overall vs per-floor limits",
      "Verify submission blocks once limit is reached"
    ],
    expectedResult: "Active EB-configured submission limits are enforced server-side."
  },
  {
    id: "mod_08_replies_forwarding",
    code: "MODULE 08",
    label: "Chit Replies and Forwarding",
    purpose: "Verify EB and SEC lifecycle transitions (Replied, Forwarded to SEC, Resolved, Declined, Reopened).",
    scenarios: [
      "Reply to simulated Chit & request clarification",
      "Forward Chit to SEC & review escalation as SEC",
      "Resolve, decline with explanation, and verify status history"
    ],
    expectedResult: "Every action updates status and preserves chronological history."
  },
  {
    id: "mod_09_notifications",
    code: "MODULE 09",
    label: "Notifications",
    purpose: "Verify in-app notifications reach only intended test users and never real delegates.",
    scenarios: [
      "Trigger new Chit, reply, escalation, and floor status notifications",
      "Verify unread badge & mark-all-read behaviour",
      "Confirm zero notifications reach live conference delegates"
    ],
    expectedResult: "Notifications are isolated to intended simulated recipients."
  },
  {
    id: "mod_10_isolation",
    code: "MODULE 10",
    label: "Committee Isolation",
    purpose: "Verify strict server-side isolation between UNCSW and AIPPM.",
    scenarios: [
      "Verify UNCSW EB cannot view AIPPM Chits, floors, or delegates",
      "Verify AIPPM EB cannot view UNCSW records",
      "Verify only SEC can view both committees"
    ],
    expectedResult: "Cross-committee access is denied server-side."
  },
  {
    id: "mod_11_announcements",
    code: "MODULE 11",
    label: "Announcements",
    purpose: "Verify conference-wide, committee-specific, and role-specific announcements & pinning.",
    scenarios: [
      "Publish & pin committee announcement",
      "Target specific role or committee",
      "Verify visibility to intended audience"
    ],
    expectedResult: "Announcements appear only to the targeted audience."
  },
  {
    id: "mod_12_search",
    code: "MODULE 12",
    label: "Search and Filters",
    purpose: "Verify Chit ID, delegate name, floor, and status filtering respects role permissions.",
    scenarios: [
      "Search by TEST- Chit ID, delegate, and subject",
      "Filter by floor, status, and committee",
      "Confirm EB search never returns Direct Chits"
    ],
    expectedResult: "Search results strictly respect the logged-in user's role and committee."
  },
  {
    id: "mod_13_security",
    code: "MODULE 13",
    label: "Security and Permissions",
    purpose: "Verify access boundaries, audit logs, session revocation, and test/production separation.",
    scenarios: [
      "Verify suspended account & delegate access to /tatva/test are blocked",
      "Verify test resets do not affect production records",
      "Verify audit logs record administrative actions"
    ],
    expectedResult: "No user can exceed authorised permissions or alter production data."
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

function parseProgressRecord(rawJson?: string | null): Record<string, TestModuleStatus> {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      const map: Record<string, TestModuleStatus> = {};
      for (const id of parsed) map[String(id)] = "COMPLETED";
      return map;
    }
    if (parsed && typeof parsed === "object" && parsed.moduleStatuses) {
      return parsed.moduleStatuses;
    }
    if (parsed && typeof parsed === "object") {
      return parsed;
    }
  } catch {
    // ignore malformed json
  }
  return {};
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

  const moduleStatuses = parseProgressRecord(myProgress?.completedStepsJson);
  const completedSteps = Object.entries(moduleStatuses)
    .filter(([, s]) => s === "COMPLETED")
    .map(([k]) => k);

  const visibleIssues =
    user.role === "SEC"
      ? issues
      : issues.filter((i) => i.committeeCode === (user.committee?.code || "UNCSW"));

  return NextResponse.json({
    testingStatus: status,
    checklistSteps: TEST_MODULES.map((m) => ({ id: m.id, label: `${m.code}: ${m.label}` })),
    modules: TEST_MODULES,
    simulatedAccounts: SIMULATED_TEST_ACCOUNTS,
    moduleStatuses,
    completedSteps,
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
      const statuses = parseProgressRecord(p.completedStepsJson);
      const doneCount = Object.values(statuses).filter((s) => s === "COMPLETED").length;
      return { ...p, moduleStatuses: statuses, completedCount: doneCount };
    }),
    testAuditLogs
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase();

  // SEC administrative testing controls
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
        details: `Testing portal set to ${enable ? "ENABLED" : "DISABLED"}`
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
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      action: "EXTEND_TEST_PORTAL_DEADLINE",
      targetType: "TatvaSystemConfig",
      newValue: newDeadlineIso,
      reason: String(body.reason || "Authorised pre-deadline extension")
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
        details: "Cleared simulated test chits, floors, direct chits, issues, reports, and progress. Production unaffected."
      }
    });
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      action: "RESET_TEST_ENVIRONMENT",
      targetType: "TatvaTestEnvironment"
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
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      action: "SET_SYSTEM_READINESS",
      targetType: "TatvaTestEnvironment",
      newValue: readinessStatus
    });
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
    if (idx < 0) {
      return NextResponse.json({ error: "Test issue not found." }, { status: 404 });
    }
    issues[idx] = {
      ...issues[idx],
      status: nextStatus,
      secRemarks: body.secRemarks !== undefined ? String(body.secRemarks) : issues[idx].secRemarks,
      updatedAt: new Date().toISOString()
    };
    await setJsonConfig(ISSUES_CONFIG_KEY, issues);
    return NextResponse.json({ issue: issues[idx] });
  }

  // Enforce automatic deadline closure for all interactive test actions
  const testingStatus = await getTestingPortalStatus();
  if (!testingStatus.isOpen) {
    return NextResponse.json(
      {
        error: `${testingStatus.closureTitle}: ${testingStatus.closureMessage}`
      },
      { status: 403 }
    );
  }

  const committeeCode =
    user.role === "SEC" && ["UNCSW", "AIPPM"].includes(body.committeeCode)
      ? body.committeeCode
      : user.committee?.code || "UNCSW";

  const setModuleStatus = async (moduleId: string, nextStatus: TestModuleStatus) => {
    const existing = await prisma.tatvaTestProgress.findUnique({ where: { userId: user.id } });
    const statuses = parseProgressRecord(existing?.completedStepsJson);
    statuses[moduleId] = nextStatus;
    await prisma.tatvaTestProgress.upsert({
      where: { userId: user.id },
      update: { completedStepsJson: JSON.stringify({ moduleStatuses: statuses }), committeeCode },
      create: {
        userId: user.id,
        committeeCode,
        userRole: user.role,
        completedStepsJson: JSON.stringify({ moduleStatuses: statuses })
      }
    });
    return statuses;
  };

  if (action === "SET_MODULE_STATUS" || action === "TOGGLE_CHECKLIST_STEP") {
    const moduleId = String(body.moduleId || body.stepId || "");
    const allowed: TestModuleStatus[] = [
      "NOT_STARTED",
      "IN_PROGRESS",
      "COMPLETED",
      "ISSUE_REPORTED",
      "NEEDS_RETEST"
    ];
    let targetStatus: TestModuleStatus = allowed.includes(body.status) ? body.status : "COMPLETED";
    if (action === "TOGGLE_CHECKLIST_STEP") {
      const existing = await prisma.tatvaTestProgress.findUnique({ where: { userId: user.id } });
      const current = parseProgressRecord(existing?.completedStepsJson)[moduleId];
      targetStatus = current === "COMPLETED" ? "NOT_STARTED" : "COMPLETED";
    }
    const statuses = await setModuleStatus(moduleId, targetStatus);
    return NextResponse.json({ moduleStatuses: statuses });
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
    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        committeeCode,
        action: "CREATE_TEST_FLOOR",
        details: floor.name
      }
    });
    await setModuleStatus("mod_03_floors", "IN_PROGRESS");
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
    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        committeeCode,
        action: "SIMULATE_TEST_CHIT",
        details: `${chit.chitCode}: ${subject}`
      }
    });
    await setModuleStatus("mod_04_submission", "IN_PROGRESS");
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
      await setModuleStatus("mod_08_replies_forwarding", "IN_PROGRESS");
    } else if (subAction === "FORWARD_TO_SEC") {
      updateData.forwardedToSec = true;
      updateData.status = "FORWARDED_TO_SEC";
      await setModuleStatus("mod_08_replies_forwarding", "IN_PROGRESS");
    } else if (subAction === "RESOLVE") {
      updateData.status = "RESOLVED";
    } else if (subAction === "ADD_NOTE") {
      updateData.internalNote = String(body.internalNote || "Simulated private EB internal note");
      await setModuleStatus("mod_06_internal_notes", "IN_PROGRESS");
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
    await setModuleStatus("mod_05_direct_chits", "IN_PROGRESS");
    return NextResponse.json({ directChit: dc }, { status: 201 });
  }

  if (action === "REPORT_TEST_ISSUE") {
    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const moduleId = String(body.moduleId || "mod_01_login").trim();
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
      moduleId,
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
    await setModuleStatus(moduleId, "ISSUE_REPORTED");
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
      "TESTING_COMPLETED_WITH_ISSUES",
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
    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        committeeCode,
        action: "SUBMIT_FINAL_TEST_REPORT",
        details: `${finalStatus}: ${remarks || "No remarks"}`
      }
    });
    return NextResponse.json({ report: entry }, { status: 201 });
  }

  if (action === "SUBMIT_TEST_FEEDBACK") {
    const category = String(body.category || "General").trim();
    const rating = Math.max(1, Math.min(5, Number(body.rating) || 5));
    const feedbackText = String(body.feedback || "").trim();
    if (!feedbackText) {
      return NextResponse.json({ error: "Feedback text is required." }, { status: 400 });
    }
    const fb = await prisma.tatvaTestFeedback.create({
      data: {
        userId: user.id,
        userName: user.fullName,
        userRole: user.role,
        committeeCode,
        category,
        rating,
        feedback: feedbackText
      }
    });
    const secUsers = await prisma.tatvaUser.findMany({
      where: { role: "SEC", status: "ACTIVE" },
      select: { id: true }
    });
    if (secUsers.length > 0) {
      await prisma.tatvaNotification.createMany({
        data: secUsers.map((s) => ({
          userId: s.id,
          title: `Portal Test Feedback (${user.role} · ${committeeCode})`,
          message: `${user.fullName} submitted ${rating}/5 feedback on ${category}.`,
          type: "TEST_FEEDBACK"
        }))
      });
    }
    return NextResponse.json({ feedback: fb }, { status: 201 });
  }

  return NextResponse.json({ error: "Unsupported test portal action." }, { status: 400 });
}
