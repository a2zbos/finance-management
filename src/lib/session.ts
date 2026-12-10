import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAllowed } from "@/lib/allowlist";
import { getUserStatus, hasConsent } from "@/domain/users";
import { ensureStarterEnvelopes } from "@/domain/envelopes";
import { POLICY_VERSION } from "@/lib/policy";

/** For pages: signed in + consented, else redirect. Returns the user id. */
export async function requireUser(): Promise<string> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) redirect("/signin");
  const status = await getUserStatus(id);
  if (!status) redirect("/signin"); // e.g. a demo guest that has been purged
  // Re-check each request so removing an email revokes existing sessions. Guests skip the allowlist.
  if (!status.isGuest && !isAllowed(session.user.email)) redirect("/not-invited");
  if (!(await hasConsent(id, POLICY_VERSION))) redirect("/consent");
  await ensureStarterEnvelopes(id);
  return id;
}
