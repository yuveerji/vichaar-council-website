import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

function loadSpreadsheetIdFromEnv() {
  if (process.env.TATVA_SPREADSHEET_ID) return process.env.TATVA_SPREADSHEET_ID.trim();
  for (const fn of [".env.local", ".env"]) {
    const p = path.join(process.cwd(), fn);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf-8").split(/\r?\n/)) {
      const m = line.match(/^\s*TATVA_SPREADSHEET_ID\s*=\s*"?([^"\r\n]+)"?\s*$/);
      if (m) return m[1].trim();
    }
  }
  return "";
}

const SPREADSHEET_ID = loadSpreadsheetIdFromEnv();
const TMP_XLSX = path.join(process.cwd(), "tmp_the_tatva_sync.xlsx");

function cleanPhone(raw) {
  if (!raw) return null;
  let str = String(raw).trim();
  if (!str || str === "#ERROR!" || str === "#N/A") return null;
  if (/^\d+(\.\d+)?[eE]\+?\d+$/.test(str)) {
    const n = Number(str);
    if (!isNaN(n) && isFinite(n)) str = Math.round(n).toString();
  } else if (/^\d+\.0$/.test(str)) {
    str = str.slice(0, -2);
  }
  const digits = str.replace(/\D/g, "");
  if (digits.length < 7) return null;
  return digits.length > 10 && digits.startsWith("91") ? digits.slice(-10) : digits;
}

const pyExtract = `
import zipfile, xml.etree.ElementTree as ET, json, sys
path = sys.argv[1]
ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(path) as z:
    ss = [''.join(t.text or '' for t in si.iter('{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t'))
          for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', ns)]
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    rels = {r.attrib['Id']: r.attrib['Target'] for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}

    def read_sheet(sheet_name):
        for s in wb.findall('.//m:sheet', ns):
            if s.attrib['name'] == sheet_name:
                t = rels[s.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']]
                if not t.startswith('xl/'): t = 'xl/' + t.lstrip('/')
                rows = ET.fromstring(z.read(t)).findall('.//m:sheetData/m:row', ns)
                out = []
                for r in rows:
                    row_vals = {}
                    for c in r.findall('m:c', ns):
                        ref = ''.join(ch for ch in c.attrib.get('r', '') if ch.isalpha())
                        ct = c.attrib.get('t', '')
                        v = c.find('m:v', ns)
                        val = (ss[int(v.text)] if ct == 's' else v.text) if v is not None and v.text is not None else ''
                        row_vals[ref] = val.strip()
                    out.append(row_vals)
                return out
        return []

    phones_by_email = {}
    for tab in ['DELEGATE_MASTER', 'Form Responses 4', 'Form Responses 5']:
        rows = read_sheet(tab)
        if len(rows) < 2: continue
        hdr = rows[0]
        col_email = next((k for k, v in hdr.items() if 'email' in v.lower()), None)
        col_phone = next((k for k, v in hdr.items() if 'contact' in v.lower() or 'whatsapp' in v.lower()), None)
        if not col_email or not col_phone: continue
        for r in rows[1:]:
            em = r.get(col_email, '').lower()
            ph = r.get(col_phone, '')
            if em and ph and ph != '#ERROR!':
                phones_by_email[em] = ph

    delegates = []
    for comm in ['UNCSW', 'AIPPM']:
        rows = read_sheet(comm)
        if len(rows) < 2: continue
        hdr = rows[0]
        c_id = next((k for k, v in hdr.items() if 'delegate id' in v.lower()), 'B')
        c_port = next((k for k, v in hdr.items() if 'portfolio' in v.lower()), 'C')
        c_name = next((k for k, v in hdr.items() if 'name' in v.lower()), 'D')
        c_ph = next((k for k, v in hdr.items() if 'contact' in v.lower()), 'E')
        c_em = next((k for k, v in hdr.items() if 'email' in v.lower()), 'F')
        c_inst = next((k for k, v in hdr.items() if 'institution' in v.lower()), 'G')
        c_st = next((k for k, v in hdr.items() if 'allotment status' in v.lower()), 'H')
        for r in rows[1:]:
            did = r.get(c_id, '')
            em = r.get(c_em, '').lower()
            nm = r.get(c_name, '')
            if not did or not em or not nm: continue
            ph = r.get(c_ph, '')
            if not ph or ph == '#ERROR!':
                ph = phones_by_email.get(em, '')
            delegates.append({
                'delegateId': did,
                'portfolio': r.get(c_port, ''),
                'fullName': nm,
                'mobile': ph,
                'email': em,
                'institution': r.get(c_inst, ''),
                'committeeCode': comm,
                'allotmentStatus': r.get(c_st, 'ALLOTTED')
            })
    print(json.dumps(delegates))
`;

