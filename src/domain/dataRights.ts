import { strToU8, zipSync } from "fflate";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

type Row = Record<string, unknown>;

/**
 * Every table that holds a user's data. Add new user-owned tables here: the export test
 * fails if a model with a userId column is missing. User is separate (keyed by id, no password hash).
 */
type Table = { columns: string[]; load: (userId: string) => Promise<Row[]> };
const cols = (e: Record<string, string>) => Object.keys(e);
const OWNED_TABLES: Record<string, Table> = {
  consent: { columns: cols(Prisma.ConsentScalarFieldEnum), load: (userId) => prisma.consent.findMany({ where: { userId } }) },
  account: { columns: cols(Prisma.AccountScalarFieldEnum), load: (userId) => prisma.account.findMany({ where: { userId } }) },
  envelope: { columns: cols(Prisma.EnvelopeScalarFieldEnum), load: (userId) => prisma.envelope.findMany({ where: { userId } }) },
  expense: { columns: cols(Prisma.ExpenseScalarFieldEnum), load: (userId) => prisma.expense.findMany({ where: { userId } }) },
  transfer: { columns: cols(Prisma.TransferScalarFieldEnum), load: (userId) => prisma.transfer.findMany({ where: { userId } }) },
  income: { columns: cols(Prisma.IncomeScalarFieldEnum), load: (userId) => prisma.income.findMany({ where: { userId } }) },
  allocation: { columns: cols(Prisma.AllocationScalarFieldEnum), load: (userId) => prisma.allocation.findMany({ where: { userId } }) },
  move: { columns: cols(Prisma.MoveScalarFieldEnum), load: (userId) => prisma.move.findMany({ where: { userId } }) },
  "template-line": { columns: cols(Prisma.TemplateLineScalarFieldEnum), load: (userId) => prisma.templateLine.findMany({ where: { userId } }) },
  "import-mapping": { columns: cols(Prisma.ImportMappingScalarFieldEnum), load: (userId) => prisma.importMapping.findMany({ where: { userId } }) },
  "imported-row": { columns: cols(Prisma.ImportedRowScalarFieldEnum), load: (userId) => prisma.importedRow.findMany({ where: { userId } }) },
  rule: { columns: cols(Prisma.RuleScalarFieldEnum), load: (userId) => prisma.rule.findMany({ where: { userId } }) },
  goal: { columns: cols(Prisma.GoalScalarFieldEnum), load: (userId) => prisma.goal.findMany({ where: { userId } }) },
  bill: { columns: cols(Prisma.BillScalarFieldEnum), load: (userId) => prisma.bill.findMany({ where: { userId } }) },
};

const DATE_ONLY = new Set(["date", "reminderShownOn", "startDate", "activeFrom", "endDate", "snoozedUntil", "targetDate", "lastReviewedOn"]);

function cell(key: string, v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return DATE_ONLY.has(key) ? v.toISOString().slice(0, 10) : v.toISOString();
  let s = String(v);
  // Stop spreadsheets running user-typed text as a formula.
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: Row[], columns: string[]): string {
  const lines = [columns.join(",")];
  for (const r of rows) lines.push(columns.map((c) => cell(c, r[c])).join(","));
  return lines.join("\n") + "\n";
}

/** A zip of CSVs, one per table holding this user's data. Throws NOT_FOUND if there is no such user. */
export async function exportData(userId: string): Promise<Uint8Array> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("NOT_FOUND");
  const { passwordHash: _omit, ...safeUser } = user;
  void _omit;
  const files: Record<string, Uint8Array> = {
    "user.csv": strToU8(toCsv([safeUser], Object.keys(safeUser))),
  };
  for (const [name, t] of Object.entries(OWNED_TABLES)) {
    files[`${name}.csv`] = strToU8(toCsv(await t.load(userId), t.columns));
  }
  return zipSync(files);
}

/**
 * Permanently deletes the user and everything linked to them (foreign keys cascade).
 * `typedEmail` must match the user's email (case and surrounding spaces ignored).
 * Throws NOT_FOUND or CONFIRMATION_MISMATCH.
 */
export async function deleteAccount(userId: string, typedEmail: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user) throw new Error("NOT_FOUND");
  if (typedEmail.trim().toLowerCase() !== user.email.toLowerCase()) throw new Error("CONFIRMATION_MISMATCH");
  await prisma.user.delete({ where: { id: userId } });
}
