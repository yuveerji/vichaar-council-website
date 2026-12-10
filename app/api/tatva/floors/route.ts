import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { canCreateCustomFloors, logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";
import { ensureTatvaSeeded, evaluateScheduledFloors } from "@/lib/tatva-seed";

export async function GET(req: NextRequest) {
  await ensureTatvaSeeded();
  const { user, error } = await requireTatvaUser();
  if (error || !user) return error;

  const { searchParams } = new URL(req.url);
  const committeeCode = searchParams.get("committeeCode");

  let targetCommitteeId: string | undefined = user.committeeId || undefined;

  if (user.role === "SEC") {
    if (committeeCode) {
      const comm = await prisma.tatvaCommittee.findUnique({ where: { code: committeeCode } });
      targetCommitteeId = comm?.id;
    } else {
      targetCommitteeId = undefined;
    }
  } else {
    if (!user.committeeId) {
      return NextResponse.json({ error: "No committee assigned to your account." }, { status: 403 });
    }
  }

  await evaluateScheduledFloors(targetCommitteeId);

  const floors = await prisma.tatvaChitFloor.findMany({
    where: {
      ...(targetCommitteeId ? { committeeId: targetCommitteeId } : {}),
      ...(user.role === "DEL"
        ? {
            status: { not: "ARCHIVED" },
            visibility: { in: ["VISIBLE", "VISIBLE_CLOSED"] }
          }
        : {})
    },
    include: {
      committee: { select: { id: true, code: true, name: true } },
      _count: { select: { chits: true } }
    },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }]
  });

  // For EB/SEC, enrich with pending/resolved counts
  if (user.role === "EB" || user.role === "SEC") {
    const chitCounts = await prisma.tatvaChit.groupBy({
      by: ["floorId", "status"],
      where: {
        ...(targetCommitteeId ? { committeeId: targetCommitteeId } : {}),
        floorId: { not: null }
      },
      _count: { _all: true }
    });

    const statsMap: Record<string, { total: number; pending: number; resolved: number }> = {};
    for (const row of chitCounts) {
      if (!row.floorId) continue;
      if (!statsMap[row.floorId]) {
        statsMap[row.floorId] = { total: 0, pending: 0, resolved: 0 };
      }
      statsMap[row.floorId].total += row._count._all;
      if (["SUBMITTED", "RECEIVED", "UNDER_REVIEW", "FORWARDED_TO_SEC", "UNDER_SEC_REVIEW", "REOPENED"].includes(row.status)) {
        statsMap[row.floorId].pending += row._count._all;
      }
      if (row.status === "RESOLVED") {
        statsMap[row.floorId].resolved += row._count._all;
      }
    }

    return NextResponse.json({
      floors: floors.map((f) => ({
        ...f,
        stats: statsMap[f.id] || { total: 0, pending: 0, resolved: 0 }
      }))
    });
  }

  return NextResponse.json({ floors });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  if (!canCreateCustomFloors(user)) {
    return NextResponse.json(
      {
        error:
          "Only the Chairperson, Deputy Chairperson, or Secretariat can create custom Chit Floors."
      },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  const description = String(body.description || "").trim();
  const instructions = body.instructions ? String(body.instructions).trim() : null;
  const maxLength = Number(body.maxLength) || 2000;
  const allowAttachments = Boolean(body.allowAttachments);
  const submissionLimit = body.submissionLimit ? Number(body.submissionLimit) : null;
  const visibility = ["VISIBLE", "HIDDEN", "VISIBLE_CLOSED"].includes(body.visibility)
    ? body.visibility
    : "VISIBLE";
  const status = ["OPEN", "CLOSED", "PAUSED", "SCHEDULED"].includes(body.status)
    ? body.status
    : "OPEN";
  const scheduledOpenAt = body.scheduledOpenAt ? new Date(body.scheduledOpenAt) : null;
  const scheduledCloseAt = body.scheduledCloseAt ? new Date(body.scheduledCloseAt) : null;

  if (!name || !description) {
    return NextResponse.json({ error: "Floor name and description are required." }, { status: 400 });
  }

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

  const committee = await prisma.tatvaCommittee.findUnique({ where: { id: committeeId } });
  if (!committee) {
    return NextResponse.json({ error: "Invalid committee." }, { status: 404 });
  }

  const floor = await prisma.tatvaChitFloor.create({
    data: {
      committeeId,
      name,
      description,
      instructions,
      status,
      visibility,
      maxLength: Math.max(100, Math.min(10000, maxLength)),
      allowAttachments,
      submissionLimit,
      scheduledOpenAt,
      scheduledCloseAt,
      isDefault: false,
      createdById: user.id
    },
    include: { committee: { select: { id: true, code: true, name: true } } }
  });

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    committeeCode: committee.code,
    action: "CREATE_CHIT_FLOOR",
    targetType: "TatvaChitFloor",
    targetId: floor.id,
    newValue: `${floor.name} (${floor.status})`
  });

  return NextResponse.json({ floor }, { status: 201 });
}
