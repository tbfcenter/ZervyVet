"use client";

import { useEffect, useState } from "react";
import { Upload, X } from "lucide-react";
import type { Pet, PetGender, PetSpecies, PetStatus } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface PetFormValues {
  name: string;
  species: PetSpecies;
  breed: string;
  gender: PetGender;
  is_neutered: boolean;
  dob: string;
  weight_kg: string;
  allergies: string;
  status: PetStatus;
  deceased_at: string;
  photoFile: File | null;
}

interface PetModalProps {
  open: boolean;
  pet: Pet | null;
  ownerName: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: (values: PetFormValues) => Promise<void>;
}

export function PetModal({
  open,
  pet,
  ownerName,
  saving,
  onClose,
  onSubmit,
}: PetModalProps) {
  const [name, setName] = useState("");
  const [species, setSpecies] = useState<PetSpecies>("dog");
  const [breed, setBreed] = useState("");
  const [gender, setGender] = useState<PetGender>("unknown");
  const [isNeutered, setIsNeutered] = useState(false);
  const [dob, setDob] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [allergies, setAllergies] = useState("");
  const [status, setStatus] = useState<PetStatus>("active");
  const [deceasedAt, setDeceasedAt] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (pet) {
      setName(pet.name);
      setSpecies(pet.species);
      setBreed(pet.breed ?? "");
      setGender(pet.gender ?? "unknown");
      setIsNeutered(Boolean(pet.is_neutered));
      setDob(pet.dob ?? "");
      setWeightKg(pet.weight_kg != null ? String(pet.weight_kg) : "");
      setAllergies(pet.allergies ?? "");
      setStatus(pet.status ?? "active");
      setDeceasedAt(pet.deceased_at ?? "");
      setPhotoFile(null);
      setPreviewUrl(pet.photo_url);
    } else {
      setName("");
      setSpecies("dog");
      setBreed("");
      setGender("unknown");
      setIsNeutered(false);
      setDob("");
      setWeightKg("");
      setAllergies("");
      setStatus("active");
      setDeceasedAt("");
      setPhotoFile(null);
      setPreviewUrl(null);
    }
  }, [open, pet]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setPhotoFile(file);
    if (file) {
      setPreviewUrl(URL.createObjectURL(file));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await onSubmit({
      name: name.trim(),
      species,
      breed: breed.trim(),
      gender,
      is_neutered: isNeutered,
      dob,
      weight_kg: weightKg.trim(),
      allergies: allergies.trim(),
      status,
      deceased_at: status === "deceased" ? deceasedAt : "",
      photoFile,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#042130]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={pet ? "แก้ไขสัตว์เลี้ยง" : "เพิ่มสัตว์เลี้ยงใหม่"}
    >
      <div className="sf-card max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white">
        <div className="flex items-center justify-between border-b border-[#E5E5E5] px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-[#042130]">
              {pet ? `แก้ไขสัตว์เลี้ยง (${pet.hn_code})` : "เพิ่มสัตว์เลี้ยงใหม่"}
            </h2>
            <p className="text-xs text-[#666666]">เจ้าของ: {ownerName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[#535862] hover:bg-[#ECF1F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {/* Photo upload */}
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E5E5E5] bg-[#F6F9FA]">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="รูปสัตว์เลี้ยง"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Upload className="h-5 w-5 text-[#666666]" />
              )}
            </div>
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[45px] border border-[#0F766E] px-4 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#F6F9FA]">
              <Upload className="h-3.5 w-3.5" />
              อัปโหลดรูปสัตว์เลี้ยง
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                ชื่อสัตว์เลี้ยง *
              </label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น มะลิ, โกโก้"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                ชนิดสัตว์
              </label>
              <select
                value={species}
                onChange={(e) => setSpecies(e.target.value as PetSpecies)}
                className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
              >
                <option value="dog">สุนัข</option>
                <option value="cat">แมว</option>
                <option value="exotic">สัตว์พิเศษ</option>
                <option value="other">อื่นๆ</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                สายพันธุ์
              </label>
              <Input
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
                placeholder="เช่น พุดเดิ้ล, สก็อตติชโฟลด์"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                เพศ
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as PetGender)}
                className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
              >
                <option value="male">ผู้</option>
                <option value="female">เมีย</option>
                <option value="unknown">ไม่ระบุ</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                วันเกิด
              </label>
              <Input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#042130]">
                น้ำหนัก (กก.)
              </label>
              <Input
                type="number"
                step="0.1"
                min="0"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="เช่น 4.5"
              />
            </div>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[#101314]">
            <input
              type="checkbox"
              checked={isNeutered}
              onChange={(e) => setIsNeutered(e.target.checked)}
              className="h-4 w-4 rounded border-[#CCCCCC] accent-[#0F766E]"
            />
            ทำหมันแล้ว
          </label>

          <div>
            <label className="mb-1 block text-xs font-semibold text-red-700">
              ประวัติแพ้ยา / ข้อควรระวัง
            </label>
            <Input
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              placeholder="ระบุชื่อยาที่แพ้ (หากไม่มีให้เว้นว่าง)"
            />
          </div>

          {pet && (
            <div className="space-y-3 rounded-xl border border-[#E5E5E5] bg-[#F6F9FA] p-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#042130]">
                    สถานะสัตว์เลี้ยง
                  </label>
                  <select
                    value={status}
                    onChange={(e) => {
                      const next = e.target.value as PetStatus;
                      setStatus(next);
                      if (next === "deceased" && !deceasedAt) {
                        setDeceasedAt(new Date().toISOString().slice(0, 10));
                      }
                    }}
                    className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white px-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
                  >
                    <option value="active">ปกติ (ยังมีชีวิต)</option>
                    <option value="deceased">เสียชีวิต (หยุดเตือนนัด/วัคซีน)</option>
                  </select>
                </div>
                {status === "deceased" && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#042130]">
                      วันที่เสียชีวิต
                    </label>
                    <Input
                      type="date"
                      value={deceasedAt}
                      onChange={(e) => setDeceasedAt(e.target.value)}
                    />
                  </div>
                )}
              </div>
              {status === "deceased" && (
                <p className="text-xs text-[#535862]">
                  เมื่อบันทึก ระบบจะยกเลิกนัดหมายที่ค้างอยู่และหยุดการแจ้งเตือนวัคซีนอัตโนมัติ
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E5E5] pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
