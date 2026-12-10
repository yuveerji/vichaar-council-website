import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import {
  createTatvaSession,
  findTatvaUserByIdentifier,
  getDashboardPathForRole,
  hashOtp,
  logTatvaAudit
} from "@/lib/tatva-auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const identifier = String(body.identifier || "").trim();
    const otp = String(body.otp || "").trim();

    if (!identifier || !otp) {
      return NextResponse.json(
        { error: "Both identifier and 6-digit OTP are required." },
        { status: 400 }
      );
    }

    const user = await findTatvaUserByIdentifier(identifier);
    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    if (user.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Your account has been suspended by the Secretariat." },
        { status: 403 }
      );
    }

    const now = new Date();
    const challenge = await prisma.tatvaOtpChallenge.findFirst({
      where: {
        userId: user.id,
        usedAt: null
      },
      orderBy: { createdAt: "desc" }
    });

    if (!challenge) {
      return NextResponse.json(
        { error: "No active OTP challenge found. Please request a new OTP." },
        { status: 400 }
      );
    }

    if (challenge.expiresAt <= now) {
      return NextResponse.json(
        { error: "This OTP has expired (5-minute validity). Please request a new OTP." },
        { status: 400 }
      );
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      return NextResponse.json(
        { error: "Maximum incorrect attempts reached. Please request a new OTP." },
        { status: 429 }
      );
    }

    const candidateHash = hashOtp(otp);
    if (candidateHash !== challenge.otpHash) {
      const updated = await prisma.tatvaOtpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } }
      });
      const remaining = Math.max(0, challenge.maxAttempts - updated.attempts);
      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
              : "Invalid OTP. Maximum attempts exceeded. Please request a new OTP."
        },
        { status: 401 }
      );
    }

    // Single-use OTP: invalidate immediately
    await prisma.tatvaOtpChallenge.update({
      where: { id: challenge.id },
      data: { usedAt: now }
    });

    const ip = req.headers.get("x-forwarded-for") || null;
    const ua = req.headers.get("user-agent") || null;
    const isTestLogin = Boolean(body.isTestLogin);
    await createTatvaSession(user.id, ip, ua, isTestLogin);

    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      committeeCode: user.committee?.code || null,
      action: "LOGIN_SUCCESS",
      targetType: "TatvaSession",
      targetId: user.id,
      newValue: `${user.role} dashboard login`
    });

    return NextResponse.json({
      success: true,
      redirectTo: getDashboardPathForRole(user.role),
      user: {
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        committeeCode: user.committee?.code || null,
        portfolio: user.portfolio
      }
    });
  } catch (err: any) {
    console.error("[tatva/verify-otp] Error:", err);
    return NextResponse.json(
      { error: "Verification failed. Please try again." },
      { status: 500 }
    );
  }
}
