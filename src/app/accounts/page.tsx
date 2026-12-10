import { revalidatePath } from "next/cache";
import { createAccount, deleteAccount, listAccounts, renameAccount } from "@/domain/accounts";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

export default async function AccountsPage() {
  const userId = await requireUser();
  const accounts = await listAccounts(userId);

  async function add(fd: FormData) {
    "use server";
    const uid = await requireUser();
    await createAccount(uid, {
      name: String(fd.get("name")),
      type: String(fd.get("type")) as "BANK" | "CASH" | "CARD",
      openingBalance: rupeesToPaise(String(fd.get("opening") || "0")),
    });
    revalidatePath("/accounts");
  }
  async function rename(fd: FormData) {
    "use server";
    await renameAccount(await requireUser(), String(fd.get("id")), String(fd.get("name")));
    revalidatePath("/accounts");
  }
  async function remove(fd: FormData) {
    "use server";
    await deleteAccount(await requireUser(), String(fd.get("id")));
    revalidatePath("/accounts");
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Accounts</h1>
      <ul className="mt-4 space-y-2">
        {accounts.map((a) => (
          <li key={a.id} className="flex items-center gap-2">
            <form action={rename} className="flex gap-2">
              <input type="hidden" name="id" value={a.id} />
              <input name="name" defaultValue={a.name} className="border px-2 py-1" aria-label="Account name" />
              <button className="text-sm underline">Rename</button>
            </form>
            <span className="text-sm text-stone-600">
              {a.type} · {formatRupees(a.openingBalance)}
            </span>
            <form action={remove}>
              <input type="hidden" name="id" value={a.id} />
              <button className="text-sm text-red-700 underline">Delete</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={add} className="mt-6 flex flex-wrap gap-2">
        <input name="name" required placeholder="Name" className="border px-2 py-1" />
        <select name="type" className="border px-2 py-1">
          <option value="BANK">Bank</option>
          <option value="CASH">Cash</option>
          <option value="CARD">Credit card</option>
        </select>
        <input name="opening" placeholder="Opening balance ₹" inputMode="decimal" className="border px-2 py-1" />
        <button className="border px-3 py-1">Add account</button>
      </form>
    </>
  );
}
