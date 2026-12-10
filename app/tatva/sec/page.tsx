import { redirect } from "next/navigation";
import { getCurrentTatvaUser, getDashboardPathForRole } from "@/lib/tatva-auth";
import SecDashboardClient from "@/components/tatva/SecDashboardClient";

export const dynamic = "force-dynamic";

export default async function TatvaSecDashboardPage() {
  const user = await getCurrentTatvaUser();
  if (!user) redirect("/tatva/login");
  if (user.role !== "SEC") redirect(getDashboardPathForRole(user.role));

  return (
    <SecDashboardClient
      initialUser={{
        id: user.id,
        userCode: user.userCode,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        portfolio: user.portfolio
      }}
    />
  );
}
