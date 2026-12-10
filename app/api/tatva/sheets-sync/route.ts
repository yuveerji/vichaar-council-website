import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getCurrentTatvaUser } from "@/lib/tatva-auth";
import { ensureTatvaSeeded } from "@/lib/tatva-seed";
import {
  pullFromTatvaSpreadsheet,
  pushPortalDelegatesToTatvaSheet,
  SheetDelegateInput,
  syncDelegatesFromSheetPayload,
  TATVA_SPREADSHEET_ID,
  TATVA_SPREADSHEET_URL
} from "@/lib/tatva-sheets-sync";

export const dynamic = "force-dynamic";

function isAuthorizedWebhook(req: NextRequest, body: any): boolean {
  const apiKey = String(
    body?.apiKey || body?.api_secret || req.headers.get("x-api-key") || ""
  ).trim();
  const configured =
    process.env.TATVA_SHEETS_API_KEY ||
    process.env.GOOGLE_SHEETS_API_KEY ||
    process.env.TVC_API_SECRET_KEY ||
    "tvc_secret_prod_vichaar_council_db_2026_x89a";
  return Boolean(apiKey && configured && apiKey === configured);
}

export async function GET() {
  await ensureTatvaSeeded();
  const user = await getCurrentTatvaUser();
  if (!user || user.role !== "SEC") {
    return NextResponse.json({ error: "Forbidden: SEC clearance required." }, { status: 403 });
  }

  const [lastSyncAtCfg, lastSummaryCfg, delegatesByComm] = await Promise.all([
    prisma.tatvaSystemConfig.findUnique({ where: { key: "TATVA_SHEET_LAST_SYNC_AT" } }),
    prisma.tatvaSystemConfig.findUnique({ where: { key: "TATVA_SHEET_LAST_SYNC_SUMMARY" } }),
    prisma.tatvaUser.findMany({
      where: { role: "DEL" },
      include: { committee: { select: { code: true } } },
      orderBy: { userCode: "asc" }
    })
  ]);

  let lastSummary: any = null;
  try {
    if (lastSummaryCfg?.value) lastSummary = JSON.parse(lastSummaryCfg.value);
  } catch {}

  const uncswCount = delegatesByComm.filter((d) => d.committee?.code === "UNCSW").length;
  const aippmCount = delegatesByComm.filter((d) => d.committee?.code === "AIPPM").length;

  return NextResponse.json({
    spreadsheetId: TATVA_SPREADSHEET_ID,
    spreadsheetUrl: TATVA_SPREADSHEET_URL,
    webhookConfigured: Boolean(process.env.TATVA_SHEETS_WEBHOOK_URL || process.env.GOOGLE_SHEETS_WEBHOOK_URL),
    lastSyncAt: lastSyncAtCfg?.value || null,
    lastSummary,
    counts: {
      totalDelegates: delegatesByComm.length,
      uncsw: uncswCount,
      aippm: aippmCount
    }
  });
}

export async function POST(req: NextRequest) {
  await ensureTatvaSeeded();
  const body = await req.json().catch(() => ({}));
  const secUser = await getCurrentTatvaUser();
  const hasSecSession = secUser?.role === "SEC";
  const hasWebhookKey = isAuthorizedWebhook(req, body);

  if (!hasSecSession && !hasWebhookKey) {
    return NextResponse.json(
      { error: "Unauthorized: SEC session or valid Sheets API key required." },
      { status: 401 }
    );
  }

  const actor = hasSecSession && secUser
    ? { id: secUser.id, name: secUser.fullName, role: "SEC" }
    : { name: "THE_TATVA_APPS_SCRIPT", role: "SYSTEM" };

  const action = String(body.action || "sync_tatva_delegates").toLowerCase();

  // 1. Pull directly from Google Apps Script / Public CSV
  if (action === "pull_from_sheet") {
    const pull = await pullFromTatvaSpreadsheet();
    if (!pull.success) {
      return NextResponse.json(
        {
          success: false,
          error: pull.error,
          spreadsheetUrl: TATVA_SPREADSHEET_URL
        },
        { status: 422 }
      );
    }
    const result = await syncDelegatesFromSheetPayload(pull.records, actor);
    return NextResponse.json({ success: true, source: pull.source, ...result });
  }

  // 2. Push active portal delegate roster & chit counts to THE TATVA Sheet
  if (action === "push_to_sheet") {
    const pushRes = await pushPortalDelegatesToTatvaSheet();
    return NextResponse.json(pushRes, { status: pushRes.success ? 200 : 422 });
  }

  // 3. Ingest delegates payload pushed by Apps Script or uploaded by SEC
  const records: SheetDelegateInput[] = [];

  if (Array.isArray(body.delegates)) {
    for (const d of body.delegates) {
      records.push({
        delegateId: String(d.delegateId || d["Delegate ID"] || "").trim(),
        fullName: String(d.fullName || d["Delegate Name"] || d["Full Name"] || "").trim(),
        email: String(d.email || d["Email"] || "").trim(),
        mobile: d.mobile || d["Contact Number"] || null,
        committeeCode: String(d.committeeCode || d["Committee"] || "").trim().toUpperCase(),
        portfolio: d.portfolio || d["Portfolio"] || null,
        institution: d.institution || d["Institution"] || null,
        allotmentStatus: d.allotmentStatus || d["Allotment Status"] || "ALLOTTED",
        delegateStatus: d.delegateStatus || d["Delegate Status"] || "ACTIVE"
      });
    }
  }

  // Also accept raw sheet tabs arrays (uncsw / aippm)
  for (const [tabKey, commCode] of [
    ["uncsw", "UNCSW"],
    ["aippm", "AIPPM"]
  ] as const) {
    if (Array.isArray(body[tabKey])) {
      for (const row of body[tabKey]) {
        records.push({
          delegateId: String(row["Delegate ID"] || row.delegateId || "").trim(),
          fullName: String(row["Delegate Name"] || row.fullName || "").trim(),
          email: String(row["Email"] || row.email || "").trim(),
          mobile: row["Contact Number"] || row.mobile || null,
          committeeCode: commCode,
          portfolio: row["Portfolio"] || row.portfolio || null,
          institution: row["Institution"] || row.institution || null,
          allotmentStatus: row["Allotment Status"] || row.allotmentStatus || "ALLOTTED"
        });
      }
    }
  }

  if (records.length === 0) {
    return NextResponse.json(
      { error: "No delegate records found in sync payload." },
      { status: 400 }
    );
  }

  const result = await syncDelegatesFromSheetPayload(records, actor);
  return NextResponse.json({ success: true, source: "PAYLOAD_SYNC", ...result });
}
