import { signOut } from "@/auth";
import { requireUser } from "@/lib/session";

export default async function Dashboard() {
  await requireUser();
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="mt-4 space-x-4 text-stone-600">
        <a className="underline" href="/accounts">Accounts</a>
        <a className="underline" href="/envelopes">Envelopes</a>
      </p>
      <form
        className="mt-8"
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/signin" });
        }}
      >
        <button className="text-sm text-stone-600 underline">Sign out</button>
      </form>
    </>
  );
}
