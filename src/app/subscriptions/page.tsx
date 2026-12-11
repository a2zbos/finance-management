import { revalidatePath } from "next/cache";
import { listBills } from "@/domain/bills";
import { listSubscriptions, reviewSubscription, setSubscriptionFlag } from "@/domain/subscriptions";
import { istDate } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import { requireUser } from "@/lib/session";

const PER = { WEEKLY: "week", MONTHLY: "month", QUARTERLY: "quarter", YEARLY: "year" } as const;

export default async function SubscriptionsPage() {
  const userId = await requireUser();
  const today = istDate(new Date());
  const [{ items, yearlyTotal, monthlyTotal }, bills] = await Promise.all([listSubscriptions(userId, today), listBills(userId)]);
  const listed = new Set(items.map((i) => i.billId));
  const others = bills.filter((b) => !listed.has(b.id));

  async function review(fd: FormData) {
    "use server";
    await reviewSubscription(await requireUser(), String(fd.get("billId")), fd.get("answer") === "cancel" ? "cancel" : "keep", istDate(new Date()));
    revalidatePath("/subscriptions");
  }
  async function flag(fd: FormData) {
    "use server";
    await setSubscriptionFlag(await requireUser(), String(fd.get("billId")), fd.get("on") === "true");
    revalidatePath("/subscriptions");
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Subscriptions</h1>
      <p className="mt-1">
        {formatRupees(monthlyTotal)} a month · <strong>{formatRupees(yearlyTotal)} a year</strong>
      </p>
      <ul className="mt-4 space-y-3">
        {items.map((s) => (
          <li key={s.billId} className={s.paused ? "text-stone-500" : undefined}>
            <div>
              <strong>{s.name}</strong> {formatRupees(s.amount)}/{PER[s.frequency]} · {formatRupees(s.monthlyCost)}/month · {formatRupees(s.yearlyCost)}/year
              {s.paused && " · cancelled (bill paused)"}
              {s.flagged && (
                <form action={flag} className="ml-2 inline">
                  <input type="hidden" name="billId" value={s.billId} />
                  <input type="hidden" name="on" value="false" />
                  <button className="text-sm underline">Not a subscription</button>
                </form>
              )}
            </div>
            {s.priceChange && (
              <p className="text-sm text-red-700">
                Price changed: {formatRupees(s.priceChange.from)} → {formatRupees(s.priceChange.to)}
              </p>
            )}
            {s.reviewDue && (
              <form action={review} className="mt-1 flex items-center gap-2 text-sm">
                <input type="hidden" name="billId" value={s.billId} />
                <span>Still using this?</span>
                <button name="answer" value="keep" className="border px-3 py-1">Keep</button>
                <button name="answer" value="cancel" className="border px-3 py-1">Cancel</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="mt-4 text-stone-600">No subscriptions yet. Bills in the Subscriptions envelope appear here.</p>}
      {others.length > 0 && (
        <>
          <h2 className="mt-8 font-semibold">Other bills</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {others.map((b) => (
              <li key={b.id} className="flex items-center gap-2">
                {b.name}
                <form action={flag}>
                  <input type="hidden" name="billId" value={b.id} />
                  <input type="hidden" name="on" value="true" />
                  <button className="underline">Count as subscription</button>
                </form>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