async function main() {
  const fileArgIdx = process.argv.indexOf("--file");
  let xlsxPath = fileArgIdx >= 0 ? process.argv[fileArgIdx + 1] : null;
  let shouldCleanup = false;

  if (!xlsxPath) {
    if (!SPREADSHEET_ID) {
      throw new Error("TATVA_SPREADSHEET_ID is not set in .env / .env.local or pass --file <path>.");
    }
    xlsxPath = TMP_XLSX;
    shouldCleanup = true;
    console.log("Exporting latest THE TATVA spreadsheet via gdrive...");
    execFileSync("gdrive", ["readonly", "export", SPREADSHEET_ID, TMP_XLSX, "--format", "xlsx"], {
      stdio: "inherit",
      shell: true
    });
  } else {
    console.log("Reading exported spreadsheet:", xlsxPath);
  }

  const rawJson = execFileSync("python", ["-c", pyExtract, xlsxPath], { encoding: "utf-8" });
  const delegates = JSON.parse(rawJson);
  console.log(`Extracted ${delegates.length} allotted delegates from THE TATVA sheet.`);

  const prisma = new PrismaClient();
  try {
    let committees = await prisma.tatvaCommittee.findMany();
    if (committees.length === 0) {
      await prisma.tatvaCommittee.createMany({
        data: [
          {
            code: "UNCSW",
            name: "United Nations Commission on the Status of Women",
            description: "Global intergovernmental body dedicated to gender equality and the empowerment of women."
          },
          {
            code: "AIPPM",
            name: "All India Political Parties Meet",
            description: "National parliamentary forum for deliberation on constitutional, legislative, and policy mandates."
          }
        ]
      });
      committees = await prisma.tatvaCommittee.findMany();
    }
    const commByCode = Object.fromEntries(committees.map((c) => [c.code.toUpperCase(), c]));
    if (!commByCode.UNCSW || !commByCode.AIPPM) {
      throw new Error("Failed to ensure committees.");
    }

    const DEFAULT_FLOORS = [
      { name: "Point of Information", description: "Submit a request for clarification regarding a statement or matter currently under discussion.", instructions: "Address your question concisely to the speaker or Chair. State the specific point requiring clarification." },
      { name: "Point of Parliamentary Inquiry", description: "Inquire about the Rules of Procedure, conference schedule, or committee proceedings.", instructions: "Use this floor for procedural questions directed to the Executive Board." },
      { name: "Point of Order", description: "Raise a procedural irregularity or rule violation observed during debate.", instructions: "Cite the specific rule or procedural discrepancy clearly and respectfully." },
      { name: "Right of Reply", description: "Request an opportunity to respond to a statement affecting personal or national integrity.", instructions: "Specify the delegate or statement that impugned your portfolio's integrity." },
      { name: "Personal Privilege", description: "Communicate urgent personal discomfort, audibility issues, or chamber accessibility needs.", instructions: "Briefly state the issue affecting your ability to participate in committee proceedings." },
      { name: "Motion", description: "Propose a formal procedural motion (moderated caucus, unmoderated caucus, voting, adjournment).", instructions: "Include motion type, total duration, individual speaker time (if applicable), and topic." },
      { name: "Request to the Chair", description: "Submit a formal request to the Chairperson or Deputy Chairperson regarding floor recognition or agenda.", instructions: "Keep requests brief and relevant to the current committee session." },
      { name: "Technical Assistance", description: "Report digital platform, microphone, projection, or connectivity issues.", instructions: "Describe your technical issue and seat/table location for prompt assistance." },
      { name: "General Query", description: "Any general committee question that does not require an urgent procedural ruling.", instructions: "Provide clear context so the Executive Board can respond efficiently." }
    ];

    for (const c of [commByCode.UNCSW, commByCode.AIPPM]) {
      const cnt = await prisma.tatvaChitFloor.count({ where: { committeeId: c.id } });
      if (cnt === 0) {
        for (const f of DEFAULT_FLOORS) {
          await prisma.tatvaChitFloor.create({
            data: { committeeId: c.id, ...f, status: "OPEN", visibility: "VISIBLE", maxLength: 2000, isDefault: true }
          });
        }
      }
    }

    const baselineAccounts = [
      { userCode: "TAT-SEC-001", fullName: "Yuveer Chhatwani", email: "yuveerchhatwani18@gmail.com", mobile: "9116502522", role: "SEC", committeeId: null, portfolio: "Secretary-General", ebTier: "CHAIRPERSON" },
      { userCode: "TAT-SEC-002", fullName: "THE TATVĀ Secretariat", email: "thevichaarcouncil@gmail.com", mobile: "9000000001", role: "SEC", committeeId: null, portfolio: "Secretariat Command", ebTier: "CHAIRPERSON" },
      { userCode: "TAT-SEC-003", fullName: "Yuveer Chhatwani (Founder)", email: "yuveerji@gmail.com", mobile: "9116956569", role: "SEC", committeeId: null, portfolio: "Founder · Secretariat", ebTier: "CHAIRPERSON" },
      { userCode: "TAT-EB-UNCSW-01", fullName: "Ananya Sharma", email: "eb.uncsw@thevichaarcouncil.in", mobile: "9000000101", role: "EB", committeeId: commByCode.UNCSW.id, portfolio: "Executive Board · UNCSW", ebTitle: "Chairperson", ebTier: "CHAIRPERSON" },
      { userCode: "TAT-EB-UNCSW-02", fullName: "Kabir Malhotra", email: "deputy.uncsw@thevichaarcouncil.in", mobile: "9000000103", role: "EB", committeeId: commByCode.UNCSW.id, portfolio: "Executive Board · UNCSW", ebTitle: "Deputy Chairperson", ebTier: "DEPUTY_CHAIRPERSON" },
      { userCode: "TAT-EB-AIPPM-01", fullName: "Raghavendra Singh", email: "eb.aippm@thevichaarcouncil.in", mobile: "9000000102", role: "EB", committeeId: commByCode.AIPPM.id, portfolio: "Executive Board · AIPPM", ebTitle: "Chairperson", ebTier: "CHAIRPERSON" },
      { userCode: "TAT-EB-AIPPM-02", fullName: "Nandini Joshi", email: "deputy.aippm@thevichaarcouncil.in", mobile: "9000000104", role: "EB", committeeId: commByCode.AIPPM.id, portfolio: "Executive Board · AIPPM", ebTitle: "Deputy Chairperson", ebTier: "DEPUTY_CHAIRPERSON" }
    ];
    for (const u of baselineAccounts) {
      const ex = await prisma.tatvaUser.findFirst({ where: { OR: [{ email: u.email }, { userCode: u.userCode }] } });
      if (!ex) {
        await prisma.tatvaUser.create({ data: { ...u, status: "ACTIVE", isVerified: true } });
      }
    }

    let created = 0;
    let updated = 0;

    for (const d of delegates) {
      const comm = commByCode[d.committeeCode];
      if (!comm) continue;
      const status =
        d.allotmentStatus === "CANCELLED" || d.allotmentStatus === "REVOKED" ? "SUSPENDED" : "ACTIVE";
      const phone = cleanPhone(d.mobile);

      const existing = await prisma.tatvaUser.findFirst({
        where: { OR: [{ userCode: d.delegateId }, { email: d.email }] }
      });

      if (existing) {
        if (existing.role === "SEC" || existing.role === "EB") continue;
        let safeMobile = existing.mobile;
        if (phone) {
          const conflict = await prisma.tatvaUser.findFirst({
            where: { mobile: phone, id: { not: existing.id } }
          });
          if (!conflict) safeMobile = phone;
        }
        await prisma.tatvaUser.update({
          where: { id: existing.id },
          data: {
            userCode: d.delegateId,
            fullName: d.fullName,
            email: d.email,
            mobile: safeMobile,
            committeeId: comm.id,
            portfolio: d.portfolio || null,
            status,
            isVerified: true
          }
        });
        updated++;
      } else {
        let safeMobile = phone;
        if (phone) {
          const conflict = await prisma.tatvaUser.findFirst({ where: { mobile: phone } });
          if (conflict) safeMobile = null;
        }
        await prisma.tatvaUser.create({
          data: {
            userCode: d.delegateId,
            fullName: d.fullName,
            email: d.email,
            mobile: safeMobile,
            role: "DEL",
            committeeId: comm.id,
            portfolio: d.portfolio || null,
            status,
            isVerified: true
          }
        });
        created++;
      }
      console.log(`  Synced: ${d.delegateId} | ${d.fullName} | ${d.committeeCode} | ${d.portfolio} | ${d.email}`);
    }

    const nowIso = new Date().toISOString();
    await prisma.tatvaSystemConfig.upsert({
      where: { key: "TATVA_SHEET_LAST_SYNC_AT" },
      update: { value: nowIso },
      create: { key: "TATVA_SHEET_LAST_SYNC_AT", value: nowIso }
    });
    await prisma.tatvaSystemConfig.upsert({
      where: { key: "TATVA_SHEET_LAST_SYNC_SUMMARY" },
      update: {
        value: JSON.stringify({
          lastSyncAt: nowIso,
          created,
          updated,
          skipped: 0,
          totalProcessed: delegates.length,
          errors: []
        })
      },
      create: {
        key: "TATVA_SHEET_LAST_SYNC_SUMMARY",
        value: JSON.stringify({
          lastSyncAt: nowIso,
          created,
          updated,
          skipped: 0,
          totalProcessed: delegates.length,
          errors: []
        })
      }
    });

    await prisma.tatvaAuditLog.deleteMany({
      where: { action: "SYNC_TATVA_SPREADSHEET" }
    });

    await prisma.tatvaAuditLog.create({
      data: {
        actorName: "GDRIVE_TATVA_SYNC",
        actorRole: "SYSTEM",
        committeeCode: "ALL",
        action: "SYNC_TATVA_SPREADSHEET",
        targetType: "GoogleSheet",
        targetId: "TATVA_CORE_ENV",
        newValue: `created=${created}, updated=${updated}, total=${delegates.length}`
      }
    });

    console.log(`Done! Created: ${created}, Updated: ${updated}`);
    const [totalUsers, totalFloors] = await Promise.all([
      prisma.tatvaUser.count(),
      prisma.tatvaChitFloor.count()
    ]);
    console.log(`DB Totals -> Users: ${totalUsers}, Chit Floors: ${totalFloors}`);
  } finally {
    await prisma.$disconnect();
    if (shouldCleanup && fs.existsSync(TMP_XLSX)) fs.unlinkSync(TMP_XLSX);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
