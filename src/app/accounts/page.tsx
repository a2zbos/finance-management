import { revalidatePath } from "next/cache";
import { createAccount, deleteAccount, listAccounts, updateAccount } from "@/domain/accounts";
import { rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

type AccountType = "BANK" | "CASH" | "CARD";

function TypeSelect({ defaultValue }: { defaultValue?: AccountType }) {
  return (
    <select name="type" defaultValue={defaultValue} className="border px-2 py-1" aria-label="Type">
      <option value="BANK">Bank</option>
      <option value="CASH">Cash</option>
      <option value="CARD">Credit card</option>
    </select>
  );
}

export default async function AccountsPage() {
  const userId = await requireUser();
  const accounts = await listAccounts(userId);

  const fields = (fd: FormData) => ({
    name: String(fd.get("name")),
    type: String(fd.get("type")) as AccountType,
    openingBalance: rupeesToPaise(String(fd.get("opening") || "0")),
  });

  async function add(fd: FormData) {
    "use server";
    await createAccount(await requireUser(), fields(fd));
    revalidatePath("/accounts");
  }
  async function edit(fd: FormData) {
    "use server";
    await updateAccount(await requireUser(), String(fd.get("id")), fields(fd));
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
            <form action={edit} className="flex gap-2">
              <input type="hidden" name="id" value={a.id} />
              <input name="name" defaultValue={a.name} className="border px-2 py-1" aria-label="Account name" />
              <TypeSelect defaultValue={a.type} />
              <input
                name="opening"
                defaultValue={(a.openingBalance / 100).toFixed(2)}
                inputMode="decimal"
                className="border px-2 py-1"
                aria-label="Opening balance ₹"
              />
              <button className="text-sm underline">Save</button>
            </form>
            <form action={remove}>
              <input type="hidden" name="id" value={a.id} />
              <button className="text-sm text-red-700 underline">Delete</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={add} className="mt-6 flex flex-wrap gap-2">
        <input name="name" required placeholder="Name" className="border px-2 py-1" />
        <TypeSelect />
        <input name="opening" placeholder="Opening balance ₹" inputMode="decimal" className="border px-2 py-1" />
        <button className="border px-3 py-1">Add account</button>
      </form>
    </>
  );
}
