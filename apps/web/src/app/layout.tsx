import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Toaster } from "@compliancewatch/ui";
import { getLocale } from "@/server/locale";
import { I18nProvider } from "@/shared/i18n/client";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ComplianceWatch", template: "%s | ComplianceWatch" },
  description: "Regulatory change, decided for one specific business.",
};

// suppressHydrationWarning: the colour scheme class on <html> may be set before hydration.
export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const locale = await getLocale();
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="min-h-screen bg-bg font-sans text-fg antialiased">
        <I18nProvider locale={locale}>
          {children}
          <Toaster />
        </I18nProvider>
      </body>
    </html>
  );
}
