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

export async function ensureTatvaSeeded() {
  const existingCount = await prisma.tatvaCommittee.count();
  if (existingCount > 0) return;

  // 1. Create UNCSW and AIPPM Committees
  const uncsw = await prisma.tatvaCommittee.create({
    data: {
      code: "UNCSW",
      name: "United Nations Commission on the Status of Women",
      description: "Global intergovernmental body dedicated to gender equality and the empowerment of women.",
      chairpersonName: "Chairperson (UNCSW)",
      deputyChairName: "Deputy Chairperson (UNCSW)",
      directChitEnabled: true,
      directChitPaused: false,
      directChitInstructions: "Use Direct Chits only for requests that do not fall under the available Chit Floors."
    }
  });

  const aippm = await prisma.tatvaCommittee.create({
    data: {
      code: "AIPPM",
      name: "All India Political Parties Meet",
      description: "National parliamentary forum for deliberation on constitutional, legislative, and policy mandates.",
      chairpersonName: "Moderator (AIPPM)",
      deputyChairName: "Deputy Moderator (AIPPM)",
      directChitEnabled: true,
      directChitPaused: false,
      directChitInstructions: "Use Direct Chits only for urgent or confidential matters outside predefined Chit Floors."
    }
  });

  // 2. Seed 9 default Chit Floors for both committees
  for (const committee of [uncsw, aippm]) {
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

  // 3. Seed System Configs
  await prisma.tatvaSystemConfig.createMany({
    data: [
      { key: "EMERGENCY_LOCKDOWN", value: "false" },
      { key: "EMERGENCY_LOCKDOWN_REASON", value: "" },
      { key: "DRAFTS_ENABLED", value: "true" },
      { key: "TESTING_ENABLED", value: "true" }
    ]
  });

  // 4. Seed Secretariat, EB, and Delegate accounts
  const secPrimary = await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-SEC-001",
      fullName: "Yuveer Chhatwani",
      email: "yuveerchhatwani18@gmail.com",
      mobile: "9116502522",
      role: "SEC",
      portfolio: "Secretary-General",
      ebTier: "CHAIRPERSON",
      status: "ACTIVE",
      isVerified: true
    }
  });

  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-SEC-002",
      fullName: "THE TATVĀ Secretariat",
      email: "thevichaarcouncil@gmail.com",
      mobile: "9000000001",
      role: "SEC",
      portfolio: "Secretariat Command",
      ebTier: "CHAIRPERSON",
      status: "ACTIVE",
      isVerified: true
    }
  });

  // UNCSW EB & Delegates (2 delegates for Direct Chit testing)
  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-EB-UNCSW-01",
      fullName: "Ananya Sharma",
      email: "eb.uncsw@thevichaarcouncil.in",
      mobile: "9000000101",
      role: "EB",
      committeeId: uncsw.id,
      portfolio: "Executive Board · UNCSW",
      ebTitle: "Chairperson",
      ebTier: "CHAIRPERSON",
      status: "ACTIVE",
      isVerified: true
    }
  });

  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-EB-UNCSW-02",
      fullName: "Kabir Malhotra",
      email: "deputy.uncsw@thevichaarcouncil.in",
      mobile: "9000000103",
      role: "EB",
      committeeId: uncsw.id,
      portfolio: "Executive Board · UNCSW",
      ebTitle: "Deputy Chairperson",
      ebTier: "DEPUTY_CHAIRPERSON",
      status: "ACTIVE",
      isVerified: true
    }
  });

  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-DEL-UNCSW-01",
      fullName: "Riya Verma",
      email: "del.uncsw@thevichaarcouncil.in",
      mobile: "9000000201",
      role: "DEL",
      committeeId: uncsw.id,
      portfolio: "Republic of India",
      status: "ACTIVE",
      isVerified: true
    }
  });

  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-DEL-UNCSW-02",
      fullName: "Meera Kapoor",
      email: "del2.uncsw@thevichaarcouncil.in",
      mobile: "9000000203",
      role: "DEL",
      committeeId: uncsw.id,
      portfolio: "French Republic",
      status: "ACTIVE",
      isVerified: true
    }
  });

  // AIPPM EB & Delegates (2 delegates for Direct Chit testing)
  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-EB-AIPPM-01",
      fullName: "Raghavendra Singh",
      email: "eb.aippm@thevichaarcouncil.in",
      mobile: "9000000102",
      role: "EB",
      committeeId: aippm.id,
      portfolio: "Executive Board · AIPPM",
      ebTitle: "Chairperson",
      ebTier: "CHAIRPERSON",
      status: "ACTIVE",
      isVerified: true
    }
  });

  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-EB-AIPPM-02",
      fullName: "Nandini Joshi",
      email: "deputy.aippm@thevichaarcouncil.in",
      mobile: "9000000104",
      role: "EB",
      committeeId: aippm.id,
      portfolio: "Executive Board · AIPPM",
      ebTitle: "Deputy Chairperson",
      ebTier: "DEPUTY_CHAIRPERSON",
      status: "ACTIVE",
      isVerified: true
    }
  });

  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-DEL-AIPPM-01",
      fullName: "Aarav Mehta",
      email: "del.aippm@thevichaarcouncil.in",
      mobile: "9000000202",
      role: "DEL",
      committeeId: aippm.id,
      portfolio: "Minister of Parliamentary Affairs",
      status: "ACTIVE",
      isVerified: true
    }
  });

  await prisma.tatvaUser.create({
    data: {
      userCode: "TAT-DEL-AIPPM-02",
      fullName: "Vikramaditya Rao",
      email: "del2.aippm@thevichaarcouncil.in",
      mobile: "9000000204",
      role: "DEL",
      committeeId: aippm.id,
      portfolio: "Leader of the Opposition",
      status: "ACTIVE",
      isVerified: true
    }
  });

  // 5. Initial Conference-Wide Welcome Announcement
  await prisma.tatvaAnnouncement.create({
    data: {
      title: "Welcome to THE TATVĀ CHIT SYSTEM (20 December 2026)",
      message:
        "Digital chit submission is now active for UNCSW and AIPPM. Delegates may submit chits through open Chit Floors or Direct Chits when enabled by your Executive Board.",
      priority: "IMPORTANT",
      scope: "CONFERENCE",
      isPinned: true,
      authorId: secPrimary.id,
      authorName: secPrimary.fullName
    }
  });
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
