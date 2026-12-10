import { z } from "zod";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

export const STARTER_ENVELOPES = [
  "Rent", "EMI", "Groceries", "Utilities", "Transport", "Eating Out", "Subscriptions", "Savings", "Fun",
] as const;

const Name = z.string().trim().min(1).max(40);

export function listEnvelopes(userId: string) {
  return prisma.envelope.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
}

/** Creates the starter envelopes once per user (deleted ones stay deleted). */
export async function ensureStarterEnvelopes(userId: string) {
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({ where: { id: userId, startersSeeded: false }, data: { startersSeeded: true } });
    if (claimed.count === 0) return;
    await tx.envelope.createMany({ data: STARTER_ENVELOPES.map((name) => ({ userId, name })), skipDuplicates: true });
  });
}

/** Throws NAME_TAKEN if this user already has an envelope with that name. */
export async function createEnvelope(userId: string, name: string) {
  try {
    return await prisma.envelope.create({ data: { userId, name: Name.parse(name) } });
  } catch (e) {
    throw mapDuplicate(e);
  }
}

/** Throws NOT_FOUND (not this user's) or NAME_TAKEN. */
export async function renameEnvelope(userId: string, id: string, name: string) {
  try {
    const r = await prisma.envelope.updateMany({ where: { id, userId }, data: { name: Name.parse(name) } });
    if (r.count === 0) throw new Error("NOT_FOUND");
  } catch (e) {
    throw mapDuplicate(e);
  }
}

/** Throws NOT_FOUND (not this user's) or HAS_TRANSACTIONS (it still has transactions, income or allocations). */
export async function deleteEnvelope(userId: string, id: string) {
  try {
    const r = await prisma.envelope.deleteMany({ where: { id, userId } });
    if (r.count === 0) throw new Error("NOT_FOUND");
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") throw new Error("HAS_TRANSACTIONS");
    throw e;
  }
}

function mapDuplicate(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" ? new Error("NAME_TAKEN") : e;
}
