export default function NotInvited() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Not invited</h1>
      <p className="mt-2 text-stone-600">
        This Google account isn&apos;t on the invite list. Ask the owner to add your email, then try again.
      </p>
      <a href="/signin" className="mt-6 inline-block text-sm underline">
        Back to sign in
      </a>
    </>
  );
}
