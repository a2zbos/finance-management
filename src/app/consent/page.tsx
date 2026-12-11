import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAllowed } from "@/lib/allowlist";
import { hasConsent, recordConsent } from "@/domain/users";
import { POLICY_VERSION } from "@/lib/policy";

export default async function Consent() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) redirect("/signin");
  if (!isAllowed(session.user.email)) redirect("/not-invited");
  if (await hasConsent(id, POLICY_VERSION)) redirect("/");

  return (
    <div className="auth-card mx-auto mt-4 max-w-md sm:mt-10">
      <h1>Before you start</h1>
      <p className="mt-2 text-stone-600">
        To use this app we store your email, name and the finance records you enter. You can
        download or permanently delete your data at any time. By continuing you consent to this
        processing under India&apos;s DPDP Act. Read the{" "}
        <a className="underline" href="/privacy">privacy policy</a>.
      </p>
      <form
        className="mt-6"
        action={async () => {
          "use server";
          const uid = (await auth())?.user?.id;
          if (!uid) redirect("/signin");
          await recordConsent(uid, POLICY_VERSION, new Date());
          redirect("/");
        }}
      >
        <button className="btn btn-wide">
          I agree and continue
        </button>
      </form>
    </div>
  );
}
