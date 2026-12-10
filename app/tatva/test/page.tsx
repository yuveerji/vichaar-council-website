import { redirect } from "next/navigation";
import { getCurrentTatvaUser } from "@/lib/tatva-auth";
import { ensureTatvaSeeded } from "@/lib/tatva-seed";
import TatvaTestStandaloneClient from "@/components/tatva/TatvaTestStandaloneClient";

export const dynamic = "force-dynamic";

export default async function TatvaTestPortalPage() {
  await ensureTatvaSeeded();
  const user = await getCurrentTatvaUser();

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
