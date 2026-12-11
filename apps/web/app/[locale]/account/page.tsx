import { Block } from "@playzo/ui";
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { AccountPanel } from "../../../components/account-panel";

export default function Page({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("account");
  return (
    <Block tone="panel" className="flex min-h-72 flex-col gap-5 text-lg">
      <h1 className="text-4xl font-bold sm:text-6xl">{t("title")}</h1>
      <AccountPanel />
    </Block>
  );
}
