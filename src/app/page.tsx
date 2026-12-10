import { signOut } from "@/auth";
import { unassigned } from "@/domain/allocation";
import { accountBalances, envelopeBalances, monthSpending } from "@/domain/spending";
import { listAccounts } from "@/domain/accounts";
import { listEnvelopes } from "@/domain/envelopes";
import { istDate } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { requireUser } from "@/lib/session";

export default async function Dashboard() {
  const userId = await requireUser();
  const [accounts, envelopes, accBal, envBal, spent, left] = await Promise.all([
    listAccounts(userId),
    listEnvelopes(userId),
    accountBalances(userId),
    envelopeBalances(userId),
    monthSpending(userId, istDate(new Date())),
    unassigned(userId),
  ]);
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="mt-4 space-x-4 text-stone-600">
        <a className="underline" href="/accounts">Accounts</a>
        <a className="underline" href="/envelopes">Envelopes</a>
        <a className="underline" href="/allocate">Income &amp; allocation</a>
        <a className="underline" href="/bills">Bills</a>
        <a className="underline" href="/expenses">Expenses</a>
      </p>
      <p className="mt-4">Spent this month: {formatRupees(spent)}</p>
      <p>Unassigned: {formatRupees(left)}</p>
      <h2 className="mt-6 font-semibold">Envelopes</h2>
      <ul>
        {envelopes.map((e) => {
          const b = envBal.find((x) => x.id === e.id)?.balance ?? 0;
          return (
            <li key={e.id} className={b < 0 ? "text-red-700" : undefined}>
              {e.name}: {formatRupees(b)}
            </li>
          );
        })}
      </ul>
      <h2 className="mt-6 font-semibold">Accounts</h2>
      <ul>
        {accounts.map((a) => (
          <li key={a.id}>
            {a.name}: {formatRupees(accBal.find((x) => x.id === a.id)?.balance ?? 0)}
          </li>
        ))}
      </ul>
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
