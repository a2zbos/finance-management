import { revalidatePath } from "next/cache";
import { createEnvelope, deleteEnvelope, listEnvelopes, renameEnvelope } from "@/domain/envelopes";
import { requireUser } from "@/lib/session";

export default async function EnvelopesPage() {
  const userId = await requireUser();
  const envelopes = await listEnvelopes(userId);

  async function add(fd: FormData) {
    "use server";
    await createEnvelope(await requireUser(), String(fd.get("name")));
    revalidatePath("/envelopes");
  }
  async function rename(fd: FormData) {
    "use server";
    await renameEnvelope(await requireUser(), String(fd.get("id")), String(fd.get("name")));
    revalidatePath("/envelopes");
  }
  async function remove(fd: FormData) {
    "use server";
    await deleteEnvelope(await requireUser(), String(fd.get("id")));
    revalidatePath("/envelopes");
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Envelopes</h1>
      <p className="mt-1 text-sm text-stone-600">Each envelope is also an expense category.</p>
      <ul className="mt-4 space-y-2">
        {envelopes.map((e) => (
          <li key={e.id} className="flex items-center gap-2">
            <form action={rename} className="flex gap-2">
              <input type="hidden" name="id" value={e.id} />
              <input name="name" defaultValue={e.name} className="border px-2 py-1" aria-label="Envelope name" />
              <button className="text-sm underline">Rename</button>
            </form>
            <form action={remove}>
              <input type="hidden" name="id" value={e.id} />
              <button className="text-sm text-red-700 underline">Delete</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={add} className="mt-6 flex gap-2">
        <input name="name" required placeholder="New envelope" className="border px-2 py-1" />
        <button className="border px-3 py-1">Add envelope</button>
      </form>
    </>
  );
}
