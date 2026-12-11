"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";

export function DiscoverStatus() {
  const t = useTranslations("discover");
  const query = useSearchParams().get("q")?.trim().slice(0, 80);
  return <p>{query ? t("noResults", { query }) : t("empty")}</p>;
}
