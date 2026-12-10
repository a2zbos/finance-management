import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { hasConsent } from "@/domain/users";
import { POLICY_VERSION } from "@/lib/policy";

/** For pages: signed in + consented, else redirect. Returns the user id. */
export async function requireUser(): Promise<string> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) redirect("/signin");
  if (!(await hasConsent(id, POLICY_VERSION))) redirect("/consent");
  return id;
}
