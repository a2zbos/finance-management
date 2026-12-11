import { auth } from "@/auth";
import { exportData } from "@/domain/dataRights";

export const dynamic = "force-dynamic";

export async function GET() {
  const id = (await auth())?.user?.id;
  if (!id) return new Response("Unauthorized", { status: 401 });
  let zip: Uint8Array;
  try {
    zip = await exportData(id);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  return new Response(Buffer.from(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="finance-data.zip"',
      "Cache-Control": "no-store",
    },
  });
}
