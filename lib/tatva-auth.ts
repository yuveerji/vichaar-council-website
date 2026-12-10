import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import crypto from "crypto";
import prisma from "@/lib/db";

export const TATVA_SESSION_COOKIE = "tvc_tatva_session";
export const TATVA_TEST_SESSION_COOKIE = "tvc_tatva_test_session";
const AUTH_SECRET = process.env.AUTH_SECRET || "tatva-chit-system-secret-2026-zenvitra";

export const OTP_VALIDITY_MINUTES = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 45;
export const OTP_MAX_ATTEMPTS = 5;
export const SESSION_EXPIRY_HOURS = 12;
export const SESSION_INACTIVITY_MINUTES = 180;

export type TatvaRole = "SEC" | "EB" | "DEL";

export function hashOtp(otp: string): string {
  return crypto.createHmac("sha256", AUTH_SECRET).update(otp.trim()).digest("hex");
}

export function generateNumericOtp(): string {
  return crypto.randomInt(100000, 999999).toString();
}

export function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) {
    return digits.slice(-10);
  }
  return digits;
}

export async function findTatvaUserByIdentifier(rawIdentifier: string) {
  const cleaned = rawIdentifier.trim();
  if (!cleaned) return null;

  if (cleaned.includes("@")) {
    return prisma.tatvaUser.findFirst({
      where: { email: cleaned.toLowerCase() },
      include: { committee: true }
    });
  }

  const digits = normalizeMobile(cleaned);
  if (!digits || digits.length < 7) return null;

  const users = await prisma.tatvaUser.findMany({
    where: { mobile: { not: null } },
    include: { committee: true }
  });

  return (
    users.find((u) => {
      if (!u.mobile) return false;
      const uDigits = normalizeMobile(u.mobile);
      return uDigits === digits || u.mobile.trim() === cleaned;
    }) || null
  );
}

function signSessionToken(sessionId: string, userId: string, expiresAtMs: number): string {
  const payload = `${sessionId}.${userId}.${expiresAtMs}`;
  const signature = crypto.createHmac("sha256", AUTH_SECRET).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

export async function createTatvaSession(
  userId: string,
  ipAddress?: string | null,
  userAgent?: string | null,
  isTestLogin: boolean = false
): Promise<string> {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_EXPIRY_HOURS * 60 * 60 * 1000);
  const token = signSessionToken(sessionId, userId, expiresAt.getTime());

  await prisma.tatvaSession.create({
    data: {
      id: sessionId,
      token,
      userId,
      expiresAt,
      lastActivityAt: new Date(),
      ipAddress: ipAddress || null,
      userAgent: userAgent || null
    }
  });

  await prisma.tatvaUser.update({
    where: { id: userId },
    data: { lastLoginAt: new Date() }
  });

  const cookieStore = await cookies();
  cookieStore.set(TATVA_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Session cookie (no expires) when isTestLogin so closing browser/tab clears it automatically
    ...(isTestLogin ? {} : { expires: expiresAt })
  });

  if (isTestLogin) {
    cookieStore.set(TATVA_TEST_SESSION_COOKIE, "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/"
    });
  } else {
    cookieStore.delete(TATVA_TEST_SESSION_COOKIE);
  }

  return token;
}

export async function clearTatvaSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(TATVA_SESSION_COOKIE);
  cookieStore.delete(TATVA_TEST_SESSION_COOKIE);
}

export async function revokeCurrentTatvaSession() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(TATVA_SESSION_COOKIE)?.value;
    if (token) {
      await prisma.tatvaSession.updateMany({
        where: { token },
        data: { isRevoked: true }
      });
    }
    cookieStore.delete(TATVA_SESSION_COOKIE);
    cookieStore.delete(TATVA_TEST_SESSION_COOKIE);
  } catch (err) {
    console.error("[tatva-auth] Error revoking current session:", err);
  }
}

export async function getCurrentTatvaUser() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(TATVA_SESSION_COOKIE)?.value;
    if (!token) return null;

    const parts = token.split(".");
    if (parts.length !== 4) return null;

    const [sessionId, userId, expiryStr, signature] = parts;
    const expectedSig = crypto
      .createHmac("sha256", AUTH_SECRET)
      .update(`${sessionId}.${userId}.${expiryStr}`)
      .digest("hex");

    if (signature !== expectedSig) return null;

    const expiryMs = Number(expiryStr);
    if (isNaN(expiryMs) || expiryMs <= Date.now()) return null;

    const session = await prisma.tatvaSession.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          include: { committee: true }
        }
      }
    });

    if (session) {
      if (session.isRevoked || session.expiresAt <= new Date()) {
        return null;
      }

      const inactivityCutoff = new Date(Date.now() - SESSION_INACTIVITY_MINUTES * 60 * 1000);
      if (session.lastActivityAt < inactivityCutoff) {
        await prisma.tatvaSession.update({
          where: { id: session.id },
          data: { isRevoked: true }
        });
        return null;
      }

      if (!session.user || session.user.status !== "ACTIVE") {
        return null;
      }

      // Touch lastActivityAt if older than 2 minutes
      if (Date.now() - session.lastActivityAt.getTime() > 2 * 60 * 1000) {
        await prisma.tatvaSession
          .update({
            where: { id: session.id },
            data: { lastActivityAt: new Date() }
          })
          .catch(() => {});
      }

      return session.user;
    }

    // Cross-container serverless fallback (e.g. Vercel /tmp/dev.db):
    // Token signature and expiry are already HMAC-verified above.
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
      let user = await prisma.tatvaUser.findUnique({
        where: { id: userId },
        include: { committee: true }
      });
      if (!user) {
        const [{ ensureTatvaSeeded }, { syncTatvaSpreadsheetLive }] = await Promise.all([
          import("@/lib/tatva-seed"),
          import("@/lib/tatva-sheets-sync")
        ]);
        await ensureTatvaSeeded().catch(() => null);
        await syncTatvaSpreadsheetLive(1000).catch(() => null);
        user = await prisma.tatvaUser.findUnique({
          where: { id: userId },
          include: { committee: true }
        });
      }
      if (!user || user.status !== "ACTIVE") {
        return null;
      }
      await prisma.tatvaSession
        .create({
          data: {
            id: sessionId,
            token,
            userId: user.id,
            expiresAt: new Date(expiryMs),
            lastActivityAt: new Date()
          }
        })
        .catch(() => {});
      return user;
    }

    return null;
  } catch (err) {
    console.error("[tatva-auth] getCurrentTatvaUser error:", err);
    return null;
  }
}

