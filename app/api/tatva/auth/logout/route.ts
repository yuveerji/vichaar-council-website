import { NextRequest, NextResponse } from "next/server";
import { getCurrentTatvaUser, logTatvaAudit, revokeCurrentTatvaSession } from "@/lib/tatva-auth";

async function performLogout() {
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
}

export async function POST() {
  await performLogout();
  return NextResponse.json({ success: true });
}

export async function GET(req: NextRequest) {
  await performLogout();
  const { searchParams } = new URL(req.url);
  const redirectTarget = searchParams.get("redirect");
  const safeRedirect =
    redirectTarget && redirectTarget.startsWith("/tatva") ? redirectTarget : "/tatva/login";
  return NextResponse.redirect(new URL(safeRedirect, req.url));
}
