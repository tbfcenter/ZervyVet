import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface ModulePlaceholderProps {
  title: string;
  step: string;
  description: string;
  plannedFeatures: string[];
}

export function ModulePlaceholder({
  title,
  step,
  plannedFeatures,
}: ModulePlaceholderProps) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardBody className="space-y-5 p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#042130]">{title}</h2>
          <Badge tone="brand">{step}</Badge>
        </div>

        <ul className="space-y-2 border-t border-[#E5E5E5] pt-4 text-sm text-[#535862]">
          {plannedFeatures.map((feature) => (
            <li key={feature} className="flex items-start gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0D9488]" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>

        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[45px] bg-[#0F766E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#115E59]"
        >
          <ArrowLeft className="h-4 w-4" />
          กลับหน้าหลัก
        </Link>
      </CardBody>
    </Card>
  );
}
