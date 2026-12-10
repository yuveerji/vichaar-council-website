import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireTatvaUser } from "@/lib/tatva-auth";
import { syncTatvaSpreadsheetLive } from "@/lib/tatva-sheets-sync";

export async function GET() {
  const { user, error } = await requireTatvaUser(["EB", "SEC", "DEL"]);
  if (error || !user) return error;
  await syncTatvaSpreadsheetLive(1000);

  if (!user.committeeId && user.role !== "SEC") {
    return NextResponse.json({ error: "No committee assigned." }, { status: 403 });
  }

  const whereCommittee = user.committeeId ? { committeeId: user.committeeId } : {};

  const [committee, members] = await Promise.all([
    user.committeeId
      ? prisma.tatvaCommittee.findUnique({ where: { id: user.committeeId } })
      : null,
    user.role === "DEL"
      ? // Delegates see EB leadership + minimal eligible Direct Chit peer recipients in SAME committee
        prisma.tatvaUser.findMany({
          where: { ...whereCommittee, status: "ACTIVE" },
          select: {
            id: true,
            userCode: true,
            fullName: true,
            role: true,
            ebTitle: true,
            portfolio: true
          },
          orderBy: [{ role: "asc" }, { portfolio: "asc" }]
        })
      : prisma.tatvaUser.findMany({
          where: { ...whereCommittee },
          select: {
            id: true,
            userCode: true,
            fullName: true,
            email: true,
            role: true,
            portfolio: true,
            ebTitle: true,
            ebTier: true,
            status: true,
            lastLoginAt: true
          },
          orderBy: [{ role: "asc" }, { fullName: "asc" }]
        })
  ]);

  return NextResponse.json({ committee, members });
}
