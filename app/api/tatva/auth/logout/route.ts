import { NextResponse } from "next/server";
import { getCurrentTatvaUser, logTatvaAudit, revokeCurrentTatvaSession } from "@/lib/tatva-auth";

export async function POST() {
  const user = await getCurrentTatvaUser();
  if (user) {
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      committeeCode: user.committee?.code || null,
      action: "LOGOUT",
      targetType: "TatvaUser",
      targetId: user.id
    });
  }
  await revokeCurrentTatvaSession();
  return NextResponse.json({ success: true });
}
