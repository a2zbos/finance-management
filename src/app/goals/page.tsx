import { revalidatePath } from "next/cache";
import { listEnvelopes } from "@/domain/envelopes";
import { clearGoal, listGoals, setGoal } from "@/domain/goals";
import { formatIstDate, istDate } from "@/lib/dates";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

export default async function GoalsPage() {
  const userId = await requireUser();
  const today = istDate(new Date());
  const [goals, envelopes] = await Promise.all([listGoals(userId, today), listEnvelopes(userId)]);

  async function save(fd: FormData) {
    "use server";
    await setGoal(await requireUser(), {
      envelopeId: String(fd.get("envelopeId")),
      targetAmount: rupeesToPaise(String(fd.get("amount"))),
      targetDate: String(fd.get("date")),
    });
    revalidatePath("/goals");
  }
  async function remove(fd: FormData) {
    "use server";
    await clearGoal(await requireUser(), String(fd.get("envelopeId")));
    revalidatePath("/goals");
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Savings goals</h1>
      <p className="text-sm text-stone-600">Give an envelope a target and a date. Setting a goal on an envelope that already has one replaces it.</p>
      <form action={save} className="mt-4 flex flex-wrap gap-2">
        <select name="envelopeId" required className="border px-2 py-1" aria-label="Envelope">
          {envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <input name="amount" required placeholder="Target ₹" inputMode="decimal" className="border px-2 py-1" />
        <input name="date" type="date" required min={today} className="border px-2 py-1" aria-label="Target date" />
        <button className="border px-3 py-1">Set goal</button>
      </form>
      <ul className="mt-6 space-y-4">
        {goals.map((g) => (
          <li key={g.envelopeId}>
            <div className="flex flex-wrap items-baseline gap-2">
              <strong>{g.name}</strong>
              <span className="text-sm">{formatRupees(g.balance)} of {formatRupees(g.target)} by {formatIstDate(g.targetDate)}</span>
              <form action={remove}>
                <input type="hidden" name="envelopeId" value={g.envelopeId} />
                <button className="text-sm text-red-700 underline">Remove goal</button>
              </form>
            </div>
            <progress value={Math.round(g.progress * 100)} max={100} className="mt-1 block w-full max-w-md" aria-label={`${g.name} progress`} />
            <p className={`text-sm ${g.status === "overdue" ? "text-red-700" : "text-stone-600"}`}>
              {g.status === "reached"
                ? "Goal reached 🎉"
                : g.status === "overdue"
                  ? `Past the date: ${formatRupees(g.remaining)} still to go`
                  : `Save ${formatRupees(g.monthlyNeeded)} a month (${g.monthsLeft} month${g.monthsLeft === 1 ? "" : "s"} left)`}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
