export default function NotInvited() {
  return (
    <div className="auth-card mx-auto mt-4 max-w-md sm:mt-10">
      <h1>Not invited</h1>
      <p className="mt-2 text-stone-600">
        This email isn&apos;t on the invite list. Ask the owner to add it, then try again.
      </p>
      <a href="/signin" className="mt-6 inline-block text-sm underline">
        Back to sign in
      </a>
    </div>
  );
}
