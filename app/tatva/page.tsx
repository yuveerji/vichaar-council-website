import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  getCurrentTatvaUser,
  getDashboardPathForRole,
  TATVA_TEST_SESSION_COOKIE
} from "@/lib/tatva-auth";
import { ensureTatvaSeeded } from "@/lib/tatva-seed";

export const dynamic = "force-dynamic";

export default async function TatvaRootPage() {
  await ensureTatvaSeeded();
  const cookieStore = await cookies();
  const isTestSession = cookieStore.get(TATVA_TEST_SESSION_COOKIE)?.value === "1";

  // Returning to /tatva from a test login automatically logs out the test session
  if (isTestSession) {
    redirect("/api/tatva/auth/logout?redirect=/tatva/login");
  }

  const user = await getCurrentTatvaUser();

  if (user) {
    redirect(getDashboardPathForRole(user.role));
  }

  redirect("/tatva/login");
}
