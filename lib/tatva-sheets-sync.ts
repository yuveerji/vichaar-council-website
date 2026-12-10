import prisma from "@/lib/db";
import { logTatvaAudit } from "@/lib/tatva-auth";

export function getTatvaSpreadsheetId(): string {
  return (process.env.TATVA_SPREADSHEET_ID || "").trim();
}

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
 * (env-configured private source) into TatvaUser.
 */
export async function syncDelegatesFromSheetPayload(
  records: SheetDelegateInput[],
  actor: { id?: string | null; name: string; role: string } = {
    name: "THE_TATVA_SPREADSHEET_SYNC",
    role: "SYSTEM"
  },
  options: { deactivateMissing?: boolean } = {}
) {
  const committees = await prisma.tatvaCommittee.findMany();
  const commByCode = Object.fromEntries(committees.map((c) => [c.code.toUpperCase(), c]));

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const details: string[] = [];
  const errors: string[] = [];
  const seenEmails = new Set<string>();
  const seenCodes = new Set<string>();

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
      errors.push(`Skipped ${userCode}: unknown committee "${committeeCode}"`);
      skipped++;
      continue;
    }

    if (allotmentStatus === "PENDING" || allotmentStatus === "WAITLISTED") {
      skipped++;
      continue;
    }

    seenEmails.add(email);
    seenCodes.add(userCode);

    const targetStatus =
      allotmentStatus === "CANCELLED" ||
      allotmentStatus === "REVOKED" ||
      delegateStatus === "SUSPENDED"
        ? "SUSPENDED"
        : "ACTIVE";

    const existing = await prisma.tatvaUser.findFirst({
      where: { OR: [{ userCode }, { email }] }
    });

    if (existing) {
      if (existing.role === "SEC" || existing.role === "EB") {
        skipped++;
        continue;
      }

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
      details.push(`UPDATED ${userCode}: ${fullName} (${committeeCode})`);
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
      details.push(`CREATED ${userCode}: ${fullName} (${committeeCode})`);
    }
  }

  // Strictly enforce sheet-only delegate login: any DEL not present as active in the full sheet pull is suspended
  if (options.deactivateMissing && records.length > 0) {
    const activeDelegates = await prisma.tatvaUser.findMany({
      where: { role: "DEL", status: "ACTIVE" },
      select: { id: true, email: true, userCode: true, fullName: true }
    });
    for (const del of activeDelegates) {
      const emailMatch = seenEmails.has(del.email.toLowerCase());
      const codeMatch = seenCodes.has(del.userCode.toUpperCase());
      if (!emailMatch && !codeMatch) {
        await prisma.tatvaUser.update({
          where: { id: del.id },
          data: { status: "SUSPENDED" }
        });
        await prisma.tatvaSession.updateMany({
          where: { userId: del.id, isRevoked: false },
          data: { isRevoked: true }
        });
        details.push(`SUSPENDED ${del.userCode}: removed from active sheet`);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const summary = {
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
    targetId: "TATVA_CORE_ENV",
    newValue: `created=${created}, updated=${updated}, skipped=${skipped}`
  });

  return { ...summary, details };
}

/**
 * Fetches delegate data via server-side Apps Script webhook or env-configured Sheet ID.
 * Never exposes sheet ID or URL to client callers.
 */
export async function pullFromTatvaSpreadsheet(): Promise<{
  success: boolean;
  records: SheetDelegateInput[];
  source: string;
  error?: string;
}> {
  const spreadsheetId = getTatvaSpreadsheetId();
  const webhookUrl = process.env.TATVA_SHEETS_WEBHOOK_URL || process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const apiKey =
    process.env.TATVA_SHEETS_API_KEY ||
    process.env.GOOGLE_SHEETS_API_KEY ||
    process.env.TVC_API_SECRET_KEY;

  if (webhookUrl && apiKey) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "get_tatva_delegates",
          ...(spreadsheetId ? { spreadsheetId } : {}),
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

  if (spreadsheetId) {
    try {
      const records: SheetDelegateInput[] = [];
      for (const committeeCode of ["UNCSW", "AIPPM"]) {
        const csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(committeeCode)}`;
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
        return { success: true, records, source: "GVIZ_CSV" };
      }
    } catch (err: any) {
      console.warn("[tatva-sheets-sync] gviz CSV pull error:", err?.message);
    }
  }

  return {
    success: false,
    records: [],
    source: "NONE",
    error:
      "Private spreadsheet sync requires the Apps Script trigger or TATVA_SHEETS_WEBHOOK_URL configured on the server."
  };
}

/**
 * Pushes active portal delegates, statuses, and chit stats back to the private webhook.
 */
export async function pushPortalDelegatesToTatvaSheet() {
  const spreadsheetId = getTatvaSpreadsheetId();
  const webhookUrl = process.env.TATVA_SHEETS_WEBHOOK_URL || process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  const apiKey =
    process.env.TATVA_SHEETS_API_KEY ||
    process.env.GOOGLE_SHEETS_API_KEY ||
    process.env.TVC_API_SECRET_KEY;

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

  if (!webhookUrl || !apiKey) {
    return {
      success: false,
      error: "No webhook URL configured on server.",
      delegatesCount: payloadDelegates.length
    };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "tatva_push_portal_delegates",
        ...(spreadsheetId ? { spreadsheetId } : {}),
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

// ============================================================================
// 1-SECOND LIVE SYNC ENGINE (coalesced across concurrent requests)
// ============================================================================
let lastLiveSyncAttemptMs = 0;
let inFlightLiveSync: Promise<any> | null = null;

export async function syncTatvaSpreadsheetLive(maxAgeMs: number = 1000) {
  const now = Date.now();
  if (inFlightLiveSync) {
    return inFlightLiveSync;
  }
  if (now - lastLiveSyncAttemptMs < maxAgeMs) {
    return { skippedRecent: true };
  }

  lastLiveSyncAttemptMs = now;
  inFlightLiveSync = (async () => {
    try {
      const pull = await Promise.race([
        pullFromTatvaSpreadsheet(),
        new Promise<{ success: false; error: string }>((resolve) =>
          setTimeout(() => resolve({ success: false, error: "Live sync timeout" }), 3500)
        )
      ]);
      if (pull.success && "records" in pull && pull.records.length > 0) {
        return await syncDelegatesFromSheetPayload(
          pull.records,
          {
            name: "LIVE_SHEET_SYNC_1S",
            role: "SYSTEM"
          },
          { deactivateMissing: true }
        );
      }
      return { success: false, error: pull.error };
    } catch (err: any) {
      return { success: false, error: err?.message || "Live sync failed" };
    } finally {
      inFlightLiveSync = null;
    }
  })();

  return inFlightLiveSync;
}
