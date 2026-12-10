import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireTatvaUser(["SEC"]);
  if (error || !user) return error;

  const { id } = await context.params;
  const target = await prisma.tatvaUser.findUnique({
    where: { id },
    include: { committee: true }
  });

  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));

  if (body.revokeSessions) {
    const revoked = await prisma.tatvaSession.updateMany({
      where: { userId: target.id, isRevoked: false },
      data: { isRevoked: true }
    });
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      committeeCode: target.committee?.code || null,
      action: "REVOKE_USER_SESSIONS",
      targetType: "TatvaUser",
      targetId: target.userCode,
      newValue: `Revoked ${revoked.count} active sessions`
    });
    return NextResponse.json({ success: true, revokedCount: revoked.count });
  }

  const updateData: any = {};
  if (typeof body.fullName === "string" && body.fullName.trim()) updateData.fullName = body.fullName.trim();
  if (typeof body.email === "string" && body.email.trim()) updateData.email = body.email.trim().toLowerCase();
  if (body.mobile !== undefined) updateData.mobile = body.mobile ? String(body.mobile).trim() : null;
  if (["SEC", "EB", "DEL"].includes(body.role)) updateData.role = body.role;
  if (body.portfolio !== undefined) updateData.portfolio = body.portfolio ? String(body.portfolio).trim() : null;
  if (body.ebTitle !== undefined) updateData.ebTitle = body.ebTitle ? String(body.ebTitle).trim() : null;
  if (["CHAIRPERSON", "DEPUTY_CHAIRPERSON", "EB_MEMBER"].includes(body.ebTier)) updateData.ebTier = body.ebTier;
  if (["ACTIVE", "SUSPENDED"].includes(body.status)) updateData.status = body.status;

  if (body.committeeCode !== undefined) {
    if (!body.committeeCode || updateData.role === "SEC") {
      updateData.committeeId = null;
    } else {
      const c = await prisma.tatvaCommittee.findUnique({ where: { code: String(body.committeeCode).toUpperCase() } });
      if (c) updateData.committeeId = c.id;
    }
  } else if (body.committeeId !== undefined) {
    updateData.committeeId = body.committeeId || null;
  }

  // If suspended, revoke all active sessions immediately
  if (updateData.status === "SUSPENDED") {
    await prisma.tatvaSession.updateMany({
      where: { userId: target.id, isRevoked: false },
      data: { isRevoked: true }
    });
  }

  const updated = await prisma.tatvaUser.update({
    where: { id },
    data: updateData,
    include: { committee: { select: { id: true, code: true, name: true } } }
  });

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: "SEC",
    committeeCode: updated.committee?.code || null,
    action: updateData.status && updateData.status !== target.status ? `USER_${updateData.status}` : "UPDATE_USER",
    targetType: "TatvaUser",
    targetId: target.userCode,
    previousValue: `${target.role} | ${target.committee?.code || "NONE"} | ${target.status}`,
    newValue: `${updated.role} | ${updated.committee?.code || "NONE"} | ${updated.status}`
  });

  return NextResponse.json({ user: updated });
}
