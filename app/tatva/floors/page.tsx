import { redirect } from "next/navigation";
import { getCurrentTatvaUser } from "@/lib/tatva-auth";
import { ensureTatvaSeeded } from "@/lib/tatva-seed";

export const dynamic = "force-dynamic";

/**
 * Direct route `/tatva/floors` — routes authenticated users directly to
 * their role-appropriate Chit Floor view.
 */
export default async function TatvaFloorsRedirectPage() {
  await ensureTatvaSeeded();
  const user = await getCurrentTatvaUser();

  if (!user) {
    redirect("/tatva/login");
  }

  if (user.role === "SEC") {
    redirect("/tatva/sec?tab=floors");
  }
  if (user.role === "EB") {
    redirect("/tatva/eb?tab=floors");
  }
  redirect("/tatva/del?tab=submit");
}
