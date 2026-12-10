import { revalidatePath } from "next/cache";
import { listAccounts } from "@/domain/accounts";
import { listEnvelopes } from "@/domain/envelopes";
import {
  deleteExpense, deleteTransfer, editExpense, listExpenses, listTransfers, recordExpense, recordTransfer,
} from "@/domain/spending";
import { istDate } from "@/lib/dates";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

export default async function ExpensesPage() {
  const userId = await requireUser();
  const [accounts, envelopes, expenses, transfers] = await Promise.all([
    listAccounts(userId),
    listEnvelopes(userId),
    listExpenses(userId),
    listTransfers(userId),
  ]);
  const today = istDate(new Date());
  const accName = (id: string) => accounts.find((a) => a.id === id)?.name;
  const envName = (id: string) => envelopes.find((e) => e.id === id)?.name;

  async function addExpense(fd: FormData) {
    "use server";
    await recordExpense(await requireUser(), {
      accountId: String(fd.get("accountId")),
      envelopeId: String(fd.get("envelopeId")),
      amount: rupeesToPaise(String(fd.get("amount"))),
      date: String(fd.get("date")),
      note: String(fd.get("note") ?? ""),
    });
    revalidatePath("/expenses");
  }
  async function addTransfer(fd: FormData) {
    "use server";
    await recordTransfer(await requireUser(), {
      fromAccountId: String(fd.get("fromAccountId")),
      toAccountId: String(fd.get("toAccountId")),
      amount: rupeesToPaise(String(fd.get("amount"))),
      date: String(fd.get("date")),
    });
    revalidatePath("/expenses");
  }
  async function edit(fd: FormData) {
    "use server";
    await editExpense(await requireUser(), String(fd.get("id")), {
      accountId: String(fd.get("accountId")),
      envelopeId: String(fd.get("envelopeId")),
      amount: rupeesToPaise(String(fd.get("amount"))),
      date: String(fd.get("date")),
      note: String(fd.get("note") ?? ""),
    });
    revalidatePath("/expenses");
  }
  async function remove(fd: FormData) {
    "use server";
    await deleteExpense(await requireUser(), String(fd.get("id")));
    revalidatePath("/expenses");
  }
  async function removeTransfer(fd: FormData) {
    "use server";
    await deleteTransfer(await requireUser(), String(fd.get("id")));
    revalidatePath("/expenses");
  }

  const accountOptions = accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ));
  const envelopeOptions = envelopes.map((e) => (
    <option key={e.id} value={e.id}>
      {e.name}
    </option>
  ));

  return (
    <>
      <h1 className="text-2xl font-semibold">Expenses</h1>
      <form action={addExpense} className="mt-4 flex flex-wrap gap-2">
        <input name="amount" required placeholder="Amount ₹" inputMode="decimal" className="border px-2 py-1" />
        <input name="date" type="date" required defaultValue={today} className="border px-2 py-1" />
        <select name="accountId" required className="border px-2 py-1" aria-label="Account">
          {accountOptions}
        </select>
        <select name="envelopeId" required className="border px-2 py-1" aria-label="Envelope">
          {envelopeOptions}
        </select>
        <input name="note" placeholder="Note" className="border px-2 py-1" />
        <button className="border px-3 py-1">Add expense</button>
      </form>

      <h2 className="mt-8 text-lg font-semibold">Transfer between accounts</h2>
      <p className="text-sm text-stone-600">Use this to pay a credit-card bill. It is not counted as spending.</p>
      <form action={addTransfer} className="mt-2 flex flex-wrap gap-2">
        <select name="fromAccountId" required className="border px-2 py-1" aria-label="From account">
          {accountOptions}
        </select>
        <select name="toAccountId" required className="border px-2 py-1" aria-label="To account">
          {accountOptions}
        </select>
        <input name="amount" required placeholder="Amount ₹" inputMode="decimal" className="border px-2 py-1" />
        <input name="date" type="date" required defaultValue={today} className="border px-2 py-1" />
        <button className="border px-3 py-1">Transfer</button>
      </form>

      <ul className="mt-8 space-y-2">
        {expenses.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2 text-sm">
            <form action={edit} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={x.id} />
              <input
                name="amount"
                defaultValue={(x.amount / 100).toFixed(2)}
                inputMode="decimal"
                className="w-28 border px-2 py-1"
                aria-label="Amount ₹"
              />
              <input name="date" type="date" defaultValue={x.date} className="border px-2 py-1" aria-label="Date" />
              <select name="accountId" defaultValue={x.accountId} className="border px-2 py-1" aria-label="Account">
                {accountOptions}
              </select>
              <select name="envelopeId" defaultValue={x.envelopeId} className="border px-2 py-1" aria-label="Envelope">
                {envelopeOptions}
              </select>
              <input name="note" defaultValue={x.note ?? ""} className="border px-2 py-1" aria-label="Note" />
              <button className="underline">Save</button>
            </form>
            <form action={remove}>
              <input type="hidden" name="id" value={x.id} />
              <button className="text-red-700 underline">Delete</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-lg font-semibold">Transfers</h2>
      <ul className="mt-2 space-y-1">
        {transfers.map((t) => (
          <li key={t.id} className="flex items-center gap-3 text-sm">
            <span>{t.date}</span>
            <span>{formatRupees(t.amount)}</span>
            <span>
              {accName(t.fromAccountId)} → {accName(t.toAccountId)}
            </span>
            <form action={removeTransfer}>
              <input type="hidden" name="id" value={t.id} />
              <button className="text-red-700 underline">Delete</button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
