import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getCurrentTatvaUser, isEmergencyLockdownActive } from "@/lib/tatva-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentTatvaUser();
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const [unreadNotifications, lockdown] = await Promise.all([
    prisma.tatvaNotification.count({ where: { userId: user.id, isRead: false } }),
    isEmergencyLockdownActive()
  ]);

  return NextResponse.json({
    authenticated: true,
    user: {
      id: user.id,
      userCode: user.userCode,
      fullName: user.fullName,
      email: user.email,
      mobile: user.mobile,
      role: user.role,
      committeeId: user.committeeId,
      committee: user.committee,
      portfolio: user.portfolio,
      ebTitle: user.ebTitle,
      status: user.status,
      lastLoginAt: user.lastLoginAt
    },
    unreadNotifications,
    lockdown
  });
}
