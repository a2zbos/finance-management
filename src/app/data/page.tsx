import { redirect } from "next/navigation";
import { signOut } from "@/auth";
import { deleteAccount } from "@/domain/dataRights";
import { requireUser } from "@/lib/session";

export default async function Data({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireUser();
  const { error } = await searchParams;

  async function remove(fd: FormData) {
    "use server";
    const id = await requireUser();
    try {
      await deleteAccount(id, String(fd.get("email") ?? ""));
    } catch (e) {
      if (e instanceof Error && e.message === "CONFIRMATION_MISMATCH") redirect("/data?error=mismatch");
      if (e instanceof Error && e.message === "NOT_FOUND") redirect("/signin"); // already deleted
      throw e;
    }
    await signOut({ redirectTo: "/signin" });
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Your data</h1>
      <p className="mt-2 text-stone-600">
        Read the <a className="underline" href="/privacy">privacy policy</a>.
      </p>

      <h2 className="mt-6 font-semibold">Download</h2>
      <p className="mt-1 text-stone-600">A zip of CSV files with everything you have entered.</p>
      <a href="/api/export" className="mt-2 inline-block border px-3 py-1">Download my data</a>

      <h2 className="mt-8 font-semibold text-red-700">Delete my account</h2>
      <p className="mt-1 text-stone-600">
        This permanently deletes your account and all your records. It cannot be undone. Type your
        email to confirm.
      </p>
      {error === "mismatch" && (
        <p role="alert" className="mt-2 text-sm text-red-700">That doesn&apos;t match your email. Nothing was deleted.</p>
      )}
      <form action={remove} className="mt-2 flex gap-2">
        <input name="email" type="email" required autoComplete="off" placeholder="Your email" className="border px-2 py-1" aria-label="Type your email to confirm" />
        <button className="border border-red-700 px-3 py-1 text-red-700">Delete everything</button>
      </form>
    </>
  );
}
