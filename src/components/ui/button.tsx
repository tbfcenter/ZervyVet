import * as React from "react";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "outline" | "ghost" | "navy";
type ButtonSize = "sm" | "md" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#0F766E] text-white border border-[#0F766E] hover:bg-[#115E59] active:bg-[#134E4A]",
  outline:
    "bg-white text-[#0F766E] border border-[#0F766E] hover:bg-[#F6F9FA]",
  ghost:
    "bg-transparent text-[#535862] border border-transparent hover:bg-[#ECF1F5] hover:text-[#101314]",
  navy:
    "bg-[#042130] text-white border border-[#042130] hover:bg-[#0B3347]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-[36px] px-4 py-1.5 text-xs font-semibold rounded-[45px]",
  md: "min-h-[44px] px-5 py-2 text-sm font-semibold rounded-[45px]",
  icon: "h-11 w-11 p-0 rounded-full",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
