import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentTatvaUser, TATVA_TEST_SESSION_COOKIE } from "@/lib/tatva-auth";
import { ensureTatvaSeeded } from "@/lib/tatva-seed";
import TatvaTestStandaloneClient from "@/components/tatva/TatvaTestStandaloneClient";

export const dynamic = "force-dynamic";

export default async function TatvaTestPortalPage() {
  await ensureTatvaSeeded();
  const cookieStore = await cookies();
  const isTestSession = cookieStore.get(TATVA_TEST_SESSION_COOKIE)?.value === "1";
  const user = await getCurrentTatvaUser();

  // If user is already logged in with a regular email session (not a /tatva/test session),
  // log them out first so /tatva/test always requires a fresh isolated test login.
  if (user && !isTestSession) {
    redirect(`/api/tatva/auth/logout?redirect=${encodeURIComponent("/tatva/login?next=/tatva/test")}`);
  }

  if (!user) {
    redirect("/tatva/login?next=/tatva/test");
  }

  // TEST THE PORTAL is strictly for SEC & EB only
  if (user.role === "DEL") {
    redirect("/tatva/del");
  }

  return (
    <TatvaTestStandaloneClient
      user={{
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        role: user.role as "EB" | "SEC",
        committeeCode: user.committee?.code || null
      }}
    />
  );
}
