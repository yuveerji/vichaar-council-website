import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import {
  findTatvaUserByIdentifier,
  generateNumericOtp,
  hashOtp,
  logTatvaAudit,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_VALIDITY_MINUTES
} from "@/lib/tatva-auth";
import { ensureTatvaSeeded } from "@/lib/tatva-seed";
import { syncTatvaSpreadsheetLive } from "@/lib/tatva-sheets-sync";
import { sendTatvaOtpEmail } from "@/lib/sendEmail";

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(2, local.length - 2))}@${domain}`;
}

export async function POST(req: NextRequest) {
  try {
    await ensureTatvaSeeded();
    await syncTatvaSpreadsheetLive(1000);
    const body = await req.json().catch(() => ({}));
    const identifier = String(body.identifier || "").trim();

    if (!identifier) {
      return NextResponse.json(
        { error: "Please enter your registered email address or mobile number." },
        { status: 400 }
      );
    }

    const user = await findTatvaUserByIdentifier(identifier);
    if (!user) {
      return NextResponse.json(
        {
          error:
            "Account not found in THE TATVĀ sheet or Secretariat registry. Only delegates with an active record in THE TATVĀ sheet or authorized Secretariat/EB accounts can log in."
        },
        { status: 404 }
      );
    }

    if (user.status !== "ACTIVE") {
      return NextResponse.json(
        {
          error:
            "Your account is currently suspended. Please contact the Secretariat for assistance."
        },
        { status: 403 }
      );
    }

    const now = new Date();

    // Check 45-second resend cooldown
    const latestOtp = await prisma.tatvaOtpChallenge.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" }
    });

    if (latestOtp) {
      const elapsedSec = Math.floor((now.getTime() - latestOtp.createdAt.getTime()) / 1000);
      if (elapsedSec < OTP_RESEND_COOLDOWN_SECONDS) {
        const retryAfter = OTP_RESEND_COOLDOWN_SECONDS - elapsedSec;
        return NextResponse.json(
          {
            error: `Please wait ${retryAfter} seconds before requesting another OTP.`,
            retryAfterSeconds: retryAfter
          },
          { status: 429 }
        );
      }
    }

    // Hourly rate limiting (max 10 OTPs per hour per account)
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const recentCount = await prisma.tatvaOtpChallenge.count({
      where: { userId: user.id, createdAt: { gte: oneHourAgo } }
    });
    if (recentCount >= 10) {
      return NextResponse.json(
        { error: "Too many OTP requests. Please wait before trying again or contact Secretariat." },
        { status: 429 }
      );
    }

    const otpCode = generateNumericOtp();
    const otpHash = hashOtp(otpCode);
    const expiresAt = new Date(now.getTime() + OTP_VALIDITY_MINUTES * 60 * 1000);

    // Invalidate any previous unused OTPs for this user
    await prisma.tatvaOtpChallenge.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now }
    });

    await prisma.tatvaOtpChallenge.create({
      data: {
        userId: user.id,
        email: user.email,
        otpHash,
        expiresAt,
        ipAddress: req.headers.get("x-forwarded-for") || null
      }
    });

    const emailResult = await sendTatvaOtpEmail({
      to: user.email,
      fullName: user.fullName,
      otpCode,
      role: user.role,
      committeeCode: user.committee?.code || null
    });

    if (!emailResult.success) {
      console.warn(`[TATVA OTP] Email delivery notice for ${user.email}: ${emailResult.error}`);
    }

    await logTatvaAudit({
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      committeeCode: user.committee?.code || null,
      action: "OTP_REQUESTED",
      targetType: "TatvaUser",
      targetId: user.id,
      newValue: `Sent to ${maskEmail(user.email)}`
    });

    return NextResponse.json({
      success: true,
      maskedEmail: maskEmail(user.email),
      expiresInSeconds: OTP_VALIDITY_MINUTES * 60,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      emailDelivered: emailResult.success,
      // Only expose devHint in local non-production environment when SMTP is not configured
      ...(process.env.NODE_ENV !== "production" && !emailResult.success ? { devOtp: otpCode } : {})
    });
  } catch (err: any) {
    console.error("[tatva/request-otp] Error:", err);
    return NextResponse.json(
      { error: "Unable to process OTP request right now. Please try again." },
      { status: 500 }
    );
  }
}
