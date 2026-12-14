"use client";

import { useMemo, useState } from "react";
import { Check, PawPrint, Search, X } from "lucide-react";

export interface PickablePet {
  id: string;
  name: string;
  hn_code?: string | null;
  species?: string | null;
  owners?: {
    id?: string;
    full_name?: string | null;
    phone?: string | null;
  } | null;
}

export function PetSearchPicker({
  pets,
  value,
  onChange,
  label = "สัตว์เลี้ยง / เจ้าของ *",
  placeholder = "พิมพ์ค้นหาชื่อสัตว์, HN, ชื่อเจ้าของ หรือเบอร์โทร...",
}: {
  pets: PickablePet[];
  value: string;
  onChange: (petId: string) => void;
  label?: string;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const selectedPet = useMemo(
    () => pets.find((p) => p.id === value) ?? null,
    [pets, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pets.slice(0, 12);
    return pets
      .filter((p) => {
        const hay = [
          p.name,
          p.hn_code ?? "",
          p.owners?.full_name ?? "",
          p.owners?.phone ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 15);
  }, [pets, query]);

  return (
    <div className="relative">
      <label className="mb-1 block text-xs font-semibold text-[#042130]">
        {label}
      </label>

      {selectedPet ? (
        <div className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-[#0D9488] bg-[#F0FDFA] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <PawPrint className="h-4 w-4 shrink-0 text-[#0D9488]" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#042130]">
                {selectedPet.name}
                {selectedPet.hn_code ? ` (${selectedPet.hn_code})` : ""}
              </p>
              <p className="truncate text-[11px] text-[#0F766E]">
                เจ้าของ: {selectedPet.owners?.full_name ?? "-"}
                {selectedPet.owners?.phone ? ` · ${selectedPet.owners.phone}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onChange("");
              setQuery("");
              setOpen(true);
            }}
            aria-label="เปลี่ยนสัตว์เลี้ยง"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#0F766E] hover:bg-[#CCFBF1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#666666]" />
            <input
              type="text"
              value={query}
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              placeholder={placeholder}
              className="min-h-[44px] w-full rounded-lg border border-[#CCCCCC] bg-white pl-9 pr-3 text-sm text-[#101314] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          {open && (
            <div className="mt-1 max-h-52 overflow-y-auto rounded-xl border border-[#E5E5E5] bg-white shadow-lg">
              {filtered.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-[#666666]">
                  ไม่พบสัตว์เลี้ยงที่ตรงกับคำค้นหา
                </p>
              ) : (
                <ul className="divide-y divide-[#F1F5F9]">
                  {filtered.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onChange(p.id);
                          setQuery("");
                          setOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-[#F0FDFA]"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#042130]">
                            {p.name}{" "}
                            {p.hn_code && (
                              <span className="text-xs font-normal text-[#666666]">
                                ({p.hn_code})
                              </span>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-[#535862]">
                            เจ้าของ: {p.owners?.full_name ?? "-"}
                            {p.owners?.phone ? ` · ${p.owners.phone}` : ""}
                          </p>
                        </div>
                        {p.id === value && (
                          <Check className="h-4 w-4 shrink-0 text-[#0D9488]" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
