import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireTatvaUser();
  if (error || !user) return error;

  const { id } = await context.params;
  const chit = await prisma.tatvaChit.findUnique({
    where: { id },
    include: { committee: true }
  });

  if (!chit) {
    return NextResponse.json({ error: "Chit not found." }, { status: 404 });
  }

  // Enforce strict role & committee isolation
  if (user.role === "DEL" && chit.senderId !== user.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (user.role === "EB" && chit.committeeId !== user.committeeId) {
    return NextResponse.json({ error: "Forbidden: cross-committee access denied." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase();
  const message = String(body.message || "").trim();
  const reason = String(body.reason || "").trim();

  // Delegate can only submit a clarification response on their own chit
  if (user.role === "DEL") {
    if (action !== "DELEGATE_CLARIFICATION" || !message) {
      return NextResponse.json({ error: "Delegates may only submit clarification replies." }, { status: 403 });
    }

    const resp = await prisma.tatvaChitResponse.create({
      data: {
        chitId: chit.id,
        authorId: user.id,
        authorName: user.fullName,
        authorRole: "DEL",
        responseType: "DEL_CLARIFICATION",
        message
      }
    });

    await prisma.tatvaChitEvent.create({
      data: {
        chitId: chit.id,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: "DEL",
        fromStatus: chit.status,
        toStatus: chit.status,
        note: "Delegate submitted clarification"
      }
    });

    // Notify committee EB
    const ebUsers = await prisma.tatvaUser.findMany({
      where: { committeeId: chit.committeeId, role: "EB", status: "ACTIVE" },
      select: { id: true }
    });
    if (ebUsers.length > 0) {
      await prisma.tatvaNotification.createMany({
        data: ebUsers.map((eb) => ({
          userId: eb.id,
          title: `Clarification Received (${chit.chitCode})`,
          message: `${chit.senderName} replied with a clarification.`,
          type: "CHIT_REVIEW",
          chitId: chit.id
        }))
      });
    }

    return NextResponse.json({ success: true, response: resp });
  }

  // EB and SEC actions
  let newStatus: string | null = null;
  let notificationTitle = "";
  let notificationMessage = "";
  let notificationType = "CHIT_REVIEW";

  switch (action) {
    case "MARK_UNDER_REVIEW": {
      newStatus = user.role === "SEC" ? "UNDER_SEC_REVIEW" : "UNDER_REVIEW";
      notificationTitle = `Chit Under Review (${chit.chitCode})`;
      notificationMessage = `Your chit "${chit.subject}" is now being reviewed by ${user.role}.`;
      break;
    }

    case "REPLY": {
      if (!message) {
        return NextResponse.json({ error: "Reply message is required." }, { status: 400 });
      }
      await prisma.tatvaChitResponse.create({
        data: {
          chitId: chit.id,
          authorId: user.id,
          authorName: user.fullName,
          authorRole: user.role,
          responseType: user.role === "SEC" ? "SEC_REPLY" : "EB_REPLY",
          message
        }
      });
      newStatus = "REPLIED";
      notificationTitle = `${user.role} Replied (${chit.chitCode})`;
      notificationMessage = `${user.fullName} responded to "${chit.subject}".`;
      notificationType = user.role === "SEC" ? "SEC_REPLIED" : "EB_REPLIED";
      break;
    }

    case "REQUEST_CLARIFICATION": {
      if (!message) {
        return NextResponse.json({ error: "Clarification prompt is required." }, { status: 400 });
      }
      await prisma.tatvaChitResponse.create({
        data: {
          chitId: chit.id,
          authorId: user.id,
          authorName: user.fullName,
          authorRole: user.role,
          responseType: "CLARIFICATION_REQUEST",
          message
        }
      });
      newStatus = user.role === "SEC" ? "UNDER_SEC_REVIEW" : "UNDER_REVIEW";
      notificationTitle = `Clarification Requested (${chit.chitCode})`;
      notificationMessage = `${user.role} requested clarification on "${chit.subject}".`;
      break;
    }

    case "FORWARD_TO_SEC": {
      newStatus = "FORWARDED_TO_SEC";
      notificationTitle = `Chit Forwarded to Secretariat (${chit.chitCode})`;
      notificationMessage = `Your chit "${chit.subject}" has been escalated to the Secretariat.`;
      notificationType = "FORWARDED_SEC";

      const secUsers = await prisma.tatvaUser.findMany({
        where: { role: "SEC", status: "ACTIVE" },
        select: { id: true }
      });
      if (secUsers.length > 0) {
        await prisma.tatvaNotification.createMany({
          data: secUsers.map((s) => ({
            userId: s.id,
            title: `Escalated Chit (${chit.chitCode})`,
            message: `${chit.committee.code} EB escalated "${chit.subject}" to SEC.`,
            type: "ESCALATION",
            chitId: chit.id
          }))
        });
      }
      break;
    }

    case "RESOLVE": {
      if (message) {
        await prisma.tatvaChitResponse.create({
          data: {
            chitId: chit.id,
            authorId: user.id,
            authorName: user.fullName,
            authorRole: user.role,
            responseType: user.role === "SEC" ? "SEC_REPLY" : "EB_REPLY",
            message
          }
        });
      }
      newStatus = "RESOLVED";
      notificationTitle = `Chit Resolved (${chit.chitCode})`;
      notificationMessage = `Your chit "${chit.subject}" has been marked as RESOLVED.`;
      notificationType = "CHIT_RESOLVED";
      break;
    }

    case "DECLINE": {
      const declineReason = reason || message;
      if (!declineReason) {
        return NextResponse.json({ error: "A reason is required to decline a chit." }, { status: 400 });
      }
      await prisma.tatvaChitResponse.create({
        data: {
          chitId: chit.id,
          authorId: user.id,
          authorName: user.fullName,
          authorRole: user.role,
          responseType: user.role === "SEC" ? "SEC_REPLY" : "EB_REPLY",
          message: `Declined: ${declineReason}`
        }
      });
      await prisma.tatvaChit.update({
        where: { id: chit.id },
        data: { declineReason }
      });
      newStatus = "DECLINED";
      notificationTitle = `Chit Declined (${chit.chitCode})`;
      notificationMessage = `Your chit "${chit.subject}" was declined: ${declineReason}`;
      notificationType = "CHIT_DECLINED";
      break;
    }

    case "REOPEN": {
      newStatus = "REOPENED";
      notificationTitle = `Chit Reopened (${chit.chitCode})`;
      notificationMessage = `Your chit "${chit.subject}" has been reopened for further review.`;
      break;
    }

    case "ASSIGN": {
      const assignedToId = body.assignedToId ? String(body.assignedToId) : null;
      await prisma.tatvaChit.update({
        where: { id: chit.id },
        data: { assignedToId }
      });
      await prisma.tatvaChitEvent.create({
        data: {
          chitId: chit.id,
          actorId: user.id,
          actorName: user.fullName,
          actorRole: user.role,
          fromStatus: chit.status,
          toStatus: chit.status,
          note: assignedToId ? `Assigned to EB/SEC officer` : `Unassigned`
        }
      });
      await logTatvaAudit({
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        committeeCode: chit.committee.code,
        action: "ASSIGN_CHIT",
        targetType: "TatvaChit",
        targetId: chit.chitCode,
        newValue: assignedToId || "Unassigned"
      });
      return NextResponse.json({ success: true });
    }

    case "SET_PRIORITY": {
      const priority = ["NORMAL", "IMPORTANT", "URGENT"].includes(body.priority) ? body.priority : "NORMAL";
      await prisma.tatvaChit.update({
        where: { id: chit.id },
        data: { priority }
      });
      return NextResponse.json({ success: true, priority });
    }

    case "ADD_INTERNAL_NOTE": {
      if (!message) {
        return NextResponse.json({ error: "Internal note cannot be empty." }, { status: 400 });
      }
      if (
        user.role === "EB" &&
        chit.committee.internalNotesEbVisibility === "ASSIGNED_ONLY" &&
        chit.assignedToId &&
        chit.assignedToId !== user.id
      ) {
        return NextResponse.json(
          { error: "Internal notes on this chit are restricted to the assigned EB member." },
          { status: 403 }
        );
      }
      const note = await prisma.tatvaChitInternalNote.create({
        data: {
          chitId: chit.id,
          authorId: user.id,
          authorName: user.fullName,
          authorRole: user.role,
          note: message
        }
      });
      await logTatvaAudit({
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        committeeCode: chit.committee.code,
        action: "ADD_INTERNAL_NOTE",
        targetType: "TatvaChit",
        targetId: chit.chitCode
      });
      return NextResponse.json({ success: true, internalNote: note });
    }

    default:
      return NextResponse.json({ error: "Unsupported chit action." }, { status: 400 });
  }

  if (newStatus) {
    await prisma.tatvaChit.update({
      where: { id: chit.id },
      data: {
        status: newStatus,
        resolvedAt: newStatus === "RESOLVED" ? new Date() : newStatus === "REOPENED" ? null : chit.resolvedAt
      }
    });

    await prisma.tatvaChitEvent.create({
      data: {
        chitId: chit.id,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        fromStatus: chit.status,
        toStatus: newStatus,
        note: reason || message || `${action} by ${user.fullName}`
      }
    });

    if (notificationTitle) {
      await prisma.tatvaNotification.create({
        data: {
          userId: chit.senderId,
          title: notificationTitle,
          message: notificationMessage,
          type: notificationType,
          chitId: chit.id
        }
      });
    }

    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      committeeCode: chit.committee.code,
      action: `CHIT_${action}`,
      targetType: "TatvaChit",
      targetId: chit.chitCode,
      previousValue: chit.status,
      newValue: newStatus,
      reason: reason || null
    });
  }

  return NextResponse.json({ success: true, status: newStatus || chit.status });
}
