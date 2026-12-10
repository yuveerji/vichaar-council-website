import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { canOverrideFloors, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  if (!canOverrideFloors(user)) {
    return NextResponse.json(
      { error: "Bulk floor open/close/pause controls require Chairperson or Secretariat clearance." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toUpperCase(); // OPEN_ALL, CLOSE_ALL, PAUSE_ALL

  const statusMap: Record<string, string> = {
    OPEN_ALL: "OPEN",
    CLOSE_ALL: "CLOSED",
    PAUSE_ALL: "PAUSED"
  };

  const targetStatus = statusMap[action];
  if (!targetStatus) {
    return NextResponse.json({ error: "Invalid bulk floor action." }, { status: 400 });
  }

  let committeeId = user.committeeId;
  if (user.role === "SEC" && body.committeeId) {
    committeeId = body.committeeId;
  } else if (user.role === "SEC" && body.committeeCode) {
    const c = await prisma.tatvaCommittee.findUnique({ where: { code: body.committeeCode } });
    committeeId = c?.id || null;
  }

  if (user.role === "EB" && !committeeId) {
    return NextResponse.json({ error: "Committee assignment required." }, { status: 403 });
  }

  const whereClause: any = {
    status: { not: "ARCHIVED" }
  };
  if (committeeId) whereClause.committeeId = committeeId;
  // SEC restrictions remain effective even when EB uses bulk controls
  if (user.role === "EB") whereClause.secOverride = false;

  const result = await prisma.tatvaChitFloor.updateMany({
    where: whereClause,
    data: {
      status: targetStatus,
      lastStatusChangedAt: new Date()
    }
  });

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    committeeCode: user.committee?.code || body.committeeCode || "ALL",
    action: `BULK_${action}`,
    targetType: "TatvaChitFloor",
    newValue: `${result.count} floors set to ${targetStatus}`,
    isOverride: user.role === "SEC"
  });

  return NextResponse.json({ success: true, updatedCount: result.count, status: targetStatus });
}
