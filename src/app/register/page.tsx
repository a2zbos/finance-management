import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { MIN_PASSWORD_LENGTH, registerUser } from "@/domain/users";

const field = "mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2";
const messages: Record<string, string> = {
  NOT_INVITED: "That email isn't on the invite list.",
  EMAIL_TAKEN: "An account with that email already exists. Sign in instead.",
  WEAK_PASSWORD: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
};

export default async function Register({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <p className="mt-2 text-stone-600">Only invited emails can register.</p>
      {error && <p className="mt-4 text-sm text-red-700">{messages[error] ?? "Something went wrong."}</p>}
      <form
        className="mt-6 space-y-4"
        action={async (fd: FormData) => {
          "use server";
          const email = String(fd.get("email") ?? "");
          const password = String(fd.get("password") ?? "");
          try {
            await registerUser({ email, name: String(fd.get("name") ?? "") || null, password });
          } catch (e) {
            const code = e instanceof Error ? e.message : "";
            redirect(`/register?error=${code in messages ? code : "UNKNOWN"}`);
          }
          try {
            await signIn("credentials", { email, password, redirectTo: "/" });
          } catch (e) {
            if (e instanceof AuthError) redirect("/signin?error=1");
            throw e;
          }
        }}
      >
        <label className="block text-sm">
          Name
          <input name="name" autoComplete="name" className={field} />
        </label>
        <label className="block text-sm">
          Email
          <input name="email" type="email" required autoComplete="email" className={field} />
        </label>
        <label className="block text-sm">
          Password
          <input name="password" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={field} />
        </label>
        <button className="w-full rounded-lg bg-emerald-700 px-4 py-3 font-medium text-white">Create account</button>
      </form>
    </>
  );
}
