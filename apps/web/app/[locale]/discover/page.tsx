import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { Suspense, use } from "react";
import { DiscoverStatus } from "../../../components/discover-status";
import { EmptyPage } from "../../../components/empty-page";

export default function Page({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("discover");
  return (
    <EmptyPage title={t("title")} tone="coral">
      <Suspense fallback={<p>{t("empty")}</p>}>
        <DiscoverStatus />
      </Suspense>
    </EmptyPage>
  );
}
