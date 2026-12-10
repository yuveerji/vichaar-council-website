import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireTatvaUser } from "@/lib/tatva-auth";

export async function GET() {
  const { user, error } = await requireTatvaUser();
  if (error || !user) return error;

  const [notifications, unreadCount] = await Promise.all([
    prisma.tatvaNotification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50
    }),
    prisma.tatvaNotification.count({
      where: { userId: user.id, isRead: false }
    })
  ]);

  return NextResponse.json({ notifications, unreadCount });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireTatvaUser();
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  if (body.markAllRead) {
    await prisma.tatvaNotification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true }
    });
  } else if (body.id) {
    await prisma.tatvaNotification.updateMany({
      where: { id: String(body.id), userId: user.id },
      data: { isRead: true }
    });
  }

  return NextResponse.json({ success: true });
}
