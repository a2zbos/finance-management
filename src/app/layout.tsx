import type { Metadata, Viewport } from "next";
import { auth } from "@/auth";
import { getUserStatus } from "@/domain/users";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finance Management",
  description: "Give every rupee a job.",
  appleWebApp: { capable: true, title: "Finance" },
  icons: { apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = { themeColor: "#047857" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const id = (await auth())?.user?.id;
  const status = id ? await getUserStatus(id) : null;
  return (
    <html lang="en">
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased">
        {status?.isGuest && (
          <div role="status" data-testid="demo-banner" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">
            Demo account: your data will be deleted 24 hours after it was created.
          </div>
        )}
        <main className="mx-auto max-w-md p-6">{children}</main>
      </body>
    </html>
  );
}
