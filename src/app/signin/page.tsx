import { AuthError, CredentialsSignin } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";

const field = "mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2";

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-semibold">Finance Management</h1>
      <p className="mt-2 text-stone-600">Invite-only. Sign in with the email you were invited with.</p>
      {error === "demo-full" && <p className="mt-4 text-sm text-red-700">Demo full, try later.</p>}
      {error === "1" && <p className="mt-4 text-sm text-red-700">Wrong email or password.</p>}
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
      <form
        className="mt-6"
        action={async () => {
          "use server";
          try {
            await signIn("demo", { redirectTo: "/" });
          } catch (e) {
            if (e instanceof CredentialsSignin && e.code === "demo_full") redirect("/signin?error=demo-full");
            throw e;
          }
        }}
      >
        <button className="w-full rounded-lg border border-emerald-700 px-4 py-3 font-medium text-emerald-800">
          Try demo
        </button>
        <p className="mt-1 text-xs text-stone-600">A private copy with sample data. Deleted after 24 hours.</p>
      </form>
      <a href="/register" className="mt-6 inline-block text-sm underline">
        First time? Create your account
      </a>
    </>
  );
}
