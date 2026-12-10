import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getTestingPortalStatus, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

const TEST_CHECKLIST_STEPS = [
  { id: "enter_test", label: "Enter Test Environment" },
  { id: "test_otp", label: "Test Email Verification Login" },
  { id: "test_chit_submit", label: "Test Chit Submission Simulation" },
  { id: "test_direct_chit", label: "Test Direct Chit Simulation" },
  { id: "test_floor_manager", label: "Test Chit Floor Manager" },
  { id: "test_replies_forward", label: "Test Replies & Forward to SEC" },
  { id: "test_internal_notes", label: "Test Internal Notes" },
  { id: "test_limits", label: "Test Submission Limits" },
  { id: "test_notifications", label: "Test Notifications" },
  { id: "test_isolation", label: "Test Committee Isolation" },
  { id: "submit_feedback", label: "Submit Test Feedback" }
];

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

  const [testFloors, testChits, testDirectChits, testFeedback, myProgress, allProgress, testAuditLogs] =
    await Promise.all([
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
        : prisma.tatvaTestAuditLog.findMany({ where: whereComm, orderBy: { createdAt: "desc" }, take: 30 })
    ]);

  let completedSteps: string[] = [];
  try {
    completedSteps = myProgress ? JSON.parse(myProgress.completedStepsJson) : [];
  } catch {
    completedSteps = [];
  }

  return NextResponse.json({
    testingStatus: status,
    checklistSteps: TEST_CHECKLIST_STEPS,
    completedSteps,
    testFloors,
    testChits,
    testDirectChits,
    testFeedback,
    allProgress,
    testAuditLogs
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase();

  // SEC administrative testing controls work even to toggle or extend before deadline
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
    await prisma.tatvaTestAuditLog.create({
      data: {
        actorId: user.id,
        actorName: user.fullName,
        actorRole: "SEC",
        action: "SEC_RESET_TEST_DATA",
        details: "Cleared simulated test chits, floors, direct chits, and progress. Production unaffected."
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

  const markChecklistStep = async (stepId: string) => {
    const existing = await prisma.tatvaTestProgress.findUnique({ where: { userId: user.id } });
    let steps: string[] = [];
    try {
      steps = existing ? JSON.parse(existing.completedStepsJson) : [];
    } catch {
      steps = [];
    }
    if (!steps.includes(stepId)) steps.push(stepId);
    await prisma.tatvaTestProgress.upsert({
      where: { userId: user.id },
      update: { completedStepsJson: JSON.stringify(steps), committeeCode },
      create: {
        userId: user.id,
        committeeCode,
        userRole: user.role,
        completedStepsJson: JSON.stringify(steps)
      }
    });
  };

  if (action === "TOGGLE_CHECKLIST_STEP") {
    const stepId = String(body.stepId || "");
    const existing = await prisma.tatvaTestProgress.findUnique({ where: { userId: user.id } });
    let steps: string[] = [];
    try {
      steps = existing ? JSON.parse(existing.completedStepsJson) : [];
    } catch {
      steps = [];
    }
    if (steps.includes(stepId)) {
      steps = steps.filter((s) => s !== stepId);
    } else {
      steps.push(stepId);
    }
    await prisma.tatvaTestProgress.upsert({
      where: { userId: user.id },
      update: { completedStepsJson: JSON.stringify(steps), committeeCode },
      create: {
        userId: user.id,
        committeeCode,
        userRole: user.role,
        completedStepsJson: JSON.stringify(steps)
      }
    });
    return NextResponse.json({ completedSteps: steps });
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
    await markChecklistStep("test_floor_manager");
    return NextResponse.json({ floor }, { status: 201 });
  }

  if (action === "UPDATE_TEST_FLOOR_STATUS") {
    const floorId = String(body.floorId || "");
    const status = ["OPEN", "CLOSED", "PAUSED"].includes(body.status) ? body.status : "OPEN";
    await prisma.tatvaTestFloor.updateMany({
      where: { id: floorId, ...(user.role === "EB" ? { committeeCode } : {}) },
      data: { status }
    });
    await markChecklistStep("test_floor_manager");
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
    await markChecklistStep("test_chit_submit");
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
      await markChecklistStep("test_replies_forward");
    } else if (subAction === "FORWARD_TO_SEC") {
      updateData.forwardedToSec = true;
      updateData.status = "FORWARDED_TO_SEC";
      await markChecklistStep("test_replies_forward");
    } else if (subAction === "RESOLVE") {
      updateData.status = "RESOLVED";
      await markChecklistStep("test_replies_forward");
    } else if (subAction === "ADD_NOTE") {
      updateData.internalNote = String(body.internalNote || "Simulated private EB internal note");
      await markChecklistStep("test_internal_notes");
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
    await markChecklistStep("test_direct_chit");
    return NextResponse.json({ directChit: dc }, { status: 201 });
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
    // Notify SEC
    const secUsers = await prisma.tatvaUser.findMany({ where: { role: "SEC", status: "ACTIVE" }, select: { id: true } });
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
    await markChecklistStep("submit_feedback");
    return NextResponse.json({ feedback: fb }, { status: 201 });
  }

  return NextResponse.json({ error: "Unsupported test portal action." }, { status: 400 });
}
