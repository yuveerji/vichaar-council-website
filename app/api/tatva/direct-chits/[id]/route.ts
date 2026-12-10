import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireTatvaUser(["DEL", "SEC"]);
  if (error || !user) return error;

  const { id } = await context.params;
  const dc = await prisma.tatvaDirectChit.findUnique({
    where: { id },
    include: { committee: true }
  });

  if (!dc) {
    return NextResponse.json({ error: "Direct Chit not found." }, { status: 404 });
  }

  if (user.role === "DEL" && dc.senderId !== user.id && dc.recipientId !== user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase();

  if (action === "MARK_READ" && user.role === "DEL" && dc.recipientId === user.id) {
    if (!dc.isRead) {
      await prisma.tatvaDirectChit.update({
        where: { id },
        data: { isRead: true, readAt: new Date() }
      });
      await prisma.tatvaNotification.create({
        data: {
          userId: dc.senderId,
          title: `Direct Chit Read (${dc.directChitCode})`,
          message: `${dc.recipientPortfolio || dc.recipientName} read your Direct Chit "${dc.subject}".`,
          type: "DIRECT_CHIT_READ",
          chitId: dc.id
        }
      });
    }
    return NextResponse.json({ success: true });
  }

  if (action === "REPLY" && user.role === "DEL") {
    const message = String(body.message || "").trim();
    if (!message) {
      return NextResponse.json({ error: "Reply message cannot be empty." }, { status: 400 });
    }
    if (!dc.committee.directChitEnabled || dc.committee.directChitPaused) {
      return NextResponse.json({ error: "Direct Chits are currently unavailable." }, { status: 403 });
    }
    const reply = await prisma.tatvaDirectChitReply.create({
      data: {
        directChitId: dc.id,
        senderId: user.id,
        senderName: user.fullName,
        senderPortfolio: user.portfolio || null,
        message
      }
    });
    const otherUserId = dc.senderId === user.id ? dc.recipientId : dc.senderId;
    await prisma.tatvaNotification.create({
      data: {
        userId: otherUserId,
        title: `Direct Chit Reply (${dc.directChitCode})`,
        message: `${user.portfolio || user.fullName} replied on "${dc.subject}".`,
        type: "DIRECT_CHIT",
        chitId: dc.id
      }
    });
    return NextResponse.json({ reply }, { status: 201 });
  }

  if (action === "FLAG" && user.role === "DEL") {
    const reason = String(body.reason || "").trim();
    if (!reason) {
      return NextResponse.json({ error: "Please provide a reason for flagging this Direct Chit." }, { status: 400 });
    }
    await prisma.tatvaDirectChit.update({
      where: { id },
      data: {
        isFlagged: true,
        flagReason: reason,
        flaggedAt: new Date(),
        moderationStatus: "FLAGGED"
      }
    });
    // Notify SEC ONLY (never EB)
    const secUsers = await prisma.tatvaUser.findMany({ where: { role: "SEC", status: "ACTIVE" }, select: { id: true } });
    if (secUsers.length > 0) {
      await prisma.tatvaNotification.createMany({
        data: secUsers.map((s) => ({
          userId: s.id,
          title: `Flagged Direct Chit (${dc.directChitCode})`,
          message: `${user.fullName} (${dc.committee.code}) flagged a Direct Chit: ${reason}`,
          type: "ESCALATION",
          chitId: dc.id
        }))
      });
    }
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "DEL",
      committeeCode: dc.committee.code,
      action: "FLAG_DIRECT_CHIT",
      targetType: "TatvaDirectChit",
      targetId: dc.directChitCode,
      reason
    });
    return NextResponse.json({ success: true });
  }

  if (action === "MODERATE" && user.role === "SEC") {
    const moderationStatus = ["REVIEWED", "RESOLVED", "FLAGGED"].includes(body.moderationStatus)
      ? body.moderationStatus
      : "REVIEWED";
    const secModerationNote = String(body.note || "").trim();
    await prisma.tatvaDirectChit.update({
      where: { id },
      data: { moderationStatus, secModerationNote }
    });
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      committeeCode: dc.committee.code,
      action: "SEC_MODERATE_DIRECT_CHIT",
      targetType: "TatvaDirectChit",
      targetId: dc.directChitCode,
      newValue: moderationStatus,
      reason: secModerationNote || null
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Unsupported Direct Chit action." }, { status: 400 });
}
