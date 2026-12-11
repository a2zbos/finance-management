import { POLICY_VERSION, PRIVACY_CONTACT_EMAIL } from "@/lib/policy";

export const metadata = { title: "Privacy policy" };

export default function Privacy() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Privacy policy</h1>
      <p className="mt-1 text-sm text-stone-500">Version {POLICY_VERSION}</p>

      <h2 className="mt-6 font-semibold">What we collect</h2>
      <p className="mt-1 text-stone-600">
        Your email and name, and the finance records you enter: accounts, envelopes, income,
        allocations, expenses, transfers and bills. We do not connect to your bank.
      </p>

      <h2 className="mt-6 font-semibold">Why</h2>
      <p className="mt-1 text-stone-600">
        Only to run the app for you: to show your balances and remind you of bills. We do not sell
        or share your data and we do not use it for advertising.
      </p>

      <h2 className="mt-6 font-semibold">Where it is stored</h2>
      <p className="mt-1 text-stone-600">
        In a database hosted in Singapore, and processed by servers that also run in Singapore. Demo accounts and their data are deleted after 24 hours.
      </p>

      <h2 className="mt-6 font-semibold">Your rights</h2>
      <ul className="mt-1 list-disc pl-5 text-stone-600">
        <li>Download all your data as CSV files.</li>
        <li>Permanently delete your account and everything linked to it.</li>
        <li>Withdraw consent by deleting your account.</li>
      </ul>
      <p className="mt-2 text-stone-600">
        Both are on the <a className="underline" href="/data">Your data</a> page when signed in.
      </p>

      <h2 className="mt-6 font-semibold">Complaints and questions</h2>
      <p className="mt-1 text-stone-600">
        Write to <a className="underline" href={`mailto:${PRIVACY_CONTACT_EMAIL}`}>{PRIVACY_CONTACT_EMAIL}</a>.
      </p>
    </>
  );
}
