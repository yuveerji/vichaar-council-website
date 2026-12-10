import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function GET(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const { searchParams } = new URL(req.url);
  const committeeCode = searchParams.get("committeeCode");

  if (user.role === "SEC") {
    const committees = await prisma.tatvaCommittee.findMany({
      ...(committeeCode ? { where: { code: committeeCode } } : {}),
      include: {
        _count: { select: { directChits: true, chits: true, floors: true } }
      },
      orderBy: { code: "asc" }
    });
    return NextResponse.json({ committees });
  }

  if (!user.committeeId) {
    return NextResponse.json({ error: "No committee assigned." }, { status: 403 });
  }

  const committee = await prisma.tatvaCommittee.findUnique({
    where: { id: user.committeeId },
    include: {
      _count: { select: { directChits: true, chits: true, floors: true } }
    }
  });

  return NextResponse.json({ committee });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  let committeeId = user.committeeId;

  if (user.role === "SEC" && body.committeeId) {
    committeeId = String(body.committeeId);
  } else if (user.role === "SEC" && body.committeeCode) {
    const c = await prisma.tatvaCommittee.findUnique({ where: { code: String(body.committeeCode) } });
    committeeId = c?.id || null;
  }

  if (!committeeId) {
    return NextResponse.json({ error: "Target committee is required." }, { status: 400 });
  }

  const existing = await prisma.tatvaCommittee.findUnique({ where: { id: committeeId } });
  if (!existing) {
    return NextResponse.json({ error: "Committee not found." }, { status: 404 });
  }

  const updateData: any = {};
  if (body.submissionLimitEnabled !== undefined) updateData.submissionLimitEnabled = Boolean(body.submissionLimitEnabled);
  if (body.submissionLimitCount !== undefined) updateData.submissionLimitCount = Math.max(1, Number(body.submissionLimitCount) || 5);
  if (["HOURLY", "SESSION", "DAILY", "CUSTOM"].includes(body.submissionLimitPeriod)) {
    updateData.submissionLimitPeriod = body.submissionLimitPeriod;
  }
  if (["ALL_FLOORS", "PER_FLOOR"].includes(body.submissionLimitScope)) {
    updateData.submissionLimitScope = body.submissionLimitScope;
  }
  if (body.submissionLimitWindowMins !== undefined) {
    updateData.submissionLimitWindowMins = Math.max(5, Number(body.submissionLimitWindowMins) || 120);
  }
  if (["ENTIRE_EB", "ASSIGNED_ONLY"].includes(body.internalNotesEbVisibility)) {
    updateData.internalNotesEbVisibility = body.internalNotesEbVisibility;
  }
  if (body.internalNotesSecAccess !== undefined) {
    updateData.internalNotesSecAccess = Boolean(body.internalNotesSecAccess);
  }

  const updated = await prisma.tatvaCommittee.update({
    where: { id: committeeId },
    data: updateData
  });

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    committeeCode: existing.code,
    action: "UPDATE_CHIT_PERMISSIONS_AND_LIMITS",
    targetType: "TatvaCommittee",
    targetId: existing.code,
    previousValue: `limits=${existing.submissionLimitEnabled}(${existing.submissionLimitCount}/${existing.submissionLimitPeriod}), notesEB=${existing.internalNotesEbVisibility}, notesSEC=${existing.internalNotesSecAccess}`,
    newValue: `limits=${updated.submissionLimitEnabled}(${updated.submissionLimitCount}/${updated.submissionLimitPeriod}), notesEB=${updated.internalNotesEbVisibility}, notesSEC=${updated.internalNotesSecAccess}`,
    isOverride: user.role === "SEC"
  });

  // Notify EB when permissions change (Section 14.2)
  const ebMembers = await prisma.tatvaUser.findMany({
    where: { committeeId, role: "EB", status: "ACTIVE" },
    select: { id: true }
  });
  if (ebMembers.length > 0) {
    await prisma.tatvaNotification.createMany({
      data: ebMembers.map((eb) => ({
        userId: eb.id,
        title: `Committee Permissions Updated (${existing.code})`,
        message: `${user.fullName} updated submission limits / internal note visibility settings.`,
        type: "PERMISSION_CHANGE"
      }))
    });
  }

  return NextResponse.json({ committee: updated });
}
