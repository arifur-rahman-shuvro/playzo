import type { HTMLAttributes } from "react";

const tones = {
  coral: "bg-coral text-on-block",
  sun: "bg-sun text-on-block",
  teal: "bg-teal text-on-block",
  lilac: "bg-lilac text-on-block",
  panel: "bg-panel text-panel-ink",
  outline: "border-3 border-dashed border-ink",
} as const;

export function Block({
  tone,
  className = "",
  ...props
}: HTMLAttributes<HTMLDivElement> & { tone: keyof typeof tones }) {
  const bright = tone !== "panel" && tone !== "outline";
  return (
    <div
      data-on-block={bright ? "" : undefined}
      data-on-panel={tone === "panel" ? "" : undefined}
      className={`rounded-block p-6 sm:p-8 ${tones[tone]} ${className}`}
      {...props}
    />
  );
}
