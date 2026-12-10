import { redirect } from "next/navigation";
import { getCurrentTatvaUser, getDashboardPathForRole } from "@/lib/tatva-auth";
import DelDashboardClient from "@/components/tatva/DelDashboardClient";

export const dynamic = "force-dynamic";

export default async function TatvaDelDashboardPage() {
  const user = await getCurrentTatvaUser();
  if (!user) redirect("/tatva/login");
  if (user.role !== "DEL") redirect(getDashboardPathForRole(user.role));

  return (
    <DelDashboardClient
      initialUser={{
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
        portfolio: user.portfolio,
        status: user.status,
        createdAt: user.createdAt.toISOString(),
        lastLoginAt: user.lastLoginAt?.toISOString() || null,
        committee: user.committee
          ? {
              id: user.committee.id,
              code: user.committee.code,
              name: user.committee.name,
              description: user.committee.description,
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
