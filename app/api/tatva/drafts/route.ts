import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { requireTatvaUser } from "@/lib/tatva-auth";

export async function GET() {
  const { user, error } = await requireTatvaUser(["DEL"]);
  if (error || !user) return error;

  const drafts = await prisma.tatvaChitDraft.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" }
  });

  return NextResponse.json({ drafts });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["DEL"]);
  if (error || !user) return error;

  if (!user.committeeId) {
    return NextResponse.json({ error: "Committee assignment required." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const id = body.id ? String(body.id) : null;
  const chitType = body.chitType === "DIRECT" ? "DIRECT" : "FLOOR";
  const floorId = body.floorId ? String(body.floorId) : null;
  const subject = String(body.subject || "");
  const message = String(body.message || "");

  if (id) {
    const existing = await prisma.tatvaChitDraft.findFirst({ where: { id, userId: user.id } });
    if (existing) {
      const updated = await prisma.tatvaChitDraft.update({
        where: { id },
        data: { chitType, floorId, subject, message }
      });
      return NextResponse.json({ draft: updated });
    }
  }

  const draft = await prisma.tatvaChitDraft.create({
    data: {
      userId: user.id,
      committeeId: user.committeeId,
      chitType,
      floorId,
      subject,
      message
    }
  });

  return NextResponse.json({ draft }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["DEL"]);
  if (error || !user) return error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Draft ID required." }, { status: 400 });

  await prisma.tatvaChitDraft.deleteMany({
    where: { id, userId: user.id }
  });

  return NextResponse.json({ success: true });
}
