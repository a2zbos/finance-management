import { exportData } from "@/domain/dataRights";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  // Same gate as the pages: allowlist, consent and guest expiry are re-checked (redirects to sign-in otherwise).
  const id = await requireUser();
  let zip: Uint8Array;
  try {
    zip = await exportData(id);
  } catch (e) {
    if (e instanceof Error && e.message === "NOT_FOUND") return new Response("Not found", { status: 404 });
    throw e;
  }
  return new Response(Buffer.from(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="finance-data.zip"',
      "Cache-Control": "no-store",
    },
  });
}
