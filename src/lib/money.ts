const fmt = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Integer paise -> "₹1,00,000.00" */
export function formatRupees(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  return `${sign}₹${fmt.format(Math.abs(paise) / 100)}`;
}

/** User-typed rupees ("1,00,000.50") -> integer paise. Throws on bad input. */
export function rupeesToPaise(input: string): number {
  const s = input.replace(/[,\s₹]/g, "");
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Invalid amount: "${input}"`);
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
}
