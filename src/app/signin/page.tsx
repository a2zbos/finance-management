import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";

const field = "mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2";

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-semibold">Finance Management</h1>
      <p className="mt-2 text-stone-600">Invite-only. Sign in with the email you were invited with.</p>
      {error && <p className="mt-4 text-sm text-red-700">Wrong email or password.</p>}
      <form
        className="mt-6 space-y-4"
        action={async (fd: FormData) => {
          "use server";
          try {
            await signIn("credentials", {
              email: fd.get("email"),
              password: fd.get("password"),
              redirectTo: "/",
            });
          } catch (e) {
            if (e instanceof AuthError) redirect("/signin?error=1");
            throw e;
          }
        }}
      >
        <label className="block text-sm">
          Email
          <input name="email" type="email" required autoComplete="email" className={field} />
        </label>
        <label className="block text-sm">
          Password
          <input name="password" type="password" required autoComplete="current-password" className={field} />
        </label>
        <button className="w-full rounded-lg bg-emerald-700 px-4 py-3 font-medium text-white">Sign in</button>
      </form>
      <a href="/register" className="mt-6 inline-block text-sm underline">
        First time? Create your account
      </a>
    </>
  );
}
