import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(
          "min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#CCCCCC] bg-white px-3.5 py-2 text-sm text-[#101314] placeholder:text-[#666666] focus:border-[#0D9488] focus:outline-none",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
