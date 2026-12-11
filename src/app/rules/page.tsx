import { revalidatePath } from "next/cache";
import { listEnvelopes } from "@/domain/envelopes";
import { createRule, deleteRule, editRule, listRules, moveRule } from "@/domain/rules";
import { requireUser } from "@/lib/session";

export default async function RulesPage() {
  const userId = await requireUser();
  const [rules, envelopes] = await Promise.all([listRules(userId), listEnvelopes(userId)]);

  async function add(fd: FormData) {
    "use server";
    await createRule(await requireUser(), { text: String(fd.get("text")), envelopeId: String(fd.get("envelopeId")) });
    revalidatePath("/rules");
  }
  async function save(fd: FormData) {
    "use server";
    await editRule(await requireUser(), String(fd.get("id")), { text: String(fd.get("text")), envelopeId: String(fd.get("envelopeId")) });
    revalidatePath("/rules");
  }
  async function move(fd: FormData) {
    "use server";
    await moveRule(await requireUser(), String(fd.get("id")), fd.get("direction") === "up" ? "up" : "down");
    revalidatePath("/rules");
  }
  async function remove(fd: FormData) {
    "use server";
    await deleteRule(await requireUser(), String(fd.get("id")));
    revalidatePath("/rules");
  }

  const options = envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>);
  return (
    <>
      <h1 className="text-2xl font-semibold">Categorisation rules</h1>
      <p className="text-sm text-stone-600">Imported rows whose description contains the text (any case) go to that envelope. The first matching rule wins.</p>
      <form action={add} className="mt-4 flex flex-wrap gap-2">
        <input name="text" required placeholder="Description contains…" className="border px-2 py-1" />
        <select name="envelopeId" required className="border px-2 py-1" aria-label="Envelope">{options}</select>
        <button className="border px-3 py-1">Add rule</button>
      </form>
      <ol className="mt-6 space-y-2">
        {rules.map((r, i) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm">
            <form action={save} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={r.id} />
              <input name="text" defaultValue={r.text} required className="border px-2 py-1" aria-label="Text" />
              <select name="envelopeId" defaultValue={r.envelopeId} className="border px-2 py-1" aria-label="Envelope">{options}</select>
              <button className="underline">Save</button>
            </form>
            <form action={move}>
              <input type="hidden" name="id" value={r.id} />
              <button name="direction" value="up" disabled={i === 0} className="underline disabled:opacity-40" aria-label="Move up">↑</button>
              <button name="direction" value="down" disabled={i === rules.length - 1} className="ml-2 underline disabled:opacity-40" aria-label="Move down">↓</button>
            </form>
            <form action={remove}>
              <input type="hidden" name="id" value={r.id} />
              <button className="text-red-700 underline">Delete</button>
            </form>
          </li>
        ))}
      </ol>
    </>
  );
}
