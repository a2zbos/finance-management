"use server";

import { revalidatePath } from "next/cache";
import { commitImport, csvHeaders, previewImport, type PreviewRow } from "@/domain/csvImport";
import { createRule } from "@/domain/rules";
import { rupeesToPaise } from "@/lib/money";
import { requireUser } from "@/lib/session";

export type ImportState =
  | { stage: "upload"; error?: string }
  | { stage: "map"; bank: string; csv: string; headers: string[]; error?: string }
  | { stage: "preview"; bank: string; csv: string; rows: PreviewRow[] }
  | { stage: "done"; saved: number };

const MAX_BYTES = 1_000_000;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

/** Upload (file) or mapping (csv + column fields) -> mapping form or preview. */
export async function previewAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const userId = await requireUser();
  const bank = s(fd, "bank").trim();
  const file = fd.get("file");
  const csv = file instanceof File && file.size ? await file.text() : s(fd, "csv");
  if (!bank || !csv) return { stage: "upload", error: "Enter a bank name and choose a CSV file." };
  if (csv.length > MAX_BYTES) return { stage: "upload", error: "File is too large (1 MB max)." };
  if (fd.get("remap") && !fd.get("dateCol")) return { stage: "map", bank, csv, headers: csvHeaders(csv) };
  const mapping = fd.get("dateCol")
    ? { bank, dateCol: s(fd, "dateCol"), descCol: s(fd, "descCol"), debitCol: s(fd, "debitCol"), creditCol: s(fd, "creditCol") }
    : undefined;
  try {
    return { stage: "preview", bank, csv, rows: (await previewImport(userId, { bank, csv, mapping })).rows };
  } catch (e) {
    const code = e instanceof Error ? e.message : "";
    if (code === "NO_MAPPING" || code === "BAD_MAPPING")
      return { stage: "map", bank, csv, headers: csvHeaders(csv), error: code === "BAD_MAPPING" ? "Those columns aren't in this file." : undefined };
    throw e;
  }
}

/** Saves the rows the user kept. Form: rows (JSON of preview rows), then keep-i, date-i, amt-i, kind-i, desc-i, acc-i, env-i per row. */
export async function commitAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const userId = await requireUser();
  const rows = JSON.parse(s(fd, "rows")) as PreviewRow[];
  const keep = rows.flatMap((r, i) =>
    fd.get(`keep-${i}`)
      ? [{ date: s(fd, `date-${i}`), description: s(fd, `desc-${i}`), amount: rupeesToPaise(s(fd, `amt-${i}`)), kind: s(fd, `kind-${i}`) as PreviewRow["kind"], fingerprint: r.fingerprint, accountId: s(fd, `acc-${i}`), envelopeId: s(fd, `env-${i}`) || undefined }]
      : [],
  );
  const { saved } = await commitImport(userId, { rows: keep });
  revalidatePath("/expenses");
  return { stage: "done", saved };
}

/** "Always categorise descriptions containing `text` as this envelope", offered after a row is re-categorised. */
export async function createRuleAction(text: string, envelopeId: string): Promise<{ ok: boolean }> {
  const userId = await requireUser();
  try {
    await createRule(userId, { text, envelopeId });
    revalidatePath("/rules");
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
