import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { EmptyPage } from "../../../components/empty-page";

export default function Page({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("developers");
  return (
    <EmptyPage title={t("title")} tone="sun">
      <p>{t("body")}</p>
    </EmptyPage>
  );
}
