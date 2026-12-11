"use client";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";

const items = ["home", "discover", "categories", "favorites"] as const;

export function BottomNav() {
  const t = useTranslations("nav");
  const locale = useLocale();
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t-2 border-ink bg-paper pb-[env(safe-area-inset-bottom)] text-center font-bold md:hidden"
    >
      {items.map((item) => {
        const href = item === "home" ? `/${locale}/` : `/${locale}/${item}/`;
        return (
          <Link
            key={item}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            className="py-3 aria-[current=page]:bg-sun aria-[current=page]:text-on-block"
          >
            {t(item)}
          </Link>
        );
      })}
    </nav>
  );
}
