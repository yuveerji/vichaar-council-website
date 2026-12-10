import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentTatvaUser, getDashboardPathForRole, TATVA_TEST_SESSION_COOKIE } from "@/lib/tatva-auth";
import SecDashboardClient from "@/components/tatva/SecDashboardClient";

export const dynamic = "force-dynamic";

export default async function TatvaSecDashboardPage() {
  const cookieStore = await cookies();
  if (cookieStore.get(TATVA_TEST_SESSION_COOKIE)?.value === "1") {
    redirect("/api/tatva/auth/logout?redirect=/tatva/login");
  }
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
