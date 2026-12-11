import type { Metadata, Viewport } from "next";
import { auth } from "@/auth";
import { getUserStatus } from "@/domain/users";
import "./globals.css";
import { Nav } from "./nav";

export const metadata: Metadata = {
  title: "Finance Management",
  description: "Give every rupee a job.",
  appleWebApp: { capable: true, title: "Finance" },
  icons: { apple: "/icons/icon-192.png" },
};

export const viewport: Viewport = { themeColor: "#2f5bff" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const id = (await auth())?.user?.id;
  const status = id ? await getUserStatus(id) : null;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body className="min-h-screen antialiased">
        {status?.isGuest && (
          <div role="status" data-testid="demo-banner" className="bg-sun px-4 py-2 text-center text-sm font-semibold text-ink">
            Demo account: your data will be deleted 24 hours after it was created.
          </div>
        )}
        {status && <Nav />}
        <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </body>
    </html>
  );
}
