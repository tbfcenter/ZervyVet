import { ClinicProvider } from "@/contexts/clinic-context";
import { ClinicShell } from "@/components/layout/clinic-shell";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClinicProvider>
      <ClinicShell>{children}</ClinicShell>
    </ClinicProvider>
  );
}
