import { z } from "zod";
import { prisma } from "@/lib/db";

export const Paise = z.number().int().positive().max(2_147_483_647);
export const IstDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), "invalid date");

/** "YYYY-MM-DD" (IST calendar date) -> the Date stored in a @db.Date column. */
export const day = (s: string) => new Date(`${s}T00:00:00Z`);

/** Throws NOT_FOUND unless every given account/envelope id belongs to this user. */
export async function requireOwned(userId: string, accountIds: string[], envelopeIds: string[] = []) {
  const accounts = [...new Set(accountIds)];
  const envelopes = [...new Set(envelopeIds)];
  const [a, e] = await Promise.all([
    accounts.length ? prisma.account.count({ where: { userId, id: { in: accounts } } }) : 0,
    envelopes.length ? prisma.envelope.count({ where: { userId, id: { in: envelopes } } }) : 0,
  ]);
  if (a !== accounts.length || e !== envelopes.length) throw new Error("NOT_FOUND");
}
