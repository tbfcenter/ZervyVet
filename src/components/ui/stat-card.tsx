import * as React from "react";
import { Card } from "@/components/ui/card";

interface StatCardProps {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  unit?: string;
}

export function StatCard({ label, value, icon: Icon, unit }: StatCardProps) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#535862]">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF1F5] text-[#0F766E]">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-2xl font-bold tracking-tight text-[#042130]">
          {value}
        </span>
        {unit && <span className="text-xs font-medium text-[#666666]">{unit}</span>}
      </div>
    </Card>
  );
}
