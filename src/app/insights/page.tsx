import { isMonth, monthlyInsights } from "@/domain/insights";
import { istDate } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { requireUser } from "@/lib/session";

const label = (m: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const pct = (p: number | null) => (p === null ? "—" : `${p > 0 ? "+" : ""}${Math.round(p * 100)}%`);

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const userId = await requireUser();
  const current = istDate(new Date()).slice(0, 7);
  const asked = (await searchParams).month;
  const month = asked && isMonth(asked) ? asked : current;
  const r = await monthlyInsights(userId, month);

  return (
    <>
      <h1>Insights: {label(month)}</h1>
      {asked && !isMonth(asked) && <p className="mt-2 text-sm text-red-700">&ldquo;{asked}&rdquo; isn&apos;t a month (use YYYY-MM), so this month is shown.</p>}
      <p className="mt-2 space-x-4 text-sm">
        <a className="underline" href={`/insights?month=${r.previousMonth}`}>← {label(r.previousMonth)}</a>
        {month < current && <a className="underline" href={`/insights?month=${r.nextMonth}`}>{label(r.nextMonth)} →</a>}
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="tile bg-mint text-ink">
          <p className="tile-label">Income</p>
          <p className="tile-value">{formatRupees(r.income)}</p>
        </div>
        <div className="tile bg-sun text-ink">
          <p className="tile-label">Spent</p>
          <p className="tile-value">{formatRupees(r.expenses)}</p>
        </div>
        <div className="tile bg-brand text-white">
          <p className="tile-label">Savings rate</p>
          <p className="tile-value">{r.savingsRate === null ? "n/a" : `${Math.round(r.savingsRate * 100)}%`}</p>
          {r.savingsRate === null && <p className="mt-1 text-sm opacity-85">not available (no income)</p>}
        </div>
      </div>

      <h2 className="mt-6">Spending by envelope (vs {label(r.previousMonth)})</h2>
      {r.perEnvelope.length === 0 ? (
        <p className="text-stone-600">No spending in this month or the one before.</p>
      ) : (
        <table className="mt-2 text-sm">
          <thead>
            <tr className="text-left text-stone-600">
              <th className="pr-4">Envelope</th><th className="pr-4">This month</th><th className="pr-4">Last month</th><th className="pr-4">Change</th><th>%</th>
            </tr>
          </thead>
          <tbody>
            {r.perEnvelope.map((e) => (
              <tr key={e.envelopeId}>
                <td className="pr-4">{e.name}</td>
                <td className="pr-4">{formatRupees(e.spent)}</td>
                <td className="pr-4">{formatRupees(e.previous)}</td>
                <td className="pr-4">
                  <span className={`chip ${e.change > 0 ? "chip-neg" : e.change < 0 ? "chip-pos" : "chip-date"}`}>
                    {e.change > 0 ? "+" : ""}{formatRupees(e.change)}
                  </span>
                </td>
                <td>{pct(e.changePct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="mt-6">Top expenses</h2>
      <ol className="mt-2 space-y-2 text-sm">
        {r.topExpenses.map((e) => (
          <li key={e.id} className="flex items-center gap-3">
            <span className="chip chip-date">{e.date}</span>
            <span className="flex-1">{e.envelopeName}{e.note ? ` · ${e.note}` : ""}</span>
            <span className="font-bold">{formatRupees(e.amount)}</span>
          </li>
        ))}
      </ol>

      <h2 className="mt-6">Over budget at month end</h2>
      {r.overBudget.length === 0 ? (
        <p className="text-sm text-stone-600">No envelope went negative.</p>
      ) : (
        <ul className="mt-2 space-y-2 text-sm">
          {r.overBudget.map((e) => <li key={e.envelopeId} className="flex items-center justify-between"><span className="font-semibold">{e.name}</span><span className="chip chip-neg">{formatRupees(e.balance)}</span></li>)}
        </ul>
      )}
    </>
  );
}
