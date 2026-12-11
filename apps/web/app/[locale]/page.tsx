import { Block, SearchField } from "@playzo/ui";
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";

const planned = [
  ["quick", "teal"],
  ["two", "sun"],
  ["data", "lilac"],
  ["all", "outline"],
] as const;

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("home");

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Block tone="coral" className="flex min-h-80 flex-col justify-between gap-8 lg:col-span-8">
        <h1 className="max-w-[9em] text-5xl font-bold leading-tight sm:text-7xl lg:text-8xl lg:leading-[1.05]">
          {t("title")}
        </h1>
        <SearchField
          action={`/${locale}/discover/`}
          label={t("searchLabel")}
          placeholder={t("searchPlaceholder")}
          submit={t("search")}
        />
      </Block>
      <Block tone="panel" className="flex flex-col justify-end gap-3 lg:col-span-4">
        <svg width="110" height="110" viewBox="0 0 110 110" aria-hidden="true">
          <rect x="4" y="4" width="48" height="48" rx="12" fill="var(--sun)" />
          <circle cx="82" cy="28" r="24" fill="var(--teal)" />
          <path d="M28 60l26 46H2z" fill="var(--coral)" />
          <rect x="60" y="60" width="46" height="46" rx="23" fill="var(--panel-ink)" />
        </svg>
        <h2 className="text-3xl font-bold leading-tight">{t("emptyTitle")}</h2>
        <p className="text-lg">{t("emptyBody")}</p>
      </Block>
      <section className="lg:col-span-12">
        <h2 className="mb-3 mt-2 text-2xl font-bold">{t("planned")}</h2>
        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {planned.map(([key, tone]) => (
            <li key={key}>
              <Block tone={tone} className="h-36 text-2xl font-bold">
                {t(key)}
              </Block>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
