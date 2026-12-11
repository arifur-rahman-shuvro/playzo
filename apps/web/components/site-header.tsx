"use client";

import { Button, buttonClass } from "@playzo/ui";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = ["discover", "categories", "favorites", "developers"] as const;

function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme
    ? root.dataset.theme === "dark"
    : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try {
    localStorage.setItem("playzo-theme", root.dataset.theme);
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
}

export function SiteHeader() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const pathname = usePathname();
  const other = locale === "en" ? "bn" : "en";

  return (
    <header className="flex flex-wrap items-center gap-3 py-4 md:gap-6">
      <Link
        href={`/${locale}/`}
        className="inline-flex min-h-11 items-center rounded-control bg-panel px-4 text-2xl font-bold text-panel-ink"
      >
        playzo
      </Link>
      <nav aria-label={t("label")} className="hidden flex-1 gap-1 md:flex">
        {links.map((page) => {
          const current = pathname.startsWith(`/${locale}/${page}`);
          return (
            <Link
              key={page}
              href={`/${locale}/${page}/`}
              aria-current={current ? "page" : undefined}
              className="inline-flex min-h-11 items-center rounded-control px-3 text-lg hover:underline aria-[current=page]:bg-sun aria-[current=page]:text-on-block"
            >
              {t(page)}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <Button
          variant="outline"
          onClick={toggleTheme}
          aria-label={t("theme")}
          className="w-11 px-0!"
        >
          <span aria-hidden="true">◐</span>
        </Button>
        {/* A full load, so that <html lang> changes with the language. */}
        <a
          href={pathname.replace(`/${locale}`, `/${other}`)}
          lang={other}
          className={`${buttonClass("outline")} px-3!`}
        >
          {t("language")}
        </a>
        <Link href={`/${locale}/account/`} className={`${buttonClass("primary")} px-3!`}>
          {t("account")}
        </Link>
      </div>
    </header>
  );
}
