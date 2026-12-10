"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { ShieldCheck, Mail, KeyRound, ArrowRight, RotateCw, HelpCircle, ArrowLeft, Lock } from "lucide-react";

export default function TatvaLoginPage() {
  const [step, setStep] = useState<"EMAIL" | "OTP">("EMAIL");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expirySeconds, setExpirySeconds] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [showSecretariatHelp, setShowSecretariatHelp] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const nextParam =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null;
    fetch("/api/tatva/auth/me", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data?.authenticated && data?.user?.role) {
          const role = data.user.role;
          if (nextParam && nextParam.startsWith("/tatva/") && !(nextParam === "/tatva/test" && role === "DEL")) {
            window.location.replace(nextParam);
            return;
          }
          window.location.replace(role === "SEC" ? "/tatva/sec" : role === "EB" ? "/tatva/eb" : "/tatva/del");
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const hasActiveTimer = expirySeconds > 0 || cooldownSeconds > 0;
  useEffect(() => {
    if (!hasActiveTimer) return;
    const timer = setInterval(() => {
      setExpirySeconds((s) => Math.max(0, s - 1));
      setCooldownSeconds((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [hasActiveTimer]);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const handleRequestVerification = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError("");
    const cleaned = email.trim();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError("Please enter a valid registered email address.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/tatva/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: cleaned })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification email could not be sent. Please verify your email or contact Secretariat.");
        if (data.retryAfterSeconds) {
          setCooldownSeconds(data.retryAfterSeconds);
        }
      } else {
        setMaskedEmail(data.maskedEmail);
        setExpirySeconds(data.expiresInSeconds || 300);
        setCooldownSeconds(data.cooldownSeconds || 45);
        setDevOtpHint(data.devOtp || null);
        setStep("OTP");
      }
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const nextParam =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null;
      const res = await fetch("/api/tatva/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: email.trim(),
          otp,
          isTestLogin: nextParam === "/tatva/test"
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Incorrect or expired verification code.");
      } else {
        const nextParam =
          typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null;
        const role = data.user?.role;
        const target =
          nextParam && nextParam.startsWith("/tatva/") && !(nextParam === "/tatva/test" && role === "DEL")
            ? nextParam
            : data.redirectTo || "/tatva/del";
        window.location.assign(target);
      }
    } catch {
      setError("Network error during verification.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070E1A] text-slate-100 flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-6">
        {/* Official THE TATVĀ Header */}
        <div className="text-center space-y-2">
          <div
            style={{ fontFamily: "var(--font-cinzel), Cinzel, serif" }}
            className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#0F1B33] border border-slate-700 text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-200"
          >
            <span>THE TATVĀ · 20 DECEMBER 2026</span>
          </div>
          <h1
            style={{ fontFamily: "var(--font-cinzel), Cinzel, serif" }}
            className="text-3xl sm:text-4xl font-bold tracking-[0.06em] text-white"
          >
            THE CHIT SYSTEM
          </h1>
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-blue-400">
            Secure Committee Communication Portal
          </p>
          <div className="text-[11px] font-mono text-slate-400">
            UNCSW &amp; AIPPM
          </div>
        </div>

        {/* Login Card */}
        <div className="bg-[#0B1526] border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
          {step === "EMAIL" ? (
            <form onSubmit={handleRequestVerification} className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-white">Email Verification Login</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Enter your Secretariat-registered email address to receive a single-use verification code.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-slate-300 mb-2">
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@domain.com"
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 pl-10 pr-4 py-3 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !email.trim()}
                className="w-full py-3 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-mono uppercase tracking-wider font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <span>{loading ? "Sending Verification Email..." : "SEND EMAIL VERIFICATION"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="p-3 rounded-xl bg-[#070E1A] border border-slate-800 flex items-start gap-2.5 text-[11px] text-slate-400">
                <Lock className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
                <span>
                  Only accounts created or approved by THE TATVĀ Secretariat can sign in. Delegate-to-delegate Direct Chits are private from the Executive Board, subject to audited Secretariat oversight.
                </span>
              </div>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-white">Enter Verification Code</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Sent to <span className="text-blue-300 font-mono">{maskedEmail}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep("EMAIL");
                    setOtp("");
                    setError("");
                  }}
                  className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Change Email</span>
                </button>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200">
                  {error}
                </div>
              )}

              {devOtpHint && (
                <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-500/40 text-xs text-blue-200 font-mono">
                  Local Dev Verification Code: <strong>{devOtpHint}</strong>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-mono uppercase tracking-wider text-slate-300">
                    6-Digit Verification Code
                  </label>
                  <span
                    className={`text-xs font-mono ${
                      expirySeconds > 0 ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {expirySeconds > 0 ? `Expires in ${formatTime(expirySeconds)}` : "Code Expired"}
                  </span>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="••••••"
                    className="w-full rounded-xl bg-[#070E1A] border border-slate-700 pl-10 pr-4 py-3 text-lg tracking-[0.4em] font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || otp.length < 6 || expirySeconds === 0}
                className="w-full py-3 rounded-xl bg-[#2E5AA7] hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-mono uppercase tracking-wider font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? "Verifying..." : "VERIFY & CONTINUE"}</span>
              </button>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                <span className="text-slate-500">Did not receive the email?</span>
                <button
                  type="button"
                  disabled={cooldownSeconds > 0 || loading}
                  onClick={() => handleRequestVerification()}
                  className="text-blue-400 hover:text-blue-300 disabled:text-slate-600 font-mono flex items-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>
                    {cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : "Resend Verification"}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Contact Secretariat Option */}
          <div className="pt-4 border-t border-slate-800/80 text-center space-y-2">
            <button
              type="button"
              onClick={() => setShowSecretariatHelp((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-blue-300 transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Contact Secretariat</span>
            </button>
            {showSecretariatHelp && (
              <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300 space-y-1 text-left">
                <div>
                  For registration verification, role assignment, or delivery issues:
                </div>
                <div>
                  Email:{" "}
                  <a href="mailto:thevichaarcouncil@gmail.com" className="text-blue-400 underline">
                    thevichaarcouncil@gmail.com
                  </a>
                </div>
                <div>
                  <Link href="/contact" className="text-blue-400 hover:underline">
                    Open Secretariat Support Desk →
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
