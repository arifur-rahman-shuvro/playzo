import { Block } from "@playzo/ui";
import type { ReactNode } from "react";

export function EmptyPage({
  title,
  tone,
  children,
}: {
  title: string;
  tone: "teal" | "sun" | "lilac" | "coral";
  children: ReactNode;
}) {
  return (
    <Block tone={tone} className="flex min-h-72 flex-col justify-end gap-3">
      <h1 className="text-4xl font-bold leading-tight sm:text-6xl">{title}</h1>
      <div className="max-w-prose text-lg">{children}</div>
    </Block>
  );
}
