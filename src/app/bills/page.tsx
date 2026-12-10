import { revalidatePath } from "next/cache";
import { listAccounts } from "@/domain/accounts";
import {
  createBill, deleteBill, listBills, markBillPaid, setBillPaused, updateBill, upcomingBills, type BillInputType,
} from "@/domain/bills";
import { listEnvelopes } from "@/domain/envelopes";
import { istDate } from "@/lib/dates";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

type Frequency = BillInputType["frequency"];
const FREQUENCIES: [Frequency, string][] = [["WEEKLY", "Weekly"], ["MONTHLY", "Monthly"], ["QUARTERLY", "Quarterly"], ["YEARLY", "Yearly"]];

const optional = (v: FormDataEntryValue | null) => (String(v ?? "").trim() === "" ? null : String(v));

function billFields(fd: FormData): BillInputType {
  const max = optional(fd.get("maxPayments"));
  return {
    name: String(fd.get("name")),
    amount: rupeesToPaise(String(fd.get("amount"))),
    envelopeId: String(fd.get("envelopeId")),
    accountId: String(fd.get("accountId")),
    frequency: String(fd.get("frequency")) as Frequency,
    startDate: String(fd.get("startDate")),
    endDate: optional(fd.get("endDate")),
    maxPayments: max === null ? null : Number(max),
    remindDaysBefore: Number(fd.get("remindDaysBefore") || 3),
  };
}

export default async function BillsPage() {
  const userId = await requireUser();
  const [bills, upcoming, accounts, envelopes] = await Promise.all([
    listBills(userId),
    upcomingBills(userId),
    listAccounts(userId),
    listEnvelopes(userId),
  ]);
  const today = istDate(new Date());

  async function add(fd: FormData) {
    "use server";
    await createBill(await requireUser(), billFields(fd), istDate(new Date()));
    revalidatePath("/bills");
  }
  async function edit(fd: FormData) {
    "use server";
    await updateBill(await requireUser(), String(fd.get("id")), billFields(fd));
    revalidatePath("/bills");
  }
  async function pause(fd: FormData) {
    "use server";
    await setBillPaused(await requireUser(), String(fd.get("id")), fd.get("paused") === "true", istDate(new Date()));
    revalidatePath("/bills");
  }
  async function remove(fd: FormData) {
    "use server";
    await deleteBill(await requireUser(), String(fd.get("id")));
    revalidatePath("/bills");
  }
  async function pay(fd: FormData) {
    "use server";
    await markBillPaid(await requireUser(), {
      billId: String(fd.get("billId")),
      occurrence: Number(fd.get("occurrence")),
      paidOn: istDate(new Date()),
      amount: rupeesToPaise(String(fd.get("amount"))),
    });
    revalidatePath("/bills");
  }

  const fields = (b?: (typeof bills)[number]) => (
    <>
      <input name="name" required defaultValue={b?.name} placeholder="Name" className="border px-2 py-1" aria-label="Name" />
      <input
        name="amount" required defaultValue={b ? (b.amount / 100).toFixed(2) : ""} placeholder="Estimate ₹"
        inputMode="decimal" className="w-28 border px-2 py-1" aria-label="Estimated amount ₹"
      />
      <select name="envelopeId" defaultValue={b?.envelopeId} className="border px-2 py-1" aria-label="Envelope">
        {envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      <select name="accountId" defaultValue={b?.accountId} className="border px-2 py-1" aria-label="Account">
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <select name="frequency" defaultValue={b?.frequency} className="border px-2 py-1" aria-label="Frequency">
        {FREQUENCIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <input
        name="startDate" type="date" required defaultValue={b ? b.startDate.toISOString().slice(0, 10) : today}
        className="border px-2 py-1" aria-label="First due date"
      />
      <input
        name="endDate" type="date" defaultValue={b?.endDate ? b.endDate.toISOString().slice(0, 10) : ""}
        className="border px-2 py-1" aria-label="End date (optional)"
      />
      <input
        name="maxPayments" type="number" min={1} defaultValue={b?.maxPayments ?? ""} placeholder="No. of payments"
        className="w-32 border px-2 py-1" aria-label="Number of payments (optional)"
      />
      <input
        name="remindDaysBefore" type="number" min={0} max={60} defaultValue={b?.remindDaysBefore ?? 3}
        className="w-20 border px-2 py-1" aria-label="Remind days before"
      />
    </>
  );

  return (
    <>
      <h1 className="text-2xl font-semibold">Bills</h1>

      <h2 className="mt-6 text-lg font-semibold">Next due</h2>
      <ul className="mt-2 space-y-2">
        {upcoming.map((u) => (
          <li key={u.billId} className={`flex flex-wrap items-center gap-2 text-sm ${u.date < today ? "text-red-700" : ""}`}>
            <span>{u.date}</span>
            <span>{u.name}</span>
            <form action={pay} className="flex gap-2">
              <input type="hidden" name="billId" value={u.billId} />
              <input type="hidden" name="occurrence" value={u.occurrence} />
              <input
                name="amount" defaultValue={(u.amount / 100).toFixed(2)} inputMode="decimal"
                className="w-28 border px-2 py-1" aria-label="Amount paid ₹"
              />
              <button className="underline">Mark paid</button>
            </form>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-lg font-semibold">Add a bill</h2>
      <form action={add} className="mt-2 flex flex-wrap gap-2">
        {fields()}
        <button className="border px-3 py-1">Add bill</button>
      </form>

      <h2 className="mt-8 text-lg font-semibold">All bills</h2>
      <ul className="mt-2 space-y-3">
        {bills.map((b) => (
          <li key={b.id} className="text-sm">
            <form action={edit} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={b.id} />
              {fields(b)}
              <button className="underline">Save</button>
              <span className="text-stone-600">{formatRupees(b.amount)}{b.paused ? " · paused" : ""}</span>
            </form>
            <div className="mt-1 flex gap-3">
              <form action={pause}>
                <input type="hidden" name="id" value={b.id} />
                <input type="hidden" name="paused" value={String(!b.paused)} />
                <button className="underline">{b.paused ? "Resume" : "Pause"}</button>
              </form>
              <form action={remove}>
                <input type="hidden" name="id" value={b.id} />
                <button className="text-red-700 underline">Delete</button>
              </form>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
