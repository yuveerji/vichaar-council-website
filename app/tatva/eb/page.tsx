import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentTatvaUser, getDashboardPathForRole, TATVA_TEST_SESSION_COOKIE } from "@/lib/tatva-auth";
import EbDashboardClient from "@/components/tatva/EbDashboardClient";

export const dynamic = "force-dynamic";

export default async function TatvaEbDashboardPage() {
  const cookieStore = await cookies();
  if (cookieStore.get(TATVA_TEST_SESSION_COOKIE)?.value === "1") {
    redirect("/api/tatva/auth/logout?redirect=/tatva/login");
  }
  const user = await getCurrentTatvaUser();
  if (!user) redirect("/tatva/login");
  if (user.role !== "EB") redirect(getDashboardPathForRole(user.role));

  return (
    <EbDashboardClient
      initialUser={{
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        portfolio: user.portfolio,
        ebTitle: user.ebTitle,
        ebTier: user.ebTier,
        committee: user.committee
          ? {
              id: user.committee.id,
              code: user.committee.code,
              name: user.committee.name,
              chairpersonName: user.committee.chairpersonName,
              deputyChairName: user.committee.deputyChairName,
              directChitEnabled: user.committee.directChitEnabled,
              directChitPaused: user.committee.directChitPaused,
              directChitInstructions: user.committee.directChitInstructions
            }
          : null
      }}
    />
  );
}
