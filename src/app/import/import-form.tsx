"use client";

import { useActionState, useState } from "react";
import { formatRupees } from "@/lib/money";
import { commitAction, createRuleAction, previewAction, type ImportState } from "./actions";

type Opt = { id: string; name: string };
const box = "border px-2 py-1";

export function ImportForm({ accounts, envelopes }: { accounts: Opt[]; envelopes: Opt[] }) {
  const [state, preview, previewing] = useActionState(previewAction, { stage: "upload" } as ImportState);
  const [done, commit, committing] = useActionState(commitAction, { stage: "upload" } as ImportState);

  if (done.stage === "done")
    return (
      <p className="mt-4">
        Saved {done.saved} row{done.saved === 1 ? "" : "s"}. <a className="underline" href="/import">Import another</a>
      </p>
    );

  if (state.stage === "preview") {
    const importable = state.rows.filter((r) => !r.error && !r.duplicate).length;
    return (
      <form key="preview" action={commit} className="mt-4">
        <input type="hidden" name="rows" value={JSON.stringify(state.rows)} />
        <p className="text-sm text-stone-600">
          {importable} to import, {state.rows.filter((r) => r.duplicate).length} already imported (skipped), {state.rows.filter((r) => r.error).length} unreadable. Nothing is saved until you confirm.
        </p>
        <ul className="mt-2 space-y-2">
          {state.rows.map((r, i) => (
            <li key={r.fingerprint || i} className="flex flex-wrap items-center gap-2 text-sm">
              {r.error || r.duplicate ? (
                <span className={r.error ? "text-red-700" : "text-stone-500"}>
                  {r.date} {r.description} {r.amount ? formatRupees(r.amount) : ""} — {r.error ?? "already imported, skipped"}
                </span>
              ) : (
                <>
                  <input type="checkbox" name={`keep-${i}`} defaultChecked aria-label="Import this row" />
                  <input type="date" name={`date-${i}`} defaultValue={r.date} required className={box} aria-label="Date" />
                  <input name={`desc-${i}`} defaultValue={r.description} className={box} aria-label="Description" />
                  <input name={`amt-${i}`} defaultValue={(r.amount / 100).toFixed(2)} inputMode="decimal" required className={`w-28 ${box}`} aria-label="Amount ₹" />
                  <select name={`kind-${i}`} defaultValue={r.kind} className={box} aria-label="Type">
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                  <select name={`acc-${i}`} className={box} aria-label="Account">
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                  <EnvelopePick name={`env-${i}`} initial={r.envelopeId ?? envelopes[0]?.id} description={r.description} envelopes={envelopes} />
                </>
              )}
            </li>
          ))}
        </ul>
        <button disabled={committing || importable === 0} className="mt-4 border px-3 py-1">Import selected</button>
      </form>
    );
  }

  if (state.stage === "map")
    return (
      <form key="map" action={preview} className="mt-4 space-y-2">
        <input type="hidden" name="bank" value={state.bank} />
        <input type="hidden" name="csv" value={state.csv} />
        <p>Match the columns for “{state.bank}”. This is remembered for next time.</p>
        {state.error && <p className="text-red-700">{state.error}</p>}
        {([["dateCol", "Date"], ["descCol", "Description"], ["debitCol", "Debit (money out)"], ["creditCol", "Credit (money in)"]] as const).map(([name, label]) => (
          <label key={name} className="flex items-center gap-2">
            <span className="w-44">{label}</span>
            <select name={name} className={box}>
              {state.headers.map((h) => <option key={h}>{h}</option>)}
            </select>
          </label>
        ))}
        <button disabled={previewing} className="border px-3 py-1">Preview</button>
      </form>
    );

  return (
    <form key="upload" action={preview} className="mt-4 flex flex-wrap items-center gap-2">
      <input name="bank" required placeholder="Bank name (e.g. HDFC)" className={box} />
      <input name="file" type="file" accept=".csv,text/csv" required aria-label="Statement CSV" />
      <label className="text-sm"><input type="checkbox" name="remap" /> Change this bank&apos;s column mapping</label>
      <button disabled={previewing} className="border px-3 py-1">Upload</button>
      {state.stage === "upload" && state.error && <p className="w-full text-red-700">{state.error}</p>}
    </form>
  );
}

/** Envelope select for one row. Changing it offers to remember the choice as a rule. */
function EnvelopePick({ name, initial, description, envelopes }: { name: string; initial?: string; description: string; envelopes: Opt[] }) {
  const [value, setValue] = useState(initial);
  const [text, setText] = useState(description);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  const changed = value !== initial && !saved;
  return (
    <>
      <select name={name} defaultValue={initial} onChange={(e) => { setValue(e.target.value); setSaved(false); }} className={box} aria-label="Envelope (for expenses)">
        {envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      {changed && (
        <span className="flex items-center gap-1 text-xs">
          Always use this when it contains
          <input value={text} onChange={(e) => setText(e.target.value)} className={box} aria-label="Rule text" />
          <button type="button" className="underline" onClick={async () => {
              const ok = (await createRuleAction(text, value!)).ok;
              setSaved(ok);
              setFailed(!ok);
            }}>
            Create rule
          </button>
        </span>
      )}
      {saved && <span className="text-xs text-green-700">Rule saved</span>}
      {failed && <span className="text-xs text-red-700">Couldn&apos;t save the rule (text can&apos;t be empty)</span>}
    </>
  );
}
