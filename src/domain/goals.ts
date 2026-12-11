import { z } from "zod";
import { prisma } from "@/lib/db";
import { IstDate, Paise, day, requireOwned } from "./shared";
import { envelopeBalances } from "./spending";

const GoalInput = z.object({ envelopeId: z.string(), targetAmount: Paise, targetDate: IstDate });
export type GoalInputType = z.input<typeof GoalInput>;

/** Makes the envelope a savings goal, replacing any goal it already had. Throws NOT_FOUND if the envelope isn't this user's. */
export async function setGoal(userId: string, input: GoalInputType) {
  const d = GoalInput.parse(input);
  await requireOwned(userId, [], [d.envelopeId]);
  const data = { targetAmount: d.targetAmount, targetDate: day(d.targetDate) };
  await prisma.goal.upsert({ where: { envelopeId: d.envelopeId }, create: { userId, envelopeId: d.envelopeId, ...data }, update: data });
}

/** Throws NOT_FOUND if this envelope has no goal of this user's. */
export async function clearGoal(userId: string, envelopeId: string) {
  const r = await prisma.goal.deleteMany({ where: { userId, envelopeId } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Calendar months from `today`'s month to `target`'s month ("YYYY-MM-DD" both), minimum 1 while the target is today or later; 0 once past. */
function monthsLeft(today: string, target: string) {
  if (target < today) return 0;
  const [ty, tm] = target.split("-").map(Number);
  const [y, m] = today.split("-").map(Number);
  return Math.max(1, (ty - y) * 12 + (tm - m));
}

/**
 * Each goal with its progress. `remaining` = target − envelope balance (all-time, so rollover counts), 0 once reached.
 * `monthlyNeeded` = remaining ÷ months left, rounded up; for an overdue goal it is the whole remainder.
 * status: "reached" (balance ≥ target, even if past due), "overdue" (past the date, not reached), else "active".
 */
export async function listGoals(userId: string, today: string) {
  const [goals, balances] = await Promise.all([
    prisma.goal.findMany({ where: { userId }, include: { envelope: true }, orderBy: [{ targetDate: "asc" }, { id: "asc" }] }),
    envelopeBalances(userId),
  ]);
  return goals.map((g) => {
    const balance = balances.find((b) => b.id === g.envelopeId)?.balance ?? 0;
    const targetDate = g.targetDate.toISOString().slice(0, 10);
    const remaining = Math.max(0, g.targetAmount - balance);
    const months = monthsLeft(today, targetDate);
    const status = remaining === 0 ? "reached" : months === 0 ? "overdue" : "active";
    return {
      envelopeId: g.envelopeId,
      name: g.envelope.name,
      target: g.targetAmount,
      targetDate,
      balance,
      remaining,
      progress: Math.min(1, Math.max(0, balance / g.targetAmount)),
      monthsLeft: months,
      monthlyNeeded: months === 0 ? remaining : Math.ceil(remaining / months),
      status: status as "reached" | "overdue" | "active",
    };
  });
}
