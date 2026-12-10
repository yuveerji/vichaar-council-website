import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  let committeeId = user.committeeId;

  if (user.role === "SEC") {
    if (body.committeeId) {
      committeeId = body.committeeId;
    } else if (body.committeeCode) {
      const c = await prisma.tatvaCommittee.findUnique({ where: { code: body.committeeCode } });
      committeeId = c?.id || null;
    }
  }

  if (!committeeId) {
    return NextResponse.json({ error: "Target committee is required." }, { status: 400 });
  }

  const existing = await prisma.tatvaCommittee.findUnique({ where: { id: committeeId } });
  if (!existing) {
    return NextResponse.json({ error: "Committee not found." }, { status: 404 });
  }

  const updateData: any = {};
  if (body.directChitEnabled !== undefined) updateData.directChitEnabled = Boolean(body.directChitEnabled);
  if (body.directChitPaused !== undefined) updateData.directChitPaused = Boolean(body.directChitPaused);
  if (body.directChitInstructions !== undefined) {
    updateData.directChitInstructions = body.directChitInstructions
      ? String(body.directChitInstructions).trim()
      : null;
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
    action: "UPDATE_DIRECT_CHIT_SETTINGS",
    targetType: "TatvaCommittee",
    targetId: existing.code,
    previousValue: `enabled=${existing.directChitEnabled}, paused=${existing.directChitPaused}`,
    newValue: `enabled=${updated.directChitEnabled}, paused=${updated.directChitPaused}`,
    isOverride: user.role === "SEC"
  });

  return NextResponse.json({ committee: updated });
}
