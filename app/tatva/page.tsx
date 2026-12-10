import { redirect } from "next/navigation";
import { getCurrentTatvaUser, getDashboardPathForRole } from "@/lib/tatva-auth";
import { ensureTatvaSeeded } from "@/lib/tatva-seed";

export const dynamic = "force-dynamic";

export default async function TatvaRootPage() {
  await ensureTatvaSeeded();
  const user = await getCurrentTatvaUser();

  if (user) {
    redirect(getDashboardPathForRole(user.role));
  }

  redirect("/tatva/login");
}
