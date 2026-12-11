import { revalidatePath } from "next/cache";
import { listAccounts } from "@/domain/accounts";
import { allocate, getTemplate, moveMoney, recordIncome, unassigned } from "@/domain/allocation";
import { listEnvelopes } from "@/domain/envelopes";
import { envelopeBalances } from "@/domain/spending";
import { istDate } from "@/lib/dates";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

export default async function AllocatePage() {
  const userId = await requireUser();
  const [accounts, envelopes, template, left, balances] = await Promise.all([
    listAccounts(userId),
    listEnvelopes(userId),
    getTemplate(userId),
    unassigned(userId),
    envelopeBalances(userId),
  ]);
  const today = istDate(new Date());
  const templateAmount = (envelopeId: string) => {
    const p = template.find((t) => t.envelopeId === envelopeId)?.amount;
    return p === undefined ? "" : (p / 100).toFixed(2);
  };

  async function addIncome(fd: FormData) {
    "use server";
    await recordIncome(await requireUser(), {
      accountId: String(fd.get("accountId")),
      amount: rupeesToPaise(String(fd.get("amount"))),
      date: String(fd.get("date")),
      note: String(fd.get("note") ?? ""),
    });
    revalidatePath("/allocate");
  }
  async function split(fd: FormData) {
    "use server";
    const lines = [...fd.entries()]
      .filter(([k, v]) => k.startsWith("env:") && String(v).trim() !== "")
      .map(([k, v]) => ({ envelopeId: k.slice(4), amount: rupeesToPaise(String(v)) }))
      .filter((l) => l.amount > 0);
    await allocate(await requireUser(), {
      date: String(fd.get("date")),
      lines,
      saveAsTemplate: fd.get("saveAsTemplate") === "on",
    });
    revalidatePath("/allocate");
  }
  async function move(fd: FormData) {
    "use server";
    const from = String(fd.get("from"));
    await moveMoney(await requireUser(), {
      fromEnvelopeId: from === "" ? null : from,
      toEnvelopeId: String(fd.get("to")),
      amount: rupeesToPaise(String(fd.get("amount"))),
      date: String(fd.get("date")),
    });
    revalidatePath("/allocate");
  }

  const envelopeOptions = envelopes.map((e) => (
    <option key={e.id} value={e.id}>
      {e.name}
    </option>
  ));

  return (
    <>
      <h1>Income and allocation</h1>
      <p className="mt-2">Unassigned: {formatRupees(left)}</p>

      <h2 className="mt-6">Record income</h2>
      <form action={addIncome} className="mt-2 flex flex-wrap gap-2">
        <input name="amount" required placeholder="Amount ₹" inputMode="decimal" className="field" />
        <input name="date" type="date" required defaultValue={today} className="field" />
        <select name="accountId" required className="field" aria-label="Account">
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <input name="note" placeholder="Note" className="field" />
        <button className="btn">Add income</button>
      </form>

      <h2 className="mt-8">Allocate to envelopes</h2>
      <p className="text-sm text-stone-600">Pre-filled from your saved split. Leave a box empty to skip that envelope.</p>
      <form action={split} className="mt-2 space-y-1">
        <input name="date" type="date" required defaultValue={today} className="field" aria-label="Date" />
        {envelopes.map((e) => (
          <label key={e.id} className="flex items-center gap-2 text-sm">
            <span className="w-32">{e.name}</span>
            <input
              name={`env:${e.id}`}
              defaultValue={templateAmount(e.id)}
              inputMode="decimal"
              placeholder="₹"
              className="field"
            />
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="saveAsTemplate" /> Save this split as my template
        </label>
        <button className="btn">Allocate</button>
      </form>

      <h2 className="mt-8">Move money</h2>
      <form action={move} className="mt-2 flex flex-wrap gap-2">
        <select name="from" className="field" aria-label="From">
          <option value="">Unassigned</option>
          {envelopeOptions}
        </select>
        <select name="to" required className="field" aria-label="To">
          {envelopeOptions}
        </select>
        <input name="amount" required placeholder="Amount ₹" inputMode="decimal" className="field" />
        <input name="date" type="date" required defaultValue={today} className="field" />
        <button className="btn">Move</button>
      </form>

      <ul className="mt-8">
        {envelopes.map((e) => {
          const b = balances.find((x) => x.id === e.id)?.balance ?? 0;
          return (
            <li key={e.id} className={b < 0 ? "text-red-700" : undefined}>
              {e.name}: {formatRupees(b)}
            </li>
          );
        })}
      </ul>
    </>
  );
}
