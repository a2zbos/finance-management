import { signOut } from "@/auth";
import { markBillPaid, upcomingBills } from "@/domain/bills";
import { dueBills, reminderPopup, snoozeBill } from "@/domain/reminders";
import { ReminderPopup } from "./reminder-popup";
import { revalidatePath } from "next/cache";
import { unassigned } from "@/domain/allocation";
import { accountBalances, envelopeBalances, monthSpending } from "@/domain/spending";
import { listAccounts } from "@/domain/accounts";
import { listEnvelopes } from "@/domain/envelopes";
import { dismissOnboarding, onboardingProgress } from "@/domain/onboarding";
import { istDate } from "@/lib/dates";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

export default async function Dashboard() {
  const userId = await requireUser();
  const today = istDate(new Date());
  const [accounts, envelopes, accBal, envBal, spent, left, due, popup, upcoming, start] = await Promise.all([
    listAccounts(userId),
    listEnvelopes(userId),
    accountBalances(userId),
    envelopeBalances(userId),
    monthSpending(userId, today),
    unassigned(userId),
    dueBills(userId, today),
    reminderPopup(userId, today),
    upcomingBills(userId),
    onboardingProgress(userId),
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
  async function dismissStart() {
    "use server";
    await dismissOnboarding(await requireUser(), new Date());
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
      <h1>Dashboard</h1>
      {start.show && (
        <section aria-label="Get started" className="card mt-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2>Get started</h2>
              <p className="text-sm text-stone-600">Three quick steps and this page fills up.</p>
            </div>
            <form action={dismissStart}>
              <button className="text-sm underline">Dismiss</button>
            </form>
          </div>
          <ol className="mt-3 space-y-2">
            {start.steps.map((st, i) => (
              <li key={st.key} className="flex items-center gap-3">
                <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${st.done ? "bg-mint text-ink" : "bg-brand text-white"}`}>
                  {st.done ? "✓" : i + 1}
                </span>
                <div className="min-w-0">
                  {st.done ? (
                    <span className="text-stone-600 line-through">{st.label}</span>
                  ) : (
                    <a href={st.href} className="underline">{st.label}</a>
                  )}
                  {!st.done && <p className="text-sm text-stone-600">{st.hint}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="tile bg-brand text-white">
          <p className="tile-label">Unassigned</p>
          <p className="tile-value">{formatRupees(left)}</p>
          <p className="mt-1 text-sm opacity-85">still to plan</p>
        </div>
        <div className="tile bg-sun text-ink">
          <p className="tile-label">Spent this month</p>
          <p className="tile-value">{formatRupees(spent)}</p>
          <p className="mt-1 text-sm opacity-85">across all envelopes</p>
        </div>
        <a href="/bills" className="tile bg-tangerine text-white" aria-label={`${due.length} bills due`}>
          <p className="tile-label">Bills due</p>
          <p className="tile-value">🔔 {due.length}</p>
          <p className="mt-1 text-sm opacity-85">{due.length === 0 ? "all clear" : "tap to review"}</p>
        </a>
      </div>

      <h2 className="mt-8">Upcoming bills</h2>
      <ul className="mt-2 space-y-2">
        {upcoming.slice(0, 5).map((b) => (
          <li key={b.billId} className="flex items-center gap-3">
            <span className={`chip ${b.date < today ? "chip-late" : "chip-date"}`}>{b.date}</span>
            <span className="flex-1 font-semibold">{b.name}</span>
            <span className="font-bold">{formatRupees(b.amount)}</span>
          </li>
        ))}
        {upcoming.length === 0 && <li className="text-stone-600">No bills yet.</li>}
      </ul>

      <h2 className="mt-8">Envelopes</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {envelopes.map((e) => {
          const b = envBal.find((x) => x.id === e.id)?.balance ?? 0;
          return (
            <li key={e.id} className="flex items-center justify-between gap-2">
              <span className="font-semibold">{e.name}</span>
              <span className={`chip ${b < 0 ? "chip-neg" : "chip-pos"}`}>{formatRupees(b)}</span>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-8">Accounts</h2>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {accounts.map((a) => {
          const b = accBal.find((x) => x.id === a.id)?.balance ?? 0;
          return (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span className="font-semibold">{a.name}</span>
              <span className={`chip ${b < 0 ? "chip-neg" : "chip-pos"}`}>{formatRupees(b)}</span>
            </li>
          );
        })}
      </ul>
      <form
        className="mt-8"
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/signin" });
        }}
      >
        <button className="text-sm underline">Sign out</button>
      </form>
    </>
  );
}
