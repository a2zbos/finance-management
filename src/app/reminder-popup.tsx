"use client";

import { useEffect, useRef, useState } from "react";

export type PopupBill = {
  billId: string;
  occurrence: number;
  name: string;
  amountText: string; // estimate in rupees, e.g. "1000.00"
  date: string;
  daysUntilDue: number;
};

export function ReminderPopup(props: {
  bills: PopupBill[];
  pay: (billId: string, occurrence: number, amountText: string) => Promise<void>;
  snooze: (billId: string) => Promise<void>;
}) {
  // Local copy: the server only sends the pop-up once per day, so later re-renders must not clear it.
  const [bills, setBills] = useState(props.bills);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (bills.length > 0 && !ref.current?.open) ref.current?.showModal();
    if (bills.length === 0) ref.current?.close();
  }, [bills.length]);

  async function run(billId: string, action: () => Promise<void>) {
    setError("");
    try {
      await action();
      setBills((all) => all.filter((b) => b.billId !== billId));
    } catch {
      setError("Couldn't save that. Check the amount and try again.");
    }
  }

  const when = (n: number) => (n > 0 ? `due in ${n} day${n === 1 ? "" : "s"}` : n === 0 ? "due today" : `overdue by ${-n} day${n === -1 ? "" : "s"}`);

  return (
    <dialog ref={ref} className="m-auto w-full max-w-md rounded border p-4" aria-label="Bills due">
      <h2 className="text-lg font-semibold">Bills due</h2>
      <ul className="mt-3 space-y-3">
        {bills.map((b) => (
          <li key={b.billId} className="text-sm">
            <div className={b.daysUntilDue < 0 ? "text-red-700" : undefined}>
              {b.name}: {when(b.daysUntilDue)} ({b.date})
            </div>
            <div className="mt-1 flex gap-2">
              <input
                value={amounts[b.billId] ?? b.amountText}
                onChange={(e) => setAmounts({ ...amounts, [b.billId]: e.target.value })}
                inputMode="decimal"
                className="w-28 border px-2 py-1"
                aria-label={`Amount paid for ${b.name} ₹`}
              />
              <button className="underline" onClick={() => run(b.billId, () => props.pay(b.billId, b.occurrence, amounts[b.billId] ?? b.amountText))}>
                Mark paid
              </button>
              <button className="underline" onClick={() => run(b.billId, () => props.snooze(b.billId))}>
                Snooze until tomorrow
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <button className="mt-4 border px-3 py-1" onClick={() => ref.current?.close()}>
        Close
      </button>
    </dialog>
  );
}
