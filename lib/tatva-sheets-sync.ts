import prisma from "@/lib/db";
import { logTatvaAudit } from "@/lib/tatva-auth";

export const TATVA_SPREADSHEET_ID = "1ydFFr7POHiqPOBCq6U8Q2po6I1QMeWpXFnL-BBf08O4";
export const TATVA_SPREADSHEET_URL =
  "https://docs.google.com/spreadsheets/d/1ydFFr7POHiqPOBCq6U8Q2po6I1QMeWpXFnL-BBf08O4/edit";

export interface SheetDelegateInput {
  delegateId: string;
  fullName: string;
  email: string;
  mobile?: string | null;
  committeeCode: string; // "UNCSW" | "AIPPM"
  portfolio?: string | null;
  institution?: string | null;
  allotmentStatus?: string | null; // "ALLOTTED" | "PENDING" | "CANCELLED"
  delegateStatus?: string | null; // "ACTIVE" | "SUSPENDED"
}

export function cleanSheetPhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  let str = String(raw).trim();
  if (!str || str === "#ERROR!" || str === "#N/A" || str === "#REF!") return null;

  // Handle Google Sheets scientific notation export like "6.264110431E9"
  if (/^\d+(\.\d+)?[eE]\+?\d+$/.test(str)) {
    const num = Number(str);
    if (!isNaN(num) && isFinite(num)) {
      str = Math.round(num).toString();
    }
  } else if (/^\d+\.0$/.test(str)) {
    str = str.slice(0, -2);
  }

  const digits = str.replace(/\D/g, "");
  if (digits.length < 7) return null;
  if (digits.length > 10 && digits.startsWith("91")) {
    return digits.slice(-10);
  }
  return digits;
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(current);
        current = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(current);
        rows.push(row);
        row = [];
        current = "";
        i++;
      } else if (ch === "\n") {
        row.push(current);
        rows.push(row);
        row = [];
        current = "";
      } else {
        current += ch;
      }
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

/**
 * Reconciles normalized delegate rows from THE TATVA Google Spreadsheet
 * (tabs: UNCSW, AIPPM, ALLOTMENTS, DELEGATE_MASTER) into TatvaUser.
 */
