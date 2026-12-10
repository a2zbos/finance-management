import { z } from "zod";
import { prisma } from "@/lib/db";
import { IstDate, Paise, day, requireOwned } from "./shared";

type Db = Pick<typeof prisma, "income" | "allocation">;

const IncomeInput = z.object({
  accountId: z.string(),
  amount: Paise,
  date: IstDate,
  note: z.string().trim().max(200).optional(),
});
const AllocateInput = z.object({
  date: IstDate,
  lines: z.array(z.object({ envelopeId: z.string(), amount: Paise })).min(1),
  saveAsTemplate: z.boolean().optional(),
});
const MoveInput = z
  .object({ fromEnvelopeId: z.string().nullable(), toEnvelopeId: z.string(), amount: Paise, date: IstDate })
  .refine((m) => m.fromEnvelopeId !== m.toEnvelopeId, "same envelope");

export type IncomeInputType = z.input<typeof IncomeInput>;
export type AllocateInputType = z.input<typeof AllocateInput>;
export type MoveInputType = z.input<typeof MoveInput>;

async function unassignedIn(db: Db, userId: string) {
  const [inc, alloc] = await Promise.all([
    db.income.aggregate({ where: { userId }, _sum: { amount: true } }),
    db.allocation.aggregate({ where: { userId }, _sum: { amount: true } }),
  ]);
  return (inc._sum.amount ?? 0) - (alloc._sum.amount ?? 0);
}

/** Money received and not yet given to an envelope: all income − all allocations. */
export function unassigned(userId: string) {
  return unassignedIn(prisma, userId);
}

/** Records money arriving in an account; it lands in Unassigned. Throws NOT_FOUND if the account isn't this user's. */
export async function recordIncome(userId: string, input: IncomeInputType) {
  const d = IncomeInput.parse(input);
  await requireOwned(userId, [d.accountId]);
  return prisma.income.create({ data: { ...d, userId, date: day(d.date) } });
}

/**
 * Splits Unassigned across envelopes (all or nothing). Throws NOT_FOUND or EXCEEDS_UNASSIGNED.
 * With saveAsTemplate the split replaces the user's saved template.
 */
export async function allocate(userId: string, input: AllocateInputType) {
  const d = AllocateInput.parse(input);
  await requireOwned(userId, [], d.lines.map((l) => l.envelopeId));
  await prisma.$transaction(async (tx) => {
    // Serialise this user's allocations so two concurrent submits can't both pass the check.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const total = d.lines.reduce((sum, l) => sum + l.amount, 0);
    if (total > (await unassignedIn(tx, userId))) throw new Error("EXCEEDS_UNASSIGNED");
    await tx.allocation.createMany({
      data: d.lines.map((l) => ({ userId, envelopeId: l.envelopeId, amount: l.amount, date: day(d.date) })),
    });
    if (d.saveAsTemplate) {
      await tx.templateLine.deleteMany({ where: { userId } });
      const merged = new Map<string, number>();
      for (const l of d.lines) merged.set(l.envelopeId, (merged.get(l.envelopeId) ?? 0) + l.amount);
      await tx.templateLine.createMany({
        data: [...merged].map(([envelopeId, amount]) => ({ userId, envelopeId, amount })),
      });
    }
  });
}

/** The saved split, to pre-fill the next allocation. */
export function getTemplate(userId: string) {
  return prisma.templateLine.findMany({
    where: { userId },
    select: { envelopeId: true, amount: true },
    orderBy: { id: "asc" },
  });
}

/**
 * Moves money to an envelope from another envelope, or from Unassigned (fromEnvelopeId null).
 * Throws NOT_FOUND or EXCEEDS_UNASSIGNED. A source envelope may go negative.
 */
export async function moveMoney(userId: string, input: MoveInputType) {
  const d = MoveInput.parse(input);
  if (d.fromEnvelopeId === null) {
    return allocate(userId, { date: d.date, lines: [{ envelopeId: d.toEnvelopeId, amount: d.amount }] });
  }
  await requireOwned(userId, [], [d.fromEnvelopeId, d.toEnvelopeId]);
  await prisma.move.create({
    data: { userId, fromEnvelopeId: d.fromEnvelopeId, toEnvelopeId: d.toEnvelopeId, amount: d.amount, date: day(d.date) },
  });
}
