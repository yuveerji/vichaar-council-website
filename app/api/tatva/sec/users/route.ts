import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { logTatvaAudit, requireTatvaUser } from "@/lib/tatva-auth";
import { syncTatvaSpreadsheetLive } from "@/lib/tatva-sheets-sync";

export async function GET(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["SEC"]);
  if (error || !user) return error;

  await syncTatvaSpreadsheetLive(1000);

  const { searchParams } = new URL(req.url);
  const role = searchParams.get("role");
  const committeeCode = searchParams.get("committeeCode");
  const status = searchParams.get("status");
  const search = (searchParams.get("search") || "").trim().toLowerCase();

  const whereClause: any = {};
  if (role && role !== "ALL") whereClause.role = role;
  if (status && status !== "ALL") whereClause.status = status;
  if (committeeCode && committeeCode !== "ALL") {
    const comm = await prisma.tatvaCommittee.findUnique({ where: { code: committeeCode } });
    if (comm) whereClause.committeeId = comm.id;
  }

  const users = await prisma.tatvaUser.findMany({
    where: whereClause,
    include: {
      committee: { select: { id: true, code: true, name: true } },
      _count: { select: { submittedChits: true, sessions: { where: { isRevoked: false, expiresAt: { gt: new Date() } } } } }
    },
    orderBy: [{ role: "asc" }, { createdAt: "desc" }]
  });

  const filtered = search
    ? users.filter(
        (u) =>
          u.fullName.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search) ||
          u.userCode.toLowerCase().includes(search) ||
          (u.mobile || "").toLowerCase().includes(search) ||
          (u.portfolio || "").toLowerCase().includes(search)
      )
    : users;

  return NextResponse.json({ users: filtered });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireTatvaUser(["SEC"]);
  if (error || !user) return error;

  const body = await req.json().catch(() => ({}));
  const committees = await prisma.tatvaCommittee.findMany();
  const commByCode = Object.fromEntries(committees.map((c) => [c.code.toUpperCase(), c]));

  // Bulk CSV import support: body.users = [{ fullName, email, mobile, role, committeeCode, portfolio, ebTitle }]
  const items: any[] = Array.isArray(body.users) ? body.users : [body];

  if (items.length === 0) {
    return NextResponse.json({ error: "No user data provided." }, { status: 400 });
  }

  const created: any[] = [];
  const errors: string[] = [];

  for (const item of items) {
    const fullName = String(item.fullName || "").trim();
    const email = String(item.email || "").trim().toLowerCase();
    const mobile = item.mobile ? String(item.mobile).trim() : null;
    const role = ["SEC", "EB", "DEL"].includes(String(item.role || "").toUpperCase())
      ? String(item.role).toUpperCase()
      : "DEL";
    const committeeCode = item.committeeCode ? String(item.committeeCode).toUpperCase() : null;
    const committeeId =
      role === "SEC"
        ? null
        : item.committeeId || (committeeCode && commByCode[committeeCode]?.id) || null;
    const portfolio = item.portfolio ? String(item.portfolio).trim() : null;
    const ebTitle = item.ebTitle ? String(item.ebTitle).trim() : null;
    const ebTier = ["CHAIRPERSON", "DEPUTY_CHAIRPERSON", "EB_MEMBER"].includes(item.ebTier)
      ? item.ebTier
      : ebTitle?.toLowerCase().includes("deputy")
      ? "DEPUTY_CHAIRPERSON"
      : ebTitle?.toLowerCase().includes("chair")
      ? "CHAIRPERSON"
      : "EB_MEMBER";

    if (!fullName || !email) {
      errors.push(`Skipped row missing name or email (${email || "empty"})`);
      continue;
    }

    if (role !== "SEC" && !committeeId) {
      errors.push(`Skipped ${email}: committee assignment is required for ${role}.`);
      continue;
    }

    const existing = await prisma.tatvaUser.findFirst({
      where: { OR: [{ email }, ...(mobile ? [{ mobile }] : [])] }
    });
    if (existing) {
      errors.push(`Skipped ${email}: email or mobile already exists.`);
      continue;
    }

    const prefix = `TAT-${role}-${committeeCode || "HQ"}`;
    const count = await prisma.tatvaUser.count({ where: { role } });
    let seq = count + 1;
    let userCode = item.userCode ? String(item.userCode).trim() : `${prefix}-${String(seq).padStart(3, "0")}`;
    while (await prisma.tatvaUser.findUnique({ where: { userCode } })) {
      seq += 1;
      userCode = `${prefix}-${String(seq).padStart(3, "0")}`;
    }

    const newUser = await prisma.tatvaUser.create({
      data: {
        userCode,
        fullName,
        email,
        mobile,
        role,
        committeeId,
        portfolio,
        ebTitle,
        ebTier,
        status: "ACTIVE",
        isVerified: true
      },
      include: { committee: { select: { id: true, code: true, name: true } } }
    });

    created.push(newUser);
  }

  if (created.length > 0) {
    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: "SEC",
      action: created.length > 1 ? "BULK_CREATE_USERS" : "CREATE_USER",
      targetType: "TatvaUser",
      targetId: created.length === 1 ? created[0].userCode : `${created.length} users`,
      newValue: created.map((u) => `${u.email} (${u.role})`).join(", ")
    });
  }

  if (items.length === 1 && errors.length > 0 && created.length === 0) {
    return NextResponse.json({ error: errors[0] }, { status: 400 });
  }

  return NextResponse.json({ created, errors }, { status: 201 });
}
