import prisma from "@/lib/db";
import { logTatvaAudit } from "@/lib/tatva-auth";

const DEFAULT_FLOORS = [
  {
    name: "Point of Information",
    description: "Submit a request for clarification regarding a statement or matter currently under discussion.",
    instructions: "Address your question concisely to the speaker or Chair. State the specific point requiring clarification."
  },
  {
    name: "Point of Parliamentary Inquiry",
    description: "Inquire about the Rules of Procedure, conference schedule, or committee proceedings.",
    instructions: "Use this floor for procedural questions directed to the Executive Board."
  },
  {
    name: "Point of Order",
    description: "Raise a procedural irregularity or rule violation observed during debate.",
    instructions: "Cite the specific rule or procedural discrepancy clearly and respectfully."
  },
  {
    name: "Right of Reply",
    description: "Request an opportunity to respond to a statement affecting personal or national integrity.",
    instructions: "Specify the delegate or statement that impugned your portfolio's integrity."
  },
  {
    name: "Personal Privilege",
    description: "Communicate urgent personal discomfort, audibility issues, or chamber accessibility needs.",
    instructions: "Briefly state the issue affecting your ability to participate in committee proceedings."
  },
  {
    name: "Motion",
    description: "Propose a formal procedural motion (moderated caucus, unmoderated caucus, voting, adjournment).",
    instructions: "Include motion type, total duration, individual speaker time (if applicable), and topic."
  },
  {
    name: "Request to the Chair",
    description: "Submit a formal request to the Chairperson or Deputy Chairperson regarding floor recognition or agenda.",
    instructions: "Keep requests brief and relevant to the current committee session."
  },
  {
    name: "Technical Assistance",
    description: "Report digital platform, microphone, projection, or connectivity issues.",
    instructions: "Describe your technical issue and seat/table location for prompt assistance."
  },
  {
    name: "General Query",
    description: "Any general committee question that does not require an urgent procedural ruling.",
    instructions: "Provide clear context so the Executive Board can respond efficiently."
  }
];

/**
 * Ensures only structural committees, default Chit Floors, system config,
 * and authorized Secretariat (SEC) bootstrap accounts exist.
 * NO dummy/demo delegates or EB accounts are ever seeded — all delegates
 * come from live synchronization with THE TATVA core spreadsheet.
 */
export async function ensureTatvaSeeded() {
  const uncsw = await prisma.tatvaCommittee.upsert({
    where: { code: "UNCSW" },
    update: {},
    create: {
      code: "UNCSW",
      name: "United Nations Commission on the Status of Women",
      description: "Global intergovernmental body dedicated to gender equality and the empowerment of women.",
      chairpersonName: "Chairperson (UNCSW)",
      deputyChairName: "Deputy Chairperson (UNCSW)",
      directChitEnabled: true,
      directChitPaused: false,
      directChitInstructions: "Use Direct Chits only for requests within your committee."
    }
  });

  const aippm = await prisma.tatvaCommittee.upsert({
    where: { code: "AIPPM" },
    update: {},
    create: {
      code: "AIPPM",
      name: "All India Political Parties Meet",
      description: "National parliamentary forum for deliberation on constitutional, legislative, and policy mandates.",
      chairpersonName: "Chairperson (AIPPM)",
      deputyChairName: "Deputy Chairperson (AIPPM)",
      directChitEnabled: true,
      directChitPaused: false,
      directChitInstructions: "Use Direct Chits only for communication within AIPPM."
    }
  });

  for (const committee of [uncsw, aippm]) {
    const floorCount = await prisma.tatvaChitFloor.count({ where: { committeeId: committee.id } });
    if (floorCount === 0) {
      for (const floor of DEFAULT_FLOORS) {
        await prisma.tatvaChitFloor.create({
          data: {
            committeeId: committee.id,
            name: floor.name,
            description: floor.description,
            instructions: floor.instructions,
            status: "OPEN",
            visibility: "VISIBLE",
            maxLength: 2000,
            isDefault: true
          }
        });
      }
    }
  }

  for (const cfg of [
    { key: "EMERGENCY_LOCKDOWN", value: "false" },
    { key: "EMERGENCY_LOCKDOWN_REASON", value: "" },
    { key: "DRAFTS_ENABLED", value: "true" },
    { key: "TESTING_ENABLED", value: "true" }
  ]) {
    await prisma.tatvaSystemConfig.upsert({
      where: { key: cfg.key },
      update: {},
      create: cfg
    });
  }

  // Only bootstrap real Secretariat (SEC) accounts — never seed dummy EB or DEL data
  const secEmails = [
    { userCode: "TAT-SEC-001", fullName: "Yuveer Chhatwani", email: "yuveerchhatwani18@gmail.com" },
    { userCode: "TAT-SEC-002", fullName: "THE TATVĀ Secretariat", email: "thevichaarcouncil@gmail.com" },
    { userCode: "TAT-SEC-003", fullName: "Yuveer Chhatwani", email: "yuveerji@gmail.com" }
  ];

  for (const s of secEmails) {
    const existing = await prisma.tatvaUser.findFirst({
      where: { OR: [{ email: s.email }, { userCode: s.userCode }] }
    });
    if (!existing) {
      await prisma.tatvaUser.create({
        data: {
          userCode: s.userCode,
          fullName: s.fullName,
          email: s.email,
          role: "SEC",
          committeeId: null,
          portfolio: "Secretariat",
          ebTier: "CHAIRPERSON",
          status: "ACTIVE",
          isVerified: true
        }
      });
    }
  }
}

/**
 * Automatically evaluates scheduled floor opening/closing timestamps in IST/UTC.
 * Records automatic transitions to TatvaAuditLog.
 */
export async function evaluateScheduledFloors(committeeId?: string) {
  const now = new Date();
  const floors = await prisma.tatvaChitFloor.findMany({
    where: {
      ...(committeeId ? { committeeId } : {}),
      status: { not: "ARCHIVED" },
      secOverride: false,
      OR: [{ scheduledOpenAt: { not: null } }, { scheduledCloseAt: { not: null } }]
    },
    include: { committee: true }
  });

  for (const floor of floors) {
    let nextStatus: string | null = null;
    let clearOpen = false;
    let clearClose = false;

    if (floor.scheduledCloseAt && floor.scheduledCloseAt <= now && floor.status !== "CLOSED") {
      nextStatus = "CLOSED";
      clearClose = true;
    } else if (
      floor.scheduledOpenAt &&
      floor.scheduledOpenAt <= now &&
      (!floor.scheduledCloseAt || floor.scheduledCloseAt > now) &&
      (floor.status === "SCHEDULED" || floor.status === "CLOSED")
    ) {
      nextStatus = "OPEN";
      clearOpen = true;
    }

    if (nextStatus) {
      await prisma.tatvaChitFloor.update({
        where: { id: floor.id },
        data: {
          status: nextStatus,
          lastStatusChangedAt: now,
          ...(clearOpen ? { scheduledOpenAt: null } : {}),
          ...(clearClose ? { scheduledCloseAt: null } : {})
        }
      });

      await logTatvaAudit({
        actorName: "SYSTEM_SCHEDULER",
        actorRole: "SYSTEM",
        committeeCode: floor.committee.code,
        action: `AUTO_FLOOR_${nextStatus}`,
        targetType: "TatvaChitFloor",
        targetId: floor.id,
        previousValue: floor.status,
        newValue: nextStatus,
        reason: "Scheduled time reached"
      });
    }
  }
}