export async function syncDelegatesFromSheetPayload(
  records: SheetDelegateInput[],
  actor: { id?: string | null; name: string; role: string } = {
    name: "THE_TATVA_SPREADSHEET_SYNC",
    role: "SYSTEM"
  }
) {
  const committees = await prisma.tatvaCommittee.findMany();
  const commByCode = Object.fromEntries(committees.map((c) => [c.code.toUpperCase(), c]));

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const details: string[] = [];
  const errors: string[] = [];

  for (const item of records) {
    const userCode = String(item.delegateId || "").trim().toUpperCase();
    const fullName = String(item.fullName || "").trim();
    const email = String(item.email || "").trim().toLowerCase();
    const committeeCode = String(item.committeeCode || "").trim().toUpperCase();
    const portfolio = item.portfolio ? String(item.portfolio).trim() : null;
    const mobile = cleanSheetPhone(item.mobile);
    const allotmentStatus = String(item.allotmentStatus || "ALLOTTED").trim().toUpperCase();
    const delegateStatus = String(item.delegateStatus || "ACTIVE").trim().toUpperCase();

    if (!email || !fullName || !userCode) {
      skipped++;
      continue;
    }

    const committee = commByCode[committeeCode];
    if (!committee) {
      errors.push(`Skipped ${userCode} (${email}): unknown committee "${committeeCode}"`);
      skipped++;
      continue;
    }

    // Only ALLOTTED delegates (or explicitly ACTIVE non-pending) are synced into DEL access
    if (allotmentStatus === "PENDING" || allotmentStatus === "WAITLISTED") {
      skipped++;
      continue;
    }

    const targetStatus =
      allotmentStatus === "CANCELLED" ||
      allotmentStatus === "REVOKED" ||
      delegateStatus === "SUSPENDED"
        ? "SUSPENDED"
        : "ACTIVE";

    // Look up existing by userCode OR email (do NOT overwrite SEC or EB roles!)
    const existing = await prisma.tatvaUser.findFirst({
      where: { OR: [{ userCode }, { email }] }
    });

    if (existing) {
      if (existing.role === "SEC" || existing.role === "EB") {
        // Protect SEC/EB clearance from being downgraded by a delegate sheet row
        skipped++;
        continue;
      }

      // Check if mobile conflicts with another user before assigning
      let safeMobile = existing.mobile;
      if (mobile) {
        const mobileConflict = await prisma.tatvaUser.findFirst({
          where: { mobile, id: { not: existing.id } }
        });
        if (!mobileConflict) safeMobile = mobile;
      }

      await prisma.tatvaUser.update({
        where: { id: existing.id },
        data: {
          userCode,
          fullName,
          email,
          mobile: safeMobile,
          committeeId: committee.id,
          portfolio,
          status: targetStatus,
          isVerified: true
        }
      });

      if (targetStatus === "SUSPENDED") {
        await prisma.tatvaSession.updateMany({
          where: { userId: existing.id, isRevoked: false },
          data: { isRevoked: true }
        });
      }

      updated++;
      details.push(`UPDATED ${userCode}: ${fullName} (${committeeCode} · ${portfolio || "-"})`);
    } else {
      let safeMobile = mobile;
      if (mobile) {
        const mobileConflict = await prisma.tatvaUser.findFirst({ where: { mobile } });
        if (mobileConflict) safeMobile = null;
      }

      await prisma.tatvaUser.create({
        data: {
          userCode,
          fullName,
          email,
          mobile: safeMobile,
          role: "DEL",
          committeeId: committee.id,
          portfolio,
          status: targetStatus,
          isVerified: true
        }
      });

      created++;
      details.push(`CREATED ${userCode}: ${fullName} (${committeeCode} · ${portfolio || "-"})`);
    }
  }

  const nowIso = new Date().toISOString();
  const summary = {
    spreadsheetId: TATVA_SPREADSHEET_ID,
    lastSyncAt: nowIso,
    created,
    updated,
    skipped,
    totalProcessed: records.length,
    errors
  };

  await prisma.tatvaSystemConfig.upsert({
    where: { key: "TATVA_SHEET_LAST_SYNC_AT" },
    update: { value: nowIso },
    create: { key: "TATVA_SHEET_LAST_SYNC_AT", value: nowIso }
  });
  await prisma.tatvaSystemConfig.upsert({
    where: { key: "TATVA_SHEET_LAST_SYNC_SUMMARY" },
    update: { value: JSON.stringify(summary) },
    create: { key: "TATVA_SHEET_LAST_SYNC_SUMMARY", value: JSON.stringify(summary) }
  });

  await logTatvaAudit({
    actorId: actor.id || null,
    actorName: actor.name,
    actorRole: actor.role,
    committeeCode: "ALL",
    action: "SYNC_TATVA_SPREADSHEET",
    targetType: "GoogleSheet",
    targetId: TATVA_SPREADSHEET_ID,
    newValue: `created=${created}, updated=${updated}, skipped=${skipped}`
  });

  return { ...summary, details };
}

/**
 * Fetches delegate data from a Google Apps Script webhook deployed on THE TATVA sheet,
 * or falls back to Google Sheets public CSV export if the sheet is shared publicly.
 */
