"use client";

import React from "react";

const CHIT_STATUS_MAP: Record<string, { label: string; classes: string }> = {
  SUBMITTED: {
    label: "SUBMITTED",
    classes: "bg-amber-950/60 text-amber-300 border-amber-500/30"
  },
  RECEIVED: {
    label: "RECEIVED",
    classes: "bg-amber-950/60 text-amber-300 border-amber-500/30"
  },
  UNDER_REVIEW: {
    label: "UNDER REVIEW",
    classes: "bg-blue-950/60 text-blue-300 border-blue-500/30"
  },
  REPLIED: {
    label: "REPLIED",
    classes: "bg-sky-950/60 text-sky-300 border-sky-500/30"
  },
  FORWARDED_TO_SEC: {
    label: "FORWARDED TO SEC",
    classes: "bg-purple-950/60 text-purple-300 border-purple-500/30"
  },
  UNDER_SEC_REVIEW: {
    label: "UNDER SEC REVIEW",
    classes: "bg-purple-950/60 text-purple-300 border-purple-500/30"
  },
  RESOLVED: {
    label: "RESOLVED",
    classes: "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
  },
  DECLINED: {
    label: "DECLINED",
    classes: "bg-red-950/60 text-red-300 border-red-500/30"
  },
  REOPENED: {
    label: "REOPENED",
    classes: "bg-amber-950/60 text-amber-300 border-amber-500/30"
  }
};

const FLOOR_STATUS_MAP: Record<string, { label: string; classes: string }> = {
  OPEN: {
    label: "OPEN",
    classes: "bg-emerald-950/60 text-emerald-300 border-emerald-500/30"
  },
  CLOSED: {
    label: "CLOSED",
    classes: "bg-red-950/60 text-red-300 border-red-500/30"
  },
  PAUSED: {
    label: "PAUSED",
    classes: "bg-amber-950/60 text-amber-300 border-amber-500/30"
  },
  SCHEDULED: {
    label: "SCHEDULED",
    classes: "bg-blue-950/60 text-blue-300 border-blue-500/30"
  },
  ARCHIVED: {
    label: "ARCHIVED",
    classes: "bg-slate-900 text-slate-400 border-slate-700"
  }
};

export function ChitStatusBadge({ status }: { status: string }) {
  const cfg = CHIT_STATUS_MAP[status] || {
    label: status,
    classes: "bg-slate-900 text-slate-300 border-slate-700"
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase tracking-wider border ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}

export function FloorStatusBadge({ status }: { status: string }) {
  const cfg = FLOOR_STATUS_MAP[status] || {
    label: status,
    classes: "bg-slate-900 text-slate-300 border-slate-700"
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase tracking-wider border ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  if (priority === "URGENT") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-red-950/70 text-red-300 border border-red-500/40">
        URGENT
      </span>
    );
  }
  if (priority === "IMPORTANT") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-amber-950/70 text-amber-300 border border-amber-500/40">
        IMPORTANT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-slate-800/80 text-slate-400 border border-slate-700">
      NORMAL
    </span>
  );
}
