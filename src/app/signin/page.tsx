import { signIn } from "@/auth";

export default function SignIn() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Finance Management</h1>
      <p className="mt-2 text-stone-600">Invite-only. Sign in with the Google account you were invited with.</p>
      <form
        className="mt-6"
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: "/" });
        }}
      >
        <button className="w-full rounded-lg bg-emerald-700 px-4 py-3 font-medium text-white">
          Continue with Google
        </button>
      </form>
    </>
  );
}
