import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { rupeesToPaise } from "@/lib/money";
import { listRules, suggestEnvelope } from "./rules";
import { IstDate, Paise, day, requireOwned } from "./shared";

const Mapping = z.object({
  bank: z.string().trim().min(1).max(60),
  dateCol: z.string().min(1),
  descCol: z.string().min(1),
  debitCol: z.string().min(1),
  creditCol: z.string().min(1),
});
export type MappingInput = z.input<typeof Mapping>;

export type PreviewRow = {
  index: number;
  date: string; // IST "YYYY-MM-DD"; "" if unreadable
  description: string;
  amount: number; // paise, > 0; 0 if unreadable
  kind: "expense" | "income";
  fingerprint: string;
  duplicate: boolean;
  envelopeId?: string; // suggested by the first matching rule
  error?: string;
};

/** Minimal RFC 4180 parser: quoted fields, "" escapes, CRLF or LF. Blank lines are dropped. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export function csvHeaders(csv: string): string[] {
  return (parseCsv(csv)[0] ?? []).map((h) => h.trim());
}

/** DD/MM/YYYY, DD-MM-YYYY, DD/MM/YY or YYYY-MM-DD -> "YYYY-MM-DD", or null. */
function parseDate(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  let y: string, mo: string, d: string;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(t))) [, d, mo, y] = m;
  else return null;
  if (y.length === 2) y = `20${y}`;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  return !isNaN(dt.getTime()) && dt.toISOString().startsWith(iso) ? iso : null;
}

const normalise = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const hash = (date: string, signed: number, desc: string, n: number) =>
  createHash("sha256").update(`${date}|${signed}|${normalise(desc)}${n ? `|${n}` : ""}`).digest("hex");

export async function saveMapping(userId: string, input: MappingInput) {
  const d = Mapping.parse(input);
  const { bank, ...cols } = d;
  await prisma.importMapping.upsert({
    where: { userId_bank: { userId, bank } },
    create: { userId, bank, ...cols },
    update: cols,
  });
}

export async function getMapping(userId: string, bank: string) {
  return prisma.importMapping.findUnique({ where: { userId_bank: { userId, bank: bank.trim() } } });
}

/**
 * Reads a statement and says what each row would become; saves nothing but the mapping.
 * Uses the saved mapping for `bank`, or saves `mapping` if given. Throws NO_MAPPING or BAD_MAPPING (a mapped column isn't in the file).
 * A row already imported is `duplicate`. The same row appearing twice in one file gets distinct fingerprints.
 */
export async function previewImport(userId: string, input: { bank: string; csv: string; mapping?: MappingInput }) {
  const given = input.mapping ? Mapping.parse({ ...input.mapping, bank: input.bank }) : null;
  const m = given ?? (await getMapping(userId, input.bank));
  if (!m) throw new Error("NO_MAPPING");
  const [head = [], ...body] = parseCsv(input.csv);
  const idx = (c: string) => head.findIndex((h) => h.trim() === c);
  const [di, ni, bi, ci] = [m.dateCol, m.descCol, m.debitCol, m.creditCol].map(idx);
  if ([di, ni, bi, ci].includes(-1)) throw new Error("BAD_MAPPING");
  if (given) await saveMapping(userId, given); // only a mapping that fits the file is remembered

  const rules = await listRules(userId);
  const seen = new Map<string, number>();
  const rows: PreviewRow[] = body.map((r, index) => {
    const description = (r[ni] ?? "").trim();
    const date = parseDate(r[di] ?? "");
    const cellPaise = (s: string | undefined) => (s?.trim() ? rupeesToPaise(s.trim().replace(/^-/, "")) : 0);
    let debit = 0, credit = 0, error: string | undefined;
    try {
      debit = cellPaise(r[bi]);
      credit = cellPaise(r[ci]);
    } catch {
      error = "Unreadable amount";
    }
    if (!error && !date) error = "Unreadable date";
    if (!error && !!debit === !!credit) error = "Need exactly one of debit or credit";
    if (!error && Math.max(debit, credit) > 2_147_483_647) error = "Amount too large";
    const kind = credit ? "income" : "expense";
    const amount = error ? 0 : debit || credit;
    const key = `${date}|${kind}|${amount}|${normalise(description)}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const fingerprint = error ? "" : hash(date!, kind === "income" ? amount : -amount, description, n);
    const envelopeId = kind === "expense" && !error ? suggestEnvelope(rules, description) : undefined;
    return { index, date: date ?? "", description, amount, kind, fingerprint, duplicate: false, envelopeId, error };
  });

  const existing = await prisma.importedRow.findMany({
    where: { userId, fingerprint: { in: rows.map((r) => r.fingerprint).filter(Boolean) } },
    select: { fingerprint: true },
  });
  const known = new Set(existing.map((e) => e.fingerprint));
  for (const r of rows) r.duplicate = known.has(r.fingerprint);
  return { rows };
}

const CommitRow = z.object({
  date: IstDate,
  description: z.string().max(500),
  amount: Paise,
  kind: z.enum(["expense", "income"]),
  fingerprint: z.string().min(1).max(100),
  accountId: z.string(),
  envelopeId: z.string().optional(),
});
export type CommitRowInput = z.input<typeof CommitRow>;

/**
 * Saves the rows the user kept: debits as expenses (envelope required), credits as income.
 * Rows whose fingerprint was imported meanwhile are skipped. All-or-nothing on bad input.
 * Throws MISSING_ENVELOPE or NOT_FOUND (account/envelope not this user's). Returns how many were saved.
 */
export async function commitImport(userId: string, input: { rows: CommitRowInput[] }) {
  const rows = z.array(CommitRow).parse(input.rows);
  if (rows.some((r) => r.kind === "expense" && !r.envelopeId)) throw new Error("MISSING_ENVELOPE");
  await requireOwned(userId, rows.map((r) => r.accountId), rows.flatMap((r) => (r.envelopeId ? [r.envelopeId] : [])));
  return prisma.$transaction(async (tx) => {
    const fresh = await tx.importedRow.createManyAndReturn({
      data: [...new Map(rows.map((r) => [r.fingerprint, r])).keys()].map((fingerprint) => ({ userId, fingerprint })),
      skipDuplicates: true,
      select: { fingerprint: true },
    });
    const ok = new Set(fresh.map((f) => f.fingerprint));
    const take = rows.filter((r) => ok.has(r.fingerprint));
    const note = (r: CommitRowInput) => r.description.trim().slice(0, 200) || null;
    await tx.expense.createMany({
      data: take.filter((r) => r.kind === "expense").map((r) => ({ userId, accountId: r.accountId, envelopeId: r.envelopeId!, amount: r.amount, date: day(r.date), note: note(r) })),
    });
    await tx.income.createMany({
      data: take.filter((r) => r.kind === "income").map((r) => ({ userId, accountId: r.accountId, amount: r.amount, date: day(r.date), note: note(r) })),
    });
    return { saved: take.length };
  });
}
