import * as React from "react";
import { cn } from "@/lib/utils";

type BadgeTone = "neutral" | "brand" | "danger";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[#ECF1F5] text-[#0F766E]",
  brand: "bg-[#0D9488]/15 text-[#0F766E]",
  danger: "bg-red-50 text-red-700",
};

export function Badge({
  className,
  tone = "neutral",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-xs font-semibold",
        TONE_CLASSES[tone],
        className
      )}
      {...props}
    />
  );
}
