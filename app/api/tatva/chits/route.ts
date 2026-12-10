import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { isEmergencyLockdownActive, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";
import { evaluateScheduledFloors } from "@/lib/tatva-seed";

export async function GET(req: NextRequest) {
  const { user, error } = await requireTatvaUser();
  if (error || !user) return error;

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status");
  const floorIdFilter = searchParams.get("floorId");
  const chitTypeFilter = searchParams.get("chitType");
  const committeeCodeFilter = searchParams.get("committeeCode");
  const assignedToFilter = searchParams.get("assignedToId");
  const search = (searchParams.get("search") || "").trim().toLowerCase();

  const whereClause: any = {};

  if (user.role === "DEL") {
    // Delegates can only see their own chits
    whereClause.senderId = user.id;
  } else if (user.role === "EB") {
    if (!user.committeeId) {
      return NextResponse.json({ error: "No committee assigned." }, { status: 403 });
    }
    // Strict committee isolation
    whereClause.committeeId = user.committeeId;
  } else if (user.role === "SEC") {
    if (committeeCodeFilter && committeeCodeFilter !== "ALL") {
      const comm = await prisma.tatvaCommittee.findUnique({ where: { code: committeeCodeFilter } });
      if (comm) whereClause.committeeId = comm.id;
    }
  }

  if (statusFilter && statusFilter !== "ALL") {
    if (statusFilter === "PENDING_GROUP") {
      whereClause.status = { in: ["SUBMITTED", "RECEIVED", "UNDER_REVIEW", "REOPENED"] };
    } else if (statusFilter === "ESCALATED_GROUP") {
      whereClause.status = { in: ["FORWARDED_TO_SEC", "UNDER_SEC_REVIEW"] };
    } else {
      whereClause.status = statusFilter;
    }
  }

  if (floorIdFilter && floorIdFilter !== "ALL") whereClause.floorId = floorIdFilter;
  if (chitTypeFilter && chitTypeFilter !== "ALL") whereClause.chitType = chitTypeFilter;
  if (assignedToFilter && assignedToFilter !== "ALL") whereClause.assignedToId = assignedToFilter;

  const includeInternalNotes = user.role === "EB" || user.role === "SEC";

  const chits = await prisma.tatvaChit.findMany({
    where: whereClause,
    include: {
      committee: {
        select: {
          id: true,
          code: true,
          name: true,
          internalNotesEbVisibility: true,
          internalNotesSecAccess: true
        }
      },
      floor: { select: { id: true, name: true, status: true } },
      assignedTo: { select: { id: true, fullName: true, ebTitle: true, role: true } },
      responses: { orderBy: { createdAt: "asc" } },
      events: { orderBy: { createdAt: "asc" } },
      ...(includeInternalNotes ? { internalNotes: { orderBy: { createdAt: "asc" } } } : {})
    },
    orderBy: { createdAt: "desc" }
  });

  // Enforce Configurable Internal EB Note Visibility (Section 8)
  const sanitized = chits.map((c: any) => {
    if (user.role === "DEL") {
      const { internalNotes, ...rest } = c;
      return rest;
    }
    if (user.role === "EB") {
      if (
        c.committee?.internalNotesEbVisibility === "ASSIGNED_ONLY" &&
        c.assignedToId &&
        c.assignedToId !== user.id
      ) {
        return { ...c, internalNotes: [], internalNotesRestricted: true };
      }
      if (
        c.committee?.internalNotesEbVisibility === "ASSIGNED_ONLY" &&
        !c.assignedToId
      ) {
        return {
          ...c,
          internalNotes: (c.internalNotes || []).filter((n: any) => n.authorId === user.id),
          internalNotesRestricted: true
        };
      }
    }
    if (user.role === "SEC" && c.committee?.internalNotesSecAccess === false) {
      return { ...c, internalNotes: [], internalNotesRestricted: true };
    }
    return c;
  });

  const filtered = search
    ? sanitized.filter(
        (c: any) =>
          c.chitCode.toLowerCase().includes(search) ||
          c.subject.toLowerCase().includes(search) ||
          c.senderName.toLowerCase().includes(search) ||
          c.senderCode.toLowerCase().includes(search) ||
          c.floorNameSnapshot.toLowerCase().includes(search) ||
          (c.portfolioSnapshot || "").toLowerCase().includes(search)
      )
    : sanitized;

  return NextResponse.json({ chits: filtered });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["DEL"]);
  if (error || !user) return error;

  if (!user.committeeId || !user.committee) {
    return NextResponse.json({ error: "No committee assigned to your delegate profile." }, { status: 403 });
  }

  // Check Emergency Lockdown
  const lockdown = await isEmergencyLockdownActive();
  if (lockdown.active) {
    return NextResponse.json(
      { error: `Emergency Lockdown Active: ${lockdown.reason}` },
      { status: 403 }
    );
  }

  if (user.committee.isLocked) {
    return NextResponse.json(
      { error: `Committee ${user.committee.code} is temporarily locked by the Secretariat.` },
      { status: 403 }
    );
  }

  await evaluateScheduledFloors(user.committeeId);

  const body = await req.json().catch(() => ({}));
  const chitType = body.chitType === "DIRECT" ? "DIRECT" : "FLOOR";
  const floorId = body.floorId ? String(body.floorId) : null;
  const subject = String(body.subject || "").trim();
  const message = String(body.message || "").trim();
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).trim() : null;

  if (!subject || !message) {
    return NextResponse.json({ error: "Subject and message are required." }, { status: 400 });
  }

  // Idempotency check to prevent duplicate submissions
  if (idempotencyKey) {
    const existing = await prisma.tatvaChit.findUnique({ where: { idempotencyKey } });
    if (existing) {
      return NextResponse.json({ chit: existing, deduplicated: true });
    }
  }

  let floorNameSnapshot = "Direct Chit";

  if (chitType === "FLOOR") {
    if (!floorId) {
      return NextResponse.json({ error: "Please select a Chit Floor." }, { status: 400 });
    }

    const floor = await prisma.tatvaChitFloor.findUnique({ where: { id: floorId } });
    if (!floor || floor.committeeId !== user.committeeId) {
      return NextResponse.json({ error: "Selected Chit Floor is invalid for your committee." }, { status: 400 });
    }

    if (floor.status !== "OPEN") {
      return NextResponse.json(
        { error: `Cannot submit: "${floor.name}" is currently ${floor.status}.` },
        { status: 400 }
      );
    }

    if (message.length > floor.maxLength) {
      return NextResponse.json(
        { error: `Message exceeds maximum permitted length (${floor.maxLength} characters).` },
        { status: 400 }
      );
    }

    if (floor.submissionLimit) {
      const countByUser = await prisma.tatvaChit.count({
        where: { senderId: user.id, floorId: floor.id }
      });
      if (countByUser >= floor.submissionLimit) {
        return NextResponse.json(
          { error: `Submission limit (${floor.submissionLimit}) reached for "${floor.name}".` },
          { status: 400 }
        );
      }
    }

    // Check Committee-level Delegate Submission Limits (Section 7)
    const freshCommittee = await prisma.tatvaCommittee.findUnique({ where: { id: user.committeeId } });
    if (freshCommittee?.submissionLimitEnabled && freshCommittee.submissionLimitCount > 0) {
      const now = new Date();
      let windowStart = new Date(0);
      let periodLabel = "current session";
      if (freshCommittee.submissionLimitPeriod === "HOURLY") {
        windowStart = new Date(now.getTime() - 60 * 60 * 1000);
        periodLabel = "per hour";
      } else if (freshCommittee.submissionLimitPeriod === "DAILY") {
        windowStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        periodLabel = "per day";
      } else if (freshCommittee.submissionLimitPeriod === "CUSTOM" || freshCommittee.submissionLimitPeriod === "SESSION") {
        const mins = freshCommittee.submissionLimitWindowMins || 120;
        windowStart = new Date(now.getTime() - mins * 60 * 1000);
        periodLabel = `per ${mins} minutes`;
      }

      const recentChitCount = await prisma.tatvaChit.count({
        where: {
          senderId: user.id,
          committeeId: user.committeeId,
          createdAt: { gte: windowStart },
          ...(freshCommittee.submissionLimitScope === "PER_FLOOR" ? { floorId: floor.id } : {})
        }
      });

      if (recentChitCount >= freshCommittee.submissionLimitCount) {
        return NextResponse.json(
          {
            error: `Submission limit reached (${freshCommittee.submissionLimitCount} chits ${periodLabel}${
              freshCommittee.submissionLimitScope === "PER_FLOOR" ? " on this floor" : " across committee floors"
            }). Please wait for the limit window to reset or contact the Executive Board.`
          },
          { status: 429 }
        );
      }
    }

    floorNameSnapshot = floor.name;
  } else {
    // DIRECT CHIT
    const freshCommittee = await prisma.tatvaCommittee.findUnique({ where: { id: user.committeeId } });
    if (!freshCommittee?.directChitEnabled || freshCommittee.directChitPaused) {
      return NextResponse.json(
        { error: "Direct Chits are currently unavailable for your committee." },
        { status: 400 }
      );
    }
    if (message.length > 3000) {
      return NextResponse.json(
        { error: "Direct Chit message exceeds 3000 characters." },
        { status: 400 }
      );
    }
  }

  // Generate sequential unique Chit ID: TAT-UNCSW-000001 / TAT-AIPPM-000001
  const committeeCode = user.committee.code;
  const chit = await prisma.$transaction(async (tx) => {
    const existingCount = await tx.tatvaChit.count({
      where: { committeeId: user.committeeId! }
    });
    let seq = existingCount + 1;
    let chitCode = `TAT-${committeeCode}-${String(seq).padStart(6, "0")}`;

    // Ensure uniqueness even if gaps ever occur
    while (await tx.tatvaChit.findUnique({ where: { chitCode } })) {
      seq += 1;
      chitCode = `TAT-${committeeCode}-${String(seq).padStart(6, "0")}`;
    }

    const created = await tx.tatvaChit.create({
      data: {
        chitCode,
        committeeId: user.committeeId!,
        senderId: user.id,
        senderName: user.fullName,
        senderCode: user.userCode,
        portfolioSnapshot: user.portfolio || null,
        floorId: chitType === "FLOOR" ? floorId : null,
        floorNameSnapshot,
        chitType,
        subject,
        message,
        status: "SUBMITTED",
        idempotencyKey
      },
      include: {
        committee: { select: { id: true, code: true, name: true } },
        floor: { select: { id: true, name: true, status: true } },
        responses: true,
        events: true
      }
    });

    await tx.tatvaChitEvent.create({
      data: {
        chitId: created.id,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: "DEL",
        fromStatus: null,
        toStatus: "SUBMITTED",
        note: `Submitted via ${floorNameSnapshot}`
      }
    });

    return created;
  });

  // Notify Delegate (confirmation) + Committee EB members
  const ebMembers = await prisma.tatvaUser.findMany({
    where: { committeeId: user.committeeId, role: "EB", status: "ACTIVE" },
    select: { id: true }
  });

  await prisma.tatvaNotification.create({
    data: {
      userId: user.id,
      title: `Chit Submitted (${chit.chitCode})`,
      message: `Your chit "${subject}" was submitted to ${floorNameSnapshot}.`,
      type: "CHIT_SUBMITTED",
      chitId: chit.id
    }
  });

  if (ebMembers.length > 0) {
    await prisma.tatvaNotification.createMany({
      data: ebMembers.map((eb) => ({
        userId: eb.id,
        title: chitType === "DIRECT" ? `New Direct Chit (${chit.chitCode})` : `New Chit (${chit.chitCode})`,
        message: `${user.portfolio || user.fullName} submitted "${subject}" (${floorNameSnapshot}).`,
        type: "CHIT_RECEIVED",
        chitId: chit.id
      }))
    });
  }

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: "DEL",
    committeeCode,
    action: "SUBMIT_CHIT",
    targetType: "TatvaChit",
    targetId: chit.chitCode,
    newValue: `${floorNameSnapshot}: ${subject}`
  });

  return NextResponse.json({ chit }, { status: 201 });
}