export async function pullFromTatvaSpreadsheet(): Promise<{
  success: boolean;
  records: SheetDelegateInput[];
  source: string;
  error?: string;
}> {
  const webhookUrl = process.env.TATVA_SHEETS_WEBHOOK_URL || process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const apiKey =
    process.env.TATVA_SHEETS_API_KEY ||
    process.env.GOOGLE_SHEETS_API_KEY ||
    process.env.TVC_API_SECRET_KEY ||
    "tvc_secret_prod_vichaar_council_db_2026_x89a";

  // 1. Try Apps Script webhook first (works even on private Spreadsheets!)
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "get_tatva_delegates",
          spreadsheetId: TATVA_SPREADSHEET_ID,
          apiKey,
          api_secret: apiKey
        })
      });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json && Array.isArray(json.delegates)) {
          return { success: true, records: json.delegates, source: "APPS_SCRIPT_WEBHOOK" };
        }
      }
    } catch (err: any) {
      console.warn("[tatva-sheets-sync] Apps Script pull error:", err?.message);
    }
  }

  // 2. Fallback: Try Google Sheets gviz CSV endpoint (works if sheet is "Anyone with link can view")
  try {
    const records: SheetDelegateInput[] = [];
    for (const committeeCode of ["UNCSW", "AIPPM"]) {
      const csvUrl = `https://docs.google.com/spreadsheets/d/${TATVA_SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(committeeCode)}`;
      const res = await fetch(csvUrl);
      if (res.ok) {
        const text = await res.text();
        if (text && !text.trim().startsWith("<!DOCTYPE") && !text.trim().startsWith("<html")) {
          const rows = parseCsvRows(text);
          if (rows.length > 1) {
            const headers = rows[0].map((h) => h.trim().toLowerCase());
            const idxId = headers.findIndex((h) => h.includes("delegate id"));
            const idxPortfolio = headers.findIndex((h) => h.includes("portfolio"));
            const idxName = headers.findIndex((h) => h.includes("delegate name") || h.includes("full name"));
            const idxPhone = headers.findIndex((h) => h.includes("contact") || h.includes("phone"));
            const idxEmail = headers.findIndex((h) => h.includes("email"));
            const idxStatus = headers.findIndex((h) => h.includes("allotment status") || h.includes("status"));

            for (let r = 1; r < rows.length; r++) {
              const row = rows[r];
              const delegateId = idxId >= 0 ? row[idxId] : "";
              const email = idxEmail >= 0 ? row[idxEmail] : "";
              const fullName = idxName >= 0 ? row[idxName] : "";
              if (!delegateId || !email || !fullName) continue;
              records.push({
                delegateId,
                fullName,
                email,
                mobile: idxPhone >= 0 ? row[idxPhone] : null,
                committeeCode,
                portfolio: idxPortfolio >= 0 ? row[idxPortfolio] : null,
                allotmentStatus: idxStatus >= 0 ? row[idxStatus] : "ALLOTTED"
              });
            }
          }
        }
      }
    }

    if (records.length > 0) {
      return { success: true, records, source: "PUBLIC_GVIZ_CSV" };
    }
  } catch (err: any) {
    console.warn("[tatva-sheets-sync] gviz CSV pull error:", err?.message);
  }

  return {
    success: false,
    records: [],
    source: "NONE",
    error:
      "THE TATVA spreadsheet is private (Shared: false) and the Apps Script endpoint did not return `delegates`. Install the Tatva Apps Script trigger inside THE TATVA Google Sheet or use Push/Upload Sync."
  };
}

/**
 * Pushes active portal delegates, statuses, and chit stats back to THE TATVA Google Sheet webhook.
 */
export async function pushPortalDelegatesToTatvaSheet() {
  const webhookUrl = process.env.TATVA_SHEETS_WEBHOOK_URL || process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const apiKey =
    process.env.TATVA_SHEETS_API_KEY ||
    process.env.GOOGLE_SHEETS_API_KEY ||
    process.env.TVC_API_SECRET_KEY ||
    "tvc_secret_prod_vichaar_council_db_2026_x89a";

  const [delegates, chitsCountByDelegate] = await Promise.all([
    prisma.tatvaUser.findMany({
      where: { role: "DEL" },
      include: { committee: { select: { code: true } } },
      orderBy: { userCode: "asc" }
    }),
    prisma.tatvaChit.groupBy({
      by: ["senderId"],
      _count: { _all: true }
    })
  ]);

  const chitCountMap = Object.fromEntries(chitsCountByDelegate.map((c) => [c.senderId, c._count._all]));

  const payloadDelegates = delegates.map((d) => ({
    delegateId: d.userCode,
    fullName: d.fullName,
    email: d.email,
    mobile: d.mobile || "",
    committeeCode: d.committee?.code || "",
    portfolio: d.portfolio || "",
    status: d.status,
    lastLoginAt: d.lastLoginAt?.toISOString() || "",
    submittedChits: chitCountMap[d.id] || 0
  }));

  if (!webhookUrl) {
    return {
      success: false,
      error: "No webhook URL configured (TATVA_SHEETS_WEBHOOK_URL / GOOGLE_SHEETS_WEBHOOK_URL).",
      delegatesCount: payloadDelegates.length
    };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "tatva_push_portal_delegates",
        spreadsheetId: TATVA_SPREADSHEET_ID,
        apiKey,
        api_secret: apiKey,
        delegates: payloadDelegates,
        syncedAt: new Date().toISOString()
      })
    });
    const json = await res.json().catch(() => null);
    return { success: res.ok, response: json, delegatesCount: payloadDelegates.length };
  } catch (err: any) {
    return { success: false, error: err?.message, delegatesCount: payloadDelegates.length };
  }
}
