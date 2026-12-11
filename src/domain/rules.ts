import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireOwned } from "./shared";

const RuleInput = z.object({ text: z.string().trim().min(1).max(100), envelopeId: z.string() });
export type RuleInputType = z.input<typeof RuleInput>;

const inOrder = { orderBy: [{ priority: "asc" as const }, { id: "asc" as const }] };

/** Adds a rule at the lowest priority. Throws NOT_FOUND if the envelope isn't this user's. */
export async function createRule(userId: string, input: RuleInputType) {
  const d = RuleInput.parse(input);
  await requireOwned(userId, [], [d.envelopeId]);
  const last = await prisma.rule.aggregate({ where: { userId }, _max: { priority: true } });
  return prisma.rule.create({ data: { ...d, userId, priority: (last._max.priority ?? -1) + 1 } });
}

/** Rules in priority order (first is tried first). */
export function listRules(userId: string) {
  return prisma.rule.findMany({ where: { userId }, ...inOrder });
}

/** Throws NOT_FOUND if the rule or envelope isn't this user's. */
export async function editRule(userId: string, id: string, input: RuleInputType) {
  const d = RuleInput.parse(input);
  await requireOwned(userId, [], [d.envelopeId]);
  const r = await prisma.rule.updateMany({ where: { id, userId }, data: d });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Throws NOT_FOUND if the rule isn't this user's. */
export async function deleteRule(userId: string, id: string) {
  const r = await prisma.rule.deleteMany({ where: { id, userId } });
  if (r.count === 0) throw new Error("NOT_FOUND");
}

/** Swaps a rule with its neighbour and renumbers, so ties can't build up. Throws NOT_FOUND. */
export async function moveRule(userId: string, id: string, direction: "up" | "down") {
  await prisma.$transaction(async (tx) => {
    const rules = await tx.rule.findMany({ where: { userId }, ...inOrder });
    const i = rules.findIndex((r) => r.id === id);
    if (i === -1) throw new Error("NOT_FOUND");
    const j = direction === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= rules.length) return;
    [rules[i], rules[j]] = [rules[j], rules[i]];
    await Promise.all(rules.map((r, p) => tx.rule.update({ where: { id: r.id }, data: { priority: p } })));
  });
}

/** The envelope of the first rule (in the order given) whose text the description contains, ignoring case. */
export function suggestEnvelope(rules: { text: string; envelopeId: string }[], description: string) {
  const d = description.toLowerCase();
  return rules.find((r) => d.includes(r.text.toLowerCase()))?.envelopeId;
}
