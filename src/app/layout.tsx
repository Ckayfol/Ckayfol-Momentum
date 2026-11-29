import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ckayfol Momentum",
  description: "Personal Work Ledger",
};

const navItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/tasks", label: "Tasks" },
  { href: "/settings", label: "Settings" },
];

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <div className="min-h-screen bg-background text-foreground">
          <div className="flex min-h-screen">
            <aside className="hidden w-64 border-r bg-muted/20 p-4 md:block">
              <div className="mb-8">
                <Link href="/dashboard" className="text-xl font-semibold">
                  Ckayfol Momentum
                </Link>
                <p className="mt-1 text-sm text-muted-foreground">
                  Personal Work Ledger
                </p>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="block rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </aside>

            <main className="flex-1 min-w-0">
              <div className="w-full p-6">{children}</div>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
