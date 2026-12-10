import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { isEmergencyLockdownActive, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function GET() {
  const { user, error } = await requireTatvaUser(["SEC"]);
  if (error || !user) return error;

  const [
    committees,
    totalUsers,
    totalDelegates,
    totalEb,
    activeSessions,
    chitsByCommitteeAndStatus,
    auditLogs,
    lockdown
  ] = await Promise.all([
    prisma.tatvaCommittee.findMany({
      include: {
        _count: { select: { users: true, floors: true, chits: true } }
      },
      orderBy: { code: "asc" }
    }),
    prisma.tatvaUser.count(),
    prisma.tatvaUser.count({ where: { role: "DEL" } }),
    prisma.tatvaUser.count({ where: { role: "EB" } }),
    prisma.tatvaSession.count({ where: { isRevoked: false, expiresAt: { gt: new Date() } } }),
    prisma.tatvaChit.groupBy({
      by: ["committeeId", "status"],
      _count: { _all: true }
    }),
    prisma.tatvaAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100
    }),
    isEmergencyLockdownActive()
  ]);

  const activeFloorsCount = await prisma.tatvaChitFloor.count({ where: { status: "OPEN" } });

  return NextResponse.json({
    stats: {
      totalUsers,
      totalDelegates,
      totalEb,
      activeSessions,
      activeFloorsCount
    },
    committees,
    chitsByCommitteeAndStatus,
    auditLogs,
    lockdown
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase();

  if (action === "TOGGLE_LOCKDOWN") {
    const active = Boolean(body.active);
    const reason = String(body.reason || "Secretariat emergency communication pause").trim();

    await prisma.tatvaSystemConfig.upsert({
      where: { key: "EMERGENCY_LOCKDOWN" },
      update: { value: active ? "true" : "false" },
      create: { key: "EMERGENCY_LOCKDOWN", value: active ? "true" : "false" }
    });
    await prisma.tatvaSystemConfig.upsert({
      where: { key: "EMERGENCY_LOCKDOWN_REASON" },
      update: { value: reason },
      create: { key: "EMERGENCY_LOCKDOWN_REASON", value: reason }
    });

    if (active && body.closeAllFloors) {
      await prisma.tatvaChitFloor.updateMany({
        where: { status: { not: "ARCHIVED" } },
        data: { status: "CLOSED", lastStatusChangedAt: new Date() }
      });
    }

    if (active && body.publishEmergencyAnnouncement) {
      await prisma.tatvaAnnouncement.create({
        data: {
          title: "EMERGENCY SECRETARIAT NOTICE",
          message: reason,
          priority: "URGENT",
          scope: "CONFERENCE",
          isPinned: true,
          authorId: user.id,
          authorName: user.fullName
        }
      });
    }

    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      committeeCode: "CONFERENCE",
      action: active ? "ACTIVATE_EMERGENCY_LOCKDOWN" : "LIFT_EMERGENCY_LOCKDOWN",
      targetType: "TatvaSystemConfig",
      newValue: active ? "LOCKDOWN_ACTIVE" : "NORMAL_OPERATIONS",
      reason,
      isOverride: true
    });

    return NextResponse.json({ success: true, active, reason });
  }

  if (action === "UPDATE_COMMITTEE") {
    const committeeId = String(body.committeeId || "");
    if (!committeeId) {
      return NextResponse.json({ error: "Committee ID required." }, { status: 400 });
    }
    const existing = await prisma.tatvaCommittee.findUnique({ where: { id: committeeId } });
    if (!existing) {
      return NextResponse.json({ error: "Committee not found." }, { status: 404 });
    }

    const updated = await prisma.tatvaCommittee.update({
      where: { id: committeeId },
      data: {
        ...(body.chairpersonName !== undefined ? { chairpersonName: String(body.chairpersonName) } : {}),
        ...(body.deputyChairName !== undefined ? { deputyChairName: String(body.deputyChairName) } : {}),
        ...(body.isLocked !== undefined ? { isLocked: Boolean(body.isLocked) } : {})
      }
    });

    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      committeeCode: existing.code,
      action: "UPDATE_COMMITTEE_GOVERNANCE",
      targetType: "TatvaCommittee",
      targetId: existing.code,
      newValue: `locked=${updated.isLocked}, chair=${updated.chairpersonName || ""}`,
      isOverride: true
    });

    return NextResponse.json({ committee: updated });
  }

  return NextResponse.json({ error: "Unsupported governance action." }, { status: 400 });
}
