import { listAccounts } from "@/domain/accounts";
import { listEnvelopes } from "@/domain/envelopes";
import { requireUser } from "@/lib/session";
import { ImportForm } from "./import-form";

export default async function ImportPage() {
  const userId = await requireUser();
  const [accounts, envelopes] = await Promise.all([listAccounts(userId), listEnvelopes(userId)]);
  return (
    <>
      <h1 className="text-2xl font-semibold">Import bank statement</h1>
      <p className="text-sm text-stone-600">Upload a CSV. Debits become expenses, credits become income.</p>
      <ImportForm
        accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
        envelopes={envelopes.map((e) => ({ id: e.id, name: e.name }))}
      />
    </>
  );
}
