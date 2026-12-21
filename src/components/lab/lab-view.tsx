"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Database,
  FlaskConical,
  Plus,
  Search,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  getLabMetricsForSpecies,
  SPECIES_TH_LABEL,
} from "@/lib/lab-reference";
import { formatThaiDate } from "@/lib/utils";
import type { LabResult, LabType, Pet, PetSpecies, Visit } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { LabTrendChart, type TrendPoint } from "./lab-trend-chart";

interface LabWithRel extends LabResult {
  pets?: Pick<Pet, "id" | "name" | "hn_code" | "species"> | null;
  visits?: Pick<Visit, "id" | "visit_no"> | null;
}

export function LabView() {
  const configured = isSupabaseConfigured();
  const [results, setResults] = useState<LabWithRel[]>([]);
  const [visits, setVisits] = useState<
    Array<Visit & { pets?: Pick<Pet, "name" | "hn_code" | "species"> | null }>
  >([]);
  const [loading, setLoading] = useState<boolean>(configured);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [viewTab, setViewTab] = useState<"list" | "trend">("list");

  // Trend chart selection
  const [trendPetId, setTrendPetId] = useState("");
  const [trendMetricKey, setTrendMetricKey] = useState("CREA");

  // Add modal
  const [addOpen, setAddOpen] = useState(false);
  const [visitId, setVisitId] = useState("");
  const [labType, setLabType] = useState<LabType>("cbc");
  const [metricValues, setMetricValues] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const [labRes, visitRes] = await Promise.all([
      supabase
        .from("lab_results")
        .select(
          "*, pets:pet_id (id, name, hn_code, species), visits:visit_id (id, visit_no)"
        )
        .order("performed_at", { ascending: false })
        .limit(120),
      supabase
        .from("visits")
        .select("*, pets:pet_id (name, hn_code, species)")
        .order("created_at", { ascending: false })
        .limit(80),
    ]);

    if (!labRes.error) {
      const list = (labRes.data ?? []) as LabWithRel[];
      setResults(list);
      setTrendPetId((prev) =>
        prev || (list[0]?.pet_id ?? "")
      );
    }
    if (!visitRes.error) {
      setVisits(
        (visitRes.data ?? []) as Array<
          Visit & { pets?: Pick<Pet, "name" | "hn_code" | "species"> | null }
        >
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return results.filter((r) => {
      if (typeFilter !== "all" && r.lab_type !== typeFilter) return false;
      if (!q) return true;
      const hay = [
        r.pets?.name ?? "",
        r.pets?.hn_code ?? "",
        r.visits?.visit_no ?? "",
        r.lab_type,
        r.summary ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [results, searchQuery, typeFilter]);

  const uniquePets = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; hn_code: string; species: PetSpecies }
    >();
    for (const r of results) {
      if (r.pets && !map.has(r.pets.id)) {
        map.set(r.pets.id, {
          id: r.pets.id,
          name: r.pets.name,
          hn_code: r.pets.hn_code,
          species: (r.pets.species ?? "dog") as PetSpecies,
        });
      }
    }
    return Array.from(map.values());
  }, [results]);

  const selectedTrendPet =
    uniquePets.find((p) => p.id === trendPetId) ?? uniquePets[0] ?? null;

  const trendMetricsList = useMemo(
    () => getLabMetricsForSpecies(selectedTrendPet?.species ?? "dog"),
    [selectedTrendPet?.species]
  );

  const selectedTrendMetric =
    trendMetricsList.find((m) => m.key === trendMetricKey) ?? trendMetricsList[0];

  const trendPoints = useMemo<TrendPoint[]>(() => {
    if (!selectedTrendPet) return [];
    const pts: TrendPoint[] = [];
    for (const r of results) {
      if (r.pet_id !== selectedTrendPet.id) continue;
      const json = (r.results_json ?? {}) as Record<string, unknown>;
      const raw = json[selectedTrendMetric.key];
      if (raw != null && raw !== "" && !Number.isNaN(Number(raw))) {
        pts.push({
          dateIso: r.performed_at,
          value: Number(raw),
          visitNo: r.visits?.visit_no,
        });
      }
    }
    return pts;
  }, [results, selectedTrendPet, selectedTrendMetric.key]);

  const selectedAddVisit = visits.find((v) => v.id === visitId) ?? null;
  const addSpecies = (selectedAddVisit?.pets?.species ?? "dog") as PetSpecies;
  const addFormMetrics = useMemo(
    () => getLabMetricsForSpecies(addSpecies),
    [addSpecies]
  );

  async function handleSaveLab(e: React.FormEvent) {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const visit = visits.find((v) => v.id === visitId);
    if (!supabase || !visit) return;

    setSaving(true);
    try {
      let attachmentUrl: string | null = null;
      if (file) {
        const ext = file.name.split(".").pop() || "jpg";
        const filePath = `labs/${visit.id}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("clinic-media")
          .upload(filePath, file, { upsert: true });
        if (upErr) throw new Error(upErr.message);
        const { data: pub } = supabase.storage
          .from("clinic-media")
          .getPublicUrl(filePath);
        attachmentUrl = pub.publicUrl;
      }

      const parsedJson: Record<string, number> = {};
      for (const [k, v] of Object.entries(metricValues)) {
        if (v.trim() !== "" && !Number.isNaN(Number(v))) {
          parsedJson[k] = Number(v);
        }
      }

      const { error } = await supabase.from("lab_results").insert({
        visit_id: visit.id,
        pet_id: visit.pet_id,
        lab_type: labType,
        results_json: parsedJson,
        summary: summary.trim() || null,
        attachment_url: attachmentUrl,
      });

      if (error) throw new Error(error.message);
      toast.success("บันทึกผล Lab / X-Ray แล้ว");
      setAddOpen(false);
      setMetricValues({});
      setSummary("");
      setFile(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกผล Lab ไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1253px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-[#0D9488]" />
            <h2 className="text-lg font-bold text-[#042130]">
              ผลตรวจ Lab & X-Ray ({filteredResults.length})
            </h2>
          </div>

          <div className="inline-flex rounded-[45px] border border-[#E5E5E5] bg-white p-1">
            <button
              type="button"
              onClick={() => setViewTab("list")}
              className={`min-h-[34px] rounded-[45px] px-3.5 text-xs font-semibold ${
                viewTab === "list" ? "bg-[#0F766E] text-white" : "text-[#535862]"
              }`}
            >
              รายการผลตรวจ
            </button>
            <button
              type="button"
              onClick={() => setViewTab("trend")}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[45px] px-3.5 text-xs font-semibold ${
                viewTab === "trend" ? "bg-[#0F766E] text-white" : "text-[#535862]"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              กราฟแนวโน้ม (สุนัข/แมว)
            </button>
          </div>
        </div>

        <Button type="button" onClick={() => setAddOpen(true)} disabled={!configured}>
          <Plus className="h-4 w-4" />
          บันทึกผล Lab / X-Ray
        </Button>
      </div>

      {!configured && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#99F6E4] bg-white px-4 py-3 text-sm text-[#535862]"
        >
          <Database className="h-4 w-4 shrink-0 text-[#0D9488]" />
          <span>ยังไม่ได้เชื่อมต่อฐานข้อมูล</span>
        </div>
      )}

      {/* TAB: Trend Chart */}
      {viewTab === "trend" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#042130]">
                  กราฟแนวโน้มผลเลือดแยกเกณฑ์ตามชนิดสัตว์
                </h3>
                <p className="text-xs text-[#535862]">
                  แถบสีเขียวมิ้นต์คือช่วงค่าปกติของชนิดสัตว์นั้น · จุดสีแดงคือค่าที่อยู่นอกเกณฑ์
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="เลือกสัตว์เลี้ยง"
                  value={selectedTrendPet?.id ?? ""}
                  onChange={(e) => setTrendPetId(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold text-[#042130]"
                >
                  {uniquePets.length === 0 ? (
                    <option value="">ยังไม่มีผลตรวจ</option>
                  ) : (
                    uniquePets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.hn_code}) · {SPECIES_TH_LABEL[p.species] ?? "สัตว์เลี้ยง"}
                      </option>
                    ))
                  )}
                </select>
                <select
                  aria-label="เลือกค่าผลเลือด"
                  value={trendMetricKey}
                  onChange={(e) => setTrendMetricKey(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-xs font-semibold text-[#042130]"
                >
                  {trendMetricsList.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label} ({m.unit})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            {selectedTrendPet ? (
              <LabTrendChart metric={selectedTrendMetric} points={trendPoints} />
            ) : (
              <p className="py-10 text-center text-sm text-[#666666]">
                ยังไม่มีผลตรวจเลือดสำหรับพล็อตกราฟแนวโน้ม
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {/* TAB: List View */}
      {viewTab === "list" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อสัตว์, HN, เลข VN หรือสรุปผล..."
                className="pl-9"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="min-h-[44px] rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#042130]"
            >
              <option value="all">ทุกประเภท</option>
              <option value="cbc">CBC</option>
              <option value="chemistry">Blood Chemistry</option>
              <option value="xray">X-Ray</option>
              <option value="ultrasound">Ultrasound</option>
              <option value="blood_parasite">Blood Parasite</option>
              <option value="urinalysis">Urinalysis</option>
            </select>
          </div>

          {loading ? (
            <p className="py-8 text-center text-xs text-[#666666]">กำลังโหลด...</p>
          ) : filteredResults.length === 0 ? (
            <Card>
              <CardBody className="py-10 text-center text-sm text-[#666666]">
                {results.length === 0
                  ? "ยังไม่มีผลตรวจ Lab / X-Ray"
                  : "ไม่พบผลตรวจที่ตรงกับคำค้นหา"}
              </CardBody>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredResults.map((res) => {
                const json = (res.results_json ?? {}) as Record<string, number>;
                const species = (res.pets?.species ?? "dog") as PetSpecies;
                const metrics = getLabMetricsForSpecies(species);
                return (
                  <Card key={res.id}>
                    <CardHeader>
                      <div>
                        <p className="text-sm font-bold text-[#042130]">
                          {res.pets?.name ?? "-"} ({res.pets?.hn_code ?? "-"})
                        </p>
                        <p className="text-xs text-[#666666]">
                          {SPECIES_TH_LABEL[species] ?? "สัตว์เลี้ยง"} ·{" "}
                          {res.visits?.visit_no ?? "-"} ·{" "}
                          {formatThaiDate(res.performed_at)}
                        </p>
                      </div>
                      <Badge tone="brand">{res.lab_type.toUpperCase()}</Badge>
                    </CardHeader>

                    <CardBody className="space-y-3">
                      {Object.keys(json).length > 0 && (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {metrics
                            .filter((m) => json[m.key] != null)
                            .map((m) => {
                              const val = Number(json[m.key]);
                              const abnormal = val < m.min || val > m.max;
                              return (
                                <div
                                  key={m.key}
                                  className={`rounded-lg border px-2.5 py-2 text-xs ${
                                    abnormal
                                      ? "border-red-300 bg-red-50 text-red-800"
                                      : "border-[#E5E5E5] bg-[#F6F9FA] text-[#042130]"
                                  }`}
                                >
                                  <p className="font-bold">{m.label}</p>
                                  <p className="text-sm font-extrabold">
                                    {val}{" "}
                                    <span className="text-[10px] font-normal">
                                      {m.unit}
                                    </span>
                                  </p>
                                  <p className="text-[10px] opacity-75">
                                    ปกติ{SPECIES_TH_LABEL[species]} {m.min}-{m.max}
                                  </p>
                                </div>
                              );
                            })}
                        </div>
                      )}

                      {res.summary && (
                        <p className="text-xs text-[#535862]">{res.summary}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {res.attachment_url && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(res.attachment_url)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[45px] border border-[#0F766E] px-3.5 py-1 text-xs font-semibold text-[#0F766E] hover:bg-[#F6F9FA]"
                          >
                            <ZoomIn className="h-3.5 w-3.5" />
                            ดูภาพ X-Ray / ไฟล์แนบ
                          </button>
                        )}
                        {res.pets && Object.keys(json).length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTrendPetId(res.pets!.id);
                              setViewTab("trend");
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[45px] border border-[#CCCCCC] px-3.5 py-1 text-xs font-semibold text-[#042130] hover:border-[#0D9488]"
                          >
                            <Activity className="h-3.5 w-3.5 text-[#0D9488]" />
                            ดูกราฟแนวโน้ม
                          </button>
                        )}
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Add Lab Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="sf-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#042130]">
                  บันทึกผล Lab & X-Ray
                </h3>
                {selectedAddVisit?.pets && (
                  <p className="text-xs text-[#0F766E]">
                    ใช้เกณฑ์ค่าปกติสำหรับ: {SPECIES_TH_LABEL[addSpecies] ?? "สัตว์เลี้ยง"}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLab} className="space-y-4 p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">เคสตรวจ *</label>
                  <select
                    required
                    value={visitId}
                    onChange={(e) => setVisitId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                  >
                    <option value="">เลือกเคส...</option>
                    {visits.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.visit_no} · {v.pets?.name ?? "-"} (
                        {SPECIES_TH_LABEL[(v.pets?.species ?? "dog") as PetSpecies]})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">ประเภท</label>
                  <select
                    value={labType}
                    onChange={(e) => setLabType(e.target.value as LabType)}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm"
                  >
                    <option value="cbc">CBC</option>
                    <option value="chemistry">Blood Chemistry</option>
                    <option value="xray">X-Ray</option>
                    <option value="ultrasound">Ultrasound</option>
                    <option value="blood_parasite">Blood Parasite</option>
                    <option value="urinalysis">Urinalysis</option>
                  </select>
                </div>
              </div>

              {(labType === "cbc" || labType === "chemistry") && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {addFormMetrics.map((m) => (
                    <div key={m.key}>
                      <label className="mb-1 block text-xs font-semibold">
                        {m.label}{" "}
                        <span className="font-normal text-[#666666]">
                          ({m.min}-{m.max})
                        </span>
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        value={metricValues[m.key] ?? ""}
                        onChange={(e) =>
                          setMetricValues((prev) => ({
                            ...prev,
                            [m.key]: e.target.value,
                          }))
                        }
                        placeholder={m.unit}
                      />
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold">สรุปผล</label>
                <Input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="สรุปผลตรวจจากสัตวแพทย์"
                />
              </div>

              <div>
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[45px] border border-[#0F766E] px-4 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#F6F9FA]">
                  <Upload className="h-3.5 w-3.5" />
                  {file ? file.name : "แนบภาพ X-Ray / ไฟล์ PDF"}
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddOpen(false)}
                >
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "กำลังบันทึก..." : "บันทึก"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Modal for X-Ray */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/90 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="ปิดภาพขยาย"
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-6 w-6" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="ภาพ X-Ray ขยายใหญ่"
            className="max-h-[88vh] max-w-[92vw] rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
