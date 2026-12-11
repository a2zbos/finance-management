import { signOut } from "@/auth";
import { markBillPaid, upcomingBills } from "@/domain/bills";
import { dueBills, reminderPopup, snoozeBill } from "@/domain/reminders";
import { ReminderPopup } from "./reminder-popup";
import { revalidatePath } from "next/cache";
import { unassigned } from "@/domain/allocation";
import { accountBalances, envelopeBalances, monthSpending } from "@/domain/spending";
import { listAccounts } from "@/domain/accounts";
import { listEnvelopes } from "@/domain/envelopes";
import { istDate } from "@/lib/dates";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

export default async function Dashboard() {
  const userId = await requireUser();
  const today = istDate(new Date());
  const [accounts, envelopes, accBal, envBal, spent, left, due, popup, upcoming] = await Promise.all([
    listAccounts(userId),
    listEnvelopes(userId),
    accountBalances(userId),
    envelopeBalances(userId),
    monthSpending(userId, today),
    unassigned(userId),
    dueBills(userId, today),
    reminderPopup(userId, today),
    upcomingBills(userId),
  ]);

  async function payBill(billId: string, occurrence: number, amountText: string) {
    "use server";
    await markBillPaid(await requireUser(), {
      billId,
      occurrence,
      paidOn: istDate(new Date()),
      amount: rupeesToPaise(amountText),
    });
    revalidatePath("/");
  }
  async function snooze(billId: string) {
    "use server";
    await snoozeBill(await requireUser(), billId, istDate(new Date()));
    revalidatePath("/");
  }
  return (
    <>
      <ReminderPopup
        bills={popup.map((b) => ({
          billId: b.billId,
          occurrence: b.occurrence,
          name: b.name,
          amountText: (b.amount / 100).toFixed(2),
          date: b.date,
          daysUntilDue: b.daysUntilDue,
        }))}
        pay={payBill}
        snooze={snooze}
      />
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <a href="/bills" className="text-sm underline" aria-label={`${due.length} bills due`}>
          🔔 {due.length}
        </a>
      </div>
      <p className="mt-4 space-x-4 text-stone-600">
        <a className="underline" href="/accounts">Accounts</a>
        <a className="underline" href="/envelopes">Envelopes</a>
        <a className="underline" href="/allocate">Income &amp; allocation</a>
        <a className="underline" href="/bills">Bills</a>
        <a className="underline" href="/expenses">Expenses</a>
        <a className="underline" href="/import">Import CSV</a>
        <a className="underline" href="/rules">Rules</a>
        <a className="underline" href="/goals">Goals</a>
        <a className="underline" href="/subscriptions">Subscriptions</a>
        <a className="underline" href="/insights">Insights</a>
        <a className="underline" href="/data">Your data</a>
      </p>
      <p className="mt-4">Spent this month: {formatRupees(spent)}</p>
      <p>Unassigned: {formatRupees(left)}</p>
      <h2 className="mt-6 font-semibold">Upcoming bills</h2>
      <ul>
        {upcoming.slice(0, 5).map((b) => (
          <li key={b.billId} className={b.date < today ? "text-red-700" : undefined}>
            {b.date} · {b.name} · {formatRupees(b.amount)}
          </li>
        ))}
        {upcoming.length === 0 && <li className="text-stone-600">No bills yet.</li>}
      </ul>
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
