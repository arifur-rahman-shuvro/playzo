import "@fontsource/baloo-da-2/500.css";
import "@fontsource/baloo-da-2/700.css";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { BottomNav } from "../../components/bottom-nav";
import { SiteHeader } from "../../components/site-header";
import { isLocale, locales } from "../../i18n/locales";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => locales.map((locale) => ({ locale }));
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  // Not indexed until public launch.
  return { title: t("title"), description: t("description"), robots: { index: false } };
}

const applyTheme = `try{var t=localStorage.getItem("playzo-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("nav");

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: applyTheme }} />
      </head>
      <body className="pb-24 md:pb-10">
        <NextIntlClientProvider>
          <a
            href="#content"
            className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-10 focus:rounded-control focus:bg-sun focus:px-4 focus:py-2 focus:text-on-block"
          >
            {t("skip")}
          </a>
          <div className="mx-auto max-w-6xl px-4 sm:px-6 min-[1800px]:max-w-[90rem]">
            <SiteHeader />
            <main id="content" tabIndex={-1}>
              {children}
            </main>
            {/* The bottom bar has no room for this link on phones. */}
            <footer className="mt-6 md:hidden">
              <Link
                href={`/${locale}/developers/`}
                className="inline-flex min-h-11 items-center underline"
              >
                {t("developers")}
              </Link>
            </footer>
          </div>
          <BottomNav />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
