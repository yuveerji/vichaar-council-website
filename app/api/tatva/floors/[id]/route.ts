import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { canCreateCustomFloors, canOverrideFloors, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const { id } = await context.params;
  const floor = await prisma.tatvaChitFloor.findUnique({
    where: { id },
    include: { committee: true }
  });

  if (!floor) {
    return NextResponse.json({ error: "Chit Floor not found." }, { status: 404 });
  }

  // Committee isolation for EB
  if (user.role === "EB" && floor.committeeId !== user.committeeId) {
    return NextResponse.json({ error: "Forbidden: cannot modify another committee's floor." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));

  // If SEC has overridden/locked this floor, EB cannot change status unless SEC lifts override
  if (user.role === "EB" && floor.secOverride && body.status && body.status !== floor.status) {
    return NextResponse.json(
      { error: "This floor has an active Secretariat override. Contact SEC to lift the restriction." },
      { status: 403 }
    );
  }

  const updateData: any = {};
  if (typeof body.name === "string" && body.name.trim()) updateData.name = body.name.trim();
  if (typeof body.description === "string" && body.description.trim()) updateData.description = body.description.trim();
  if (body.instructions !== undefined) updateData.instructions = body.instructions ? String(body.instructions).trim() : null;
  if (["VISIBLE", "HIDDEN", "VISIBLE_CLOSED"].includes(body.visibility)) updateData.visibility = body.visibility;
  if (body.maxLength !== undefined) updateData.maxLength = Math.max(100, Math.min(10000, Number(body.maxLength) || 2000));
  if (body.allowAttachments !== undefined) updateData.allowAttachments = Boolean(body.allowAttachments);
  if (body.submissionLimit !== undefined) updateData.submissionLimit = body.submissionLimit ? Number(body.submissionLimit) : null;
  if (body.scheduledOpenAt !== undefined) updateData.scheduledOpenAt = body.scheduledOpenAt ? new Date(body.scheduledOpenAt) : null;
  if (body.scheduledCloseAt !== undefined) updateData.scheduledCloseAt = body.scheduledCloseAt ? new Date(body.scheduledCloseAt) : null;

  let statusChanged = false;
  if (["OPEN", "CLOSED", "PAUSED", "SCHEDULED", "ARCHIVED"].includes(body.status) && body.status !== floor.status) {
    // Only Chairperson & SEC can close or override EB floor status; Deputy Chair can edit details/create floors
    if (!canOverrideFloors(user)) {
      return NextResponse.json(
        {
          error:
            "Floor closure and status override authority is restricted to the Chairperson and Secretariat."
        },
        { status: 403 }
      );
    }
    updateData.status = body.status;
    updateData.lastStatusChangedAt = new Date();
    statusChanged = true;
  }

  if (!statusChanged && !canCreateCustomFloors(user)) {
    return NextResponse.json(
      { error: "Only the Chairperson, Deputy Chairperson, or Secretariat can edit Chit Floors." },
      { status: 403 }
    );
  }

  if (user.role === "SEC" && body.secOverride !== undefined) {
    updateData.secOverride = Boolean(body.secOverride);
  }

  const updated = await prisma.tatvaChitFloor.update({
    where: { id },
    data: updateData,
    include: { committee: { select: { id: true, code: true, name: true } } }
  });

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    committeeCode: floor.committee.code,
    action: statusChanged ? `FLOOR_STATUS_${updated.status}` : "UPDATE_CHIT_FLOOR",
    targetType: "TatvaChitFloor",
    targetId: floor.id,
    previousValue: `${floor.name} (${floor.status})`,
    newValue: `${updated.name} (${updated.status})`,
    reason: body.reason ? String(body.reason) : null,
    isOverride: user.role === "SEC" && Boolean(body.isOverride || body.secOverride !== undefined)
  });

  // Notify delegates if floor opened or closed
  if (statusChanged && (updated.status === "OPEN" || updated.status === "CLOSED")) {
    const delegates = await prisma.tatvaUser.findMany({
      where: { committeeId: floor.committeeId, role: "DEL", status: "ACTIVE" },
      select: { id: true }
    });
    if (delegates.length > 0) {
      await prisma.tatvaNotification.createMany({
        data: delegates.map((d) => ({
          userId: d.id,
          title: `Chit Floor ${updated.status === "OPEN" ? "Opened" : "Closed"}`,
          message: `"${updated.name}" in ${floor.committee.code} is now ${updated.status}.`,
          type: "FLOOR_STATUS"
        }))
      });
    }
  }

  return NextResponse.json({ floor: updated });
}
