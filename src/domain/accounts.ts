import { z } from "zod";
import { prisma } from "@/lib/db";

const AccountInput = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(["BANK", "CASH", "CARD"]),
  openingBalance: z.number().int().min(-2_147_483_648).max(2_147_483_647), // paise (DB INTEGER); a card may start negative
});
const Name = AccountInput.shape.name;

export type AccountInputType = z.input<typeof AccountInput>;

export function listAccounts(userId: string) {
  return prisma.account.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
}

export async function createAccount(userId: string, input: AccountInputType) {
  return prisma.account.create({ data: { ...AccountInput.parse(input), userId } });
}

/** Throws NOT_FOUND if the account isn't this user's. */
export async function renameAccount(userId: string, id: string, name: string) {
  const r = await prisma.account.updateMany({ where: { id, userId }, data: { name: Name.parse(name) } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Throws NOT_FOUND if the account isn't this user's. */
export async function deleteAccount(userId: string, id: string) {
  const r = await prisma.account.deleteMany({ where: { id, userId } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}
