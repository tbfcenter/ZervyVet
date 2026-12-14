"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  CalendarCheck,
  PawPrint,
  ShieldCheck,
} from "lucide-react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import { formatThaiDate } from "@/lib/utils";
import type { Appointment, Owner, Pet, VaccineRecord } from "@/types/database";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PetDetail extends Pet {
  owners?: Pick<Owner, "full_name" | "phone"> | null;
}

export default function PetParentPortalPage() {
  const params = useParams<{ hn: string }>();
  const hnCode = decodeURIComponent(params?.hn ?? "");
  const configured = isSupabaseConfigured();

  const [pet, setPet] = useState<PetDetail | null>(null);
  const [vaccines, setVaccines] = useState<VaccineRecord[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(configured);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !hnCode) {
      setLoading(false);
      return;
    }

    void (async () => {
      setLoading(true);
      // Prefer RLS-safe RPC get_pet_passport if available on production Supabase
      const rpcRes =
        typeof supabase.rpc === "function"
          ? await supabase.rpc("get_pet_passport", { p_hn_code: hnCode })
          : { data: null, error: new Error("no rpc") };

      if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
        const payload = rpcRes.data as {
          pet?: PetDetail | null;
          vaccines?: VaccineRecord[];
          appointments?: Appointment[];
        };
        if (payload.pet) {
          setPet(payload.pet);
          setVaccines(payload.vaccines ?? []);
          setAppointments(
            payload.pet.status === "deceased" ? [] : (payload.appointments ?? [])
          );
          setLoading(false);
          return;
        }
      }

      // Fallback for demo mode / pre-migration
      const { data: petData } = await supabase
        .from("pets")
        .select("*, owners:owner_id (full_name, phone)")
        .eq("hn_code", hnCode)
        .maybeSingle();

      if (petData) {
        const found = petData as PetDetail;
        setPet(found);

        const [vacRes, apptRes] = await Promise.all([
          supabase
            .from("vaccine_records")
            .select("*")
            .eq("pet_id", found.id)
            .order("administered_date", { ascending: false }),
          found.status === "deceased"
            ? Promise.resolve({ data: [], error: null })
            : supabase
                .from("appointments")
                .select("*")
                .eq("pet_id", found.id)
                .gte("appointment_date", new Date().toISOString().slice(0, 10))
                .neq("status", "cancelled")
                .order("appointment_date", { ascending: true }),
        ]);

        if (!vacRes.error) setVaccines((vacRes.data ?? []) as VaccineRecord[]);
        if (!apptRes.error) setAppointments((apptRes.data ?? []) as Appointment[]);
      }
      setLoading(false);
    })();
  }, [hnCode]);

  return (
    <div className="min-h-screen bg-[#F6F9FA] px-4 py-8">
      <div className="mx-auto max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#042130] text-[#0D9488]">
              <PawPrint className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#042130]">
                สมุดวัคซีนดิจิทัล
              </h1>
              <p className="text-xs text-[#666666]">ประวัติวัคซีนและนัดหมาย</p>
            </div>
          </div>

          <Link
            href="/book"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[45px] bg-[#0F766E] px-4 text-xs font-semibold text-white hover:bg-[#0D4466]"
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            จองคิวออนไลน์
          </Link>
        </div>

        {loading ? (
          <Card>
            <CardBody className="py-10 text-center text-sm text-[#666666]">
              กำลังโหลดข้อมูลสัตว์เลี้ยง...
            </CardBody>
          </Card>
        ) : !pet ? (
          <Card>
            <CardBody className="py-10 text-center text-sm text-[#666666]">
              ไม่พบข้อมูลสมุดวัคซีนสำหรับรหัส {hnCode}
            </CardBody>
          </Card>
        ) : (
          <>
            <Card>
              <CardBody className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#ECF1F5] text-[#0F766E]">
                  {pet.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={pet.photo_url}
                      alt={pet.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <PawPrint className="h-7 w-7" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-[#042130]">
                      {pet.name}
                    </h2>
                    <Badge tone="brand">{pet.hn_code}</Badge>
                  </div>
                  <p className="text-xs text-[#535862]">
                    {pet.breed || pet.species} · น้ำหนัก{" "}
                    {pet.weight_kg != null ? `${pet.weight_kg} กก.` : "-"}
                  </p>
                  <p className="text-xs text-[#666666]">
                    เจ้าของ: {pet.owners?.full_name ?? "-"}
                  </p>
                </div>
              </CardBody>
              {pet.status === "deceased" && (
                <div className="border-t border-[#E5E5E5] bg-[#F6F9FA] px-5 py-2.5 text-xs font-medium text-[#535862]">
                  อยู่ในความทรงจำ · ระบบหยุดการแจ้งเตือนนัดหมายและวัคซีนอัตโนมัติแล้ว
                </div>
              )}
              {pet.allergies && (
                <div className="border-t border-red-100 bg-red-50 px-5 py-2.5 text-xs font-semibold text-red-700">
                  <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                  แพ้ยา: {pet.allergies}
                </div>
              )}
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#0D9488]" />
                  <h3 className="text-sm font-bold text-[#042130]">
                    นัดหมายที่กำลังจะถึง ({appointments.length})
                  </h3>
                </div>
              </CardHeader>
              <CardBody>
                {appointments.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[#666666]">
                    ไม่มีนัดหมายล่วงหน้า
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E5E5E5] text-sm">
                    {appointments.map((a) => (
                      <li key={a.id} className="flex items-center justify-between py-2.5">
                        <span className="font-semibold text-[#042130]">
                          {a.reason || a.queue_type}
                        </span>
                        <Badge tone="brand">
                          {formatThaiDate(a.appointment_date)}{" "}
                          {a.appointment_time?.slice(0, 5) || ""}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0D9488]" />
                  <h3 className="text-sm font-bold text-[#042130]">
                    ประวัติวัคซีนและป้องกันพยาธิ ({vaccines.length})
                  </h3>
                </div>
              </CardHeader>
              <CardBody>
                {vaccines.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[#666666]">
                    ยังไม่มีบันทึกวัคซีน
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E5E5E5] text-xs">
                    {vaccines.map((v) => (
                      <li key={v.id} className="space-y-1 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#042130]">
                            {v.vaccine_name}
                          </span>
                          <span className="text-[#666666]">
                            {formatThaiDate(v.administered_date)}
                          </span>
                        </div>
                        {pet.status !== "deceased" && v.next_due_date && (
                          <p className="text-[#0F766E]">
                            นัดกระตุ้นถัดไป: {formatThaiDate(v.next_due_date)}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
