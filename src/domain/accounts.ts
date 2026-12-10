import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

const AccountInput = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(["BANK", "CASH", "CARD"]),
  openingBalance: z.number().int().min(-2_147_483_648).max(2_147_483_647), // paise (DB INTEGER); a card may start negative
});
export type AccountInputType = z.input<typeof AccountInput>;

export function listAccounts(userId: string) {
  return prisma.account.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
}

export async function createAccount(userId: string, input: AccountInputType) {
  return prisma.account.create({ data: { ...AccountInput.parse(input), userId } });
}

/** Edits name, type and opening balance. Throws NOT_FOUND if the account isn't this user's. */
export async function updateAccount(userId: string, id: string, input: AccountInputType) {
  const r = await prisma.account.updateMany({ where: { id, userId }, data: AccountInput.parse(input) });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Throws NOT_FOUND (not this user's) or HAS_TRANSACTIONS (it still has transactions, income or allocations). */
export async function deleteAccount(userId: string, id: string) {
  try {
    const r = await prisma.account.deleteMany({ where: { id, userId } });
    if (r.count === 0) throw new Error("NOT_FOUND");
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") throw new Error("HAS_TRANSACTIONS");
    throw e;
  }
}