export async function requireTatvaUser(allowedRoles?: TatvaRole[]) {
  const user = await getCurrentTatvaUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Authentication required. Please log in with OTP." }, { status: 401 })
    };
  }

  if (allowedRoles && !allowedRoles.includes(user.role as TatvaRole)) {
    return {
      user: null,
      error: NextResponse.json({ error: "Forbidden: insufficient role clearance." }, { status: 403 })
    };
  }

  return { user, error: null };
}

export function getDashboardPathForRole(role: string): string {
  switch (role) {
    case "SEC":
      return "/tatva/sec";
    case "EB":
      return "/tatva/eb";
    case "DEL":
    default:
      return "/tatva/del";
  }
}

export async function logTatvaAudit(params: {
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  committeeCode?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  previousValue?: string | null;
  newValue?: string | null;
  reason?: string | null;
  isOverride?: boolean;
}) {
  try {
    await prisma.tatvaAuditLog.create({
      data: {
        actorId: params.actorId || null,
        actorName: params.actorName,
        actorRole: params.actorRole,
        committeeCode: params.committeeCode || null,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId || null,
        previousValue: params.previousValue || null,
        newValue: params.newValue || null,
        reason: params.reason || null,
        isOverride: Boolean(params.isOverride)
      }
    });
  } catch (err) {
    console.error("[tatva-audit] Failed to write audit log:", err);
  }
}

export async function isEmergencyLockdownActive(): Promise<{ active: boolean; reason: string }> {
  const [lockCfg, reasonCfg] = await Promise.all([
    prisma.tatvaSystemConfig.findUnique({ where: { key: "EMERGENCY_LOCKDOWN" } }),
    prisma.tatvaSystemConfig.findUnique({ where: { key: "EMERGENCY_LOCKDOWN_REASON" } })
  ]);
  return {
    active: lockCfg?.value === "true",
    reason: reasonCfg?.value || "Conference Secretariat has activated an emergency communication pause."
  };
}

/**
 * EB Tier Permission Checks (Sections 5.2 & 5.4)
 * - Chairperson & Deputy Chairperson can create custom Chit Floors.
 * - Only Chairperson (and SEC) can close or override an EB floor.
 */
export function resolveEbTier(user: { role: string; ebTier?: string | null; ebTitle?: string | null }): "SEC" | "CHAIRPERSON" | "DEPUTY_CHAIRPERSON" | "EB_MEMBER" | "DEL" {
  if (user.role === "SEC") return "SEC";
  if (user.role === "DEL") return "DEL";
  if (user.ebTier === "CHAIRPERSON") return "CHAIRPERSON";
  if (user.ebTier === "DEPUTY_CHAIRPERSON") return "DEPUTY_CHAIRPERSON";
  const title = (user.ebTitle || "").trim().toLowerCase();
  if (title.includes("deputy")) return "DEPUTY_CHAIRPERSON";
  if (title.includes("chair") || title === "moderator") return "CHAIRPERSON";
  return "EB_MEMBER";
}

export function canCreateCustomFloors(user: { role: string; ebTier?: string | null; ebTitle?: string | null }): boolean {
  const tier = resolveEbTier(user);
  return tier === "SEC" || tier === "CHAIRPERSON" || tier === "DEPUTY_CHAIRPERSON";
}

export function canOverrideFloors(user: { role: string; ebTier?: string | null; ebTitle?: string | null }): boolean {
  const tier = resolveEbTier(user);
  return tier === "SEC" || tier === "CHAIRPERSON";
}

/**
 * TEST THE PORTAL — Automatic Deadline & Status Enforcement (Section 13)
 * Closes 19 December 2026 at 12:00 AM IST (2026-12-19T00:00:00+05:30).
 */
export const DEFAULT_TESTING_DEADLINE_ISO = "2026-12-19T00:00:00+05:30";

export async function getTestingPortalStatus() {
  const [enabledCfg, deadlineCfg] = await Promise.all([
    prisma.tatvaSystemConfig.findUnique({ where: { key: "TESTING_ENABLED" } }),
    prisma.tatvaSystemConfig.findUnique({ where: { key: "TESTING_DEADLINE_OVERRIDE" } })
  ]);

  const deadlineIso = deadlineCfg?.value || DEFAULT_TESTING_DEADLINE_ISO;
  const deadlineMs = new Date(deadlineIso).getTime();
  const nowMs = Date.now();
  const isExpired = !isNaN(deadlineMs) && nowMs >= deadlineMs;
  const isManuallyDisabled = enabledCfg?.value === "false";
  const isOpen = !isExpired && !isManuallyDisabled;

  return {
    isOpen,
    isExpired,
    isManuallyDisabled,
    deadlineIso,
    remainingMs: Math.max(0, deadlineMs - nowMs),
    closureTitle: "PORTAL TESTING HAS CLOSED",
    closureMessage: "The testing window has ended. Please contact the Secretariat for assistance."
  };
}
