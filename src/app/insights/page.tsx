import { monthlyInsights } from "@/domain/insights";
import { istDate } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { requireUser } from "@/lib/session";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const label = (m: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const next = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
};
const pct = (p: number | null) => (p === null ? "—" : `${p > 0 ? "+" : ""}${Math.round(p * 100)}%`);

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const userId = await requireUser();
  const current = istDate(new Date()).slice(0, 7);
  const asked = (await searchParams).month;
  const month = asked && MONTH.test(asked) ? asked : current;
  const r = await monthlyInsights(userId, month);

  return (
    <>
      <h1 className="text-2xl font-semibold">Insights: {label(month)}</h1>
      <p className="mt-2 space-x-4 text-sm">
        <a className="underline" href={`/insights?month=${r.previousMonth}`}>← {label(r.previousMonth)}</a>
        {month < current && <a className="underline" href={`/insights?month=${next(month)}`}>{label(next(month))} →</a>}
      </p>

      <p className="mt-4">
        Income {formatRupees(r.income)} · Spent {formatRupees(r.expenses)} · Savings rate{" "}
        <strong>{r.savingsRate === null ? "not available (no income)" : `${Math.round(r.savingsRate * 100)}%`}</strong>
      </p>

      <h2 className="mt-6 font-semibold">Spending by envelope (vs {label(r.previousMonth)})</h2>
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
                <td className="pr-4">{e.change > 0 ? "+" : ""}{formatRupees(e.change)}</td>
                <td>{pct(e.changePct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className="mt-6 font-semibold">Top expenses</h2>
      <ol className="mt-2 list-decimal pl-5 text-sm">
        {r.topExpenses.map((e) => (
          <li key={e.id}>{e.date} · {formatRupees(e.amount)} · {e.envelopeName}{e.note ? ` · ${e.note}` : ""}</li>
        ))}
      </ol>

      <h2 className="mt-6 font-semibold">Over budget at month end</h2>
      {r.overBudget.length === 0 ? (
        <p className="text-sm text-stone-600">No envelope went negative.</p>
      ) : (
        <ul className="mt-2 text-sm text-red-700">
          {r.overBudget.map((e) => <li key={e.envelopeId}>{e.name}: {formatRupees(e.balance)}</li>)}
        </ul>
      )}
    </>
  );
}
