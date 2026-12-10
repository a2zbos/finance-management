/** `list` is the comma-separated ALLOWED_EMAILS env value. */
export function isAllowed(
  email: string | null | undefined,
  list: string | undefined = process.env.ALLOWED_EMAILS,
): boolean {
  if (!email || !list) return false;
  const e = email.trim().toLowerCase();
  return list
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(e);
}
