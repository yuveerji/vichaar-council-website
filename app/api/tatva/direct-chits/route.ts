import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { isEmergencyLockdownActive, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

/**
 * DIRECT CHITS — DELEGATE-TO-DELEGATE COMMUNICATION (Section 6)
 * - Delegates: Send & receive within SAME committee only.
 * - EB: STRICTLY FORBIDDEN (403) — EB cannot view, search, reply, or manage Direct Chits.
 * - SEC: Oversight access across UNCSW & AIPPM, every access is logged in TatvaAuditLog.
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["DEL", "SEC"]);
  if (error || !user) return error;

  const { searchParams } = new URL(req.url);
  const committeeCode = searchParams.get("committeeCode");
  const flaggedOnly = searchParams.get("flaggedOnly") === "true";
  const search = (searchParams.get("search") || "").trim().toLowerCase();

  if (user.role === "DEL") {
    if (!user.committeeId) {
      return NextResponse.json({ error: "No committee assigned." }, { status: 403 });
    }

    const [directChits, eligibleRecipients] = await Promise.all([
      prisma.tatvaDirectChit.findMany({
        where: {
          committeeId: user.committeeId,
          OR: [{ senderId: user.id }, { recipientId: user.id }]
        },
        include: {
          committee: { select: { id: true, code: true, name: true } },
          replies: { orderBy: { createdAt: "asc" } }
        },
        orderBy: { updatedAt: "desc" }
      }),
      prisma.tatvaUser.findMany({
        where: {
          committeeId: user.committeeId,
          role: "DEL",
          status: "ACTIVE",
          id: { not: user.id }
        },
        select: {
          id: true,
          userCode: true,
          fullName: true,
          portfolio: true
        },
        orderBy: { portfolio: "asc" }
      })
    ]);

    return NextResponse.json({
      directChits,
      eligibleRecipients
    });
  }

  // SEC Oversight Access — must record access in TatvaAuditLog (Section 6.5 & 12.5)
  const whereClause: any = {};
  if (committeeCode && committeeCode !== "ALL") {
    const comm = await prisma.tatvaCommittee.findUnique({ where: { code: committeeCode } });
    if (comm) whereClause.committeeId = comm.id;
  }
  if (flaggedOnly) whereClause.isFlagged = true;

  const directChits = await prisma.tatvaDirectChit.findMany({
    where: whereClause,
    include: {
      committee: { select: { id: true, code: true, name: true } },
      replies: { orderBy: { createdAt: "asc" } }
    },
    orderBy: { updatedAt: "desc" }
  });

  const filtered = search
    ? directChits.filter(
        (dc) =>
          dc.directChitCode.toLowerCase().includes(search) ||
          dc.subject.toLowerCase().includes(search) ||
          dc.senderName.toLowerCase().includes(search) ||
          dc.recipientName.toLowerCase().includes(search) ||
          (dc.senderPortfolio || "").toLowerCase().includes(search) ||
          (dc.recipientPortfolio || "").toLowerCase().includes(search)
      )
    : directChits;

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: "SEC",
    committeeCode: committeeCode || "ALL",
    action: "SEC_DIRECT_CHIT_OVERSIGHT_VIEW",
    targetType: "TatvaDirectChit",
    newValue: `Viewed ${filtered.length} Direct Chit records${flaggedOnly ? " (flagged filter)" : ""}`
  });

  return NextResponse.json({ directChits: filtered });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["DEL"]);
  if (error || !user) return error;

  if (!user.committeeId || !user.committee) {
    return NextResponse.json({ error: "No committee assigned." }, { status: 403 });
  }

  const lockdown = await isEmergencyLockdownActive();
  if (lockdown.active) {
    return NextResponse.json({ error: `Emergency Lockdown Active: ${lockdown.reason}` }, { status: 403 });
  }

  const freshCommittee = await prisma.tatvaCommittee.findUnique({ where: { id: user.committeeId } });
  if (!freshCommittee?.directChitEnabled || freshCommittee.directChitPaused || freshCommittee.isLocked) {
    return NextResponse.json(
      { error: "Direct Chits are currently disabled or paused for your committee." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const recipientId = String(body.recipientId || "").trim();
  const subject = String(body.subject || "").trim();
  const message = String(body.message || "").trim();

  if (!recipientId || !subject || !message) {
    return NextResponse.json({ error: "Recipient, subject, and message are required." }, { status: 400 });
  }

  if (recipientId === user.id) {
    return NextResponse.json({ error: "You cannot send a Direct Chit to yourself." }, { status: 400 });
  }

  const recipient = await prisma.tatvaUser.findUnique({ where: { id: recipientId } });
  if (!recipient || recipient.role !== "DEL" || recipient.status !== "ACTIVE") {
    return NextResponse.json({ error: "Recipient delegate account is unavailable." }, { status: 400 });
  }

  // Strict server-side committee boundary enforcement
  if (recipient.committeeId !== user.committeeId) {
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "DEL",
      committeeCode: user.committee.code,
      action: "BLOCKED_CROSS_COMMITTEE_DIRECT_CHIT",
      targetType: "TatvaDirectChit",
      targetId: recipient.userCode,
      reason: "Attempted Direct Chit across committee boundaries"
    });
    return NextResponse.json(
      { error: "Committee boundary violation: Direct Chits are restricted to delegates within your own committee." },
      { status: 403 }
    );
  }

  const committeeCode = user.committee.code;
  const created = await prisma.$transaction(async (tx) => {
    const count = await tx.tatvaDirectChit.count({ where: { committeeId: user.committeeId! } });
    let seq = count + 1;
    let directChitCode = `TAT-DC-${committeeCode}-${String(seq).padStart(6, "0")}`;
    while (await tx.tatvaDirectChit.findUnique({ where: { directChitCode } })) {
      seq += 1;
      directChitCode = `TAT-DC-${committeeCode}-${String(seq).padStart(6, "0")}`;
    }

    return tx.tatvaDirectChit.create({
      data: {
        directChitCode,
        committeeId: user.committeeId!,
        senderId: user.id,
        senderName: user.fullName,
        senderPortfolio: user.portfolio || null,
        recipientId: recipient.id,
        recipientName: recipient.fullName,
        recipientPortfolio: recipient.portfolio || null,
        subject,
        message
      },
      include: {
        committee: { select: { id: true, code: true, name: true } },
        replies: true
      }
    });
  });

  // Notify recipient delegate ONLY (NEVER EB!)
  await prisma.tatvaNotification.create({
    data: {
      userId: recipient.id,
      title: `New Direct Chit (${created.directChitCode})`,
      message: `From ${user.portfolio || user.fullName}: "${subject}"`,
      type: "DIRECT_CHIT",
      chitId: created.id
    }
  });

  return NextResponse.json({ directChit: created }, { status: 201 });
}
