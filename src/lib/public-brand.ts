import type { SupabaseClient } from "@supabase/supabase-js";

export interface PublicClinicBrand {
  clinic_name: string;
  logo_url: string | null;
  phone: string | null;
  address: string | null;
}

const DEFAULT_BRAND: PublicClinicBrand = {
  clinic_name: "Zervy Vet",
  logo_url: null,
  phone: null,
  address: null,
};

/**
 * Loads non-sensitive public clinic branding via Phase 8 RPC `get_public_clinic_brand()`,
 * falling back cleanly to `clinic_settings` select for Demo Mode or pre-Phase-8 databases.
 */
export async function fetchPublicClinicBrand(
  supabase: SupabaseClient
): Promise<PublicClinicBrand> {
  if (typeof supabase.rpc === "function") {
    const rpcRes = await supabase.rpc("get_public_clinic_brand");
    if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
      const d = rpcRes.data as Partial<PublicClinicBrand>;
      return {
        clinic_name: d.clinic_name || "Zervy Vet",
        logo_url: d.logo_url ?? null,
        phone: d.phone ?? null,
        address: d.address ?? null,
      };
    }
  }

  const { data } = await supabase
    .from("clinic_settings")
    .select("clinic_name, logo_url, phone, address")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return DEFAULT_BRAND;
  const row = data as Partial<PublicClinicBrand>;
  return {
    clinic_name: row.clinic_name || "Zervy Vet",
    logo_url: row.logo_url ?? null,
    phone: row.phone ?? null,
    address: row.address ?? null,
  };
}
