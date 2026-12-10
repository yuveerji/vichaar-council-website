import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";

export async function GET() {
  const { user, error } = await requireTatvaUser();
  if (error || !user) return error;

  const now = new Date();
  const announcements = await prisma.tatvaAnnouncement.findMany({
    where: {
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        ...(user.role === "SEC"
          ? []
          : [
              {
                OR: [
                  { scope: "CONFERENCE" },
                  ...(user.committeeId
                    ? [{ scope: "COMMITTEE", committeeId: user.committeeId }]
                    : []),
                  { scope: "ROLE", targetRole: user.role }
                ]
              }
            ])
      ]
    },
    include: {
      committee: { select: { id: true, code: true, name: true } }
    },
    orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }]
  });

  return NextResponse.json({ announcements });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  const title = String(body.title || "").trim();
  const message = String(body.message || "").trim();
  const priority = ["NORMAL", "IMPORTANT", "URGENT"].includes(body.priority) ? body.priority : "NORMAL";
  const isPinned = Boolean(body.isPinned);

  if (!title || !message) {
    return NextResponse.json({ error: "Title and message are required." }, { status: 400 });
  }

  let scope = "COMMITTEE";
  let committeeId = user.committeeId;
  let targetRole: string | null = null;

  if (user.role === "SEC") {
    scope = ["CONFERENCE", "COMMITTEE", "ROLE"].includes(body.scope) ? body.scope : "CONFERENCE";
    if (scope === "COMMITTEE") {
      if (body.committeeId) {
        committeeId = body.committeeId;
      } else if (body.committeeCode) {
        const c = await prisma.tatvaCommittee.findUnique({ where: { code: body.committeeCode } });
        committeeId = c?.id || null;
      }
      if (!committeeId) {
        return NextResponse.json({ error: "Committee is required for committee-specific announcement." }, { status: 400 });
      }
    } else {
      committeeId = null;
    }
    if (scope === "ROLE") {
      targetRole = ["DEL", "EB", "SEC"].includes(body.targetRole) ? body.targetRole : "DEL";
    }
  } else {
    // EB can only publish committee announcements for their own committee
    if (!committeeId) {
      return NextResponse.json({ error: "Committee assignment required." }, { status: 403 });
    }
  }

  const announcement = await prisma.tatvaAnnouncement.create({
    data: {
      title,
      message,
      priority,
      scope,
      committeeId,
      targetRole,
      isPinned,
      authorId: user.id,
      authorName: user.fullName
    },
    include: { committee: { select: { id: true, code: true, name: true } } }
  });

  // Broadcast notifications to target audience
  const targetWhere: any = { status: "ACTIVE", id: { not: user.id } };
  if (scope === "COMMITTEE" && committeeId) {
    targetWhere.committeeId = committeeId;
  } else if (scope === "ROLE" && targetRole) {
    targetWhere.role = targetRole;
  }

  const recipients = await prisma.tatvaUser.findMany({
    where: targetWhere,
    select: { id: true }
  });

  if (recipients.length > 0) {
    await prisma.tatvaNotification.createMany({
      data: recipients.map((r) => ({
        userId: r.id,
        title: `Announcement: ${title}`,
        message,
        type: "ANNOUNCEMENT"
      }))
    });
  }

  await logTatvaAudit({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    committeeCode: announcement.committee?.code || "CONFERENCE",
    action: "PUBLISH_ANNOUNCEMENT",
    targetType: "TatvaAnnouncement",
    targetId: announcement.id,
    newValue: `${title} (${scope})`
  });

  return NextResponse.json({ announcement }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["EB", "SEC"]);
  if (error || !user) return error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Announcement ID required." }, { status: 400 });

  const existing = await prisma.tatvaAnnouncement.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Not found." }, { status: 404 });

  if (user.role === "EB" && existing.committeeId !== user.committeeId) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  await prisma.tatvaAnnouncement.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
