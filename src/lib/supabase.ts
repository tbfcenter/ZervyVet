import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createDemoSupabaseClient,
  isDemoModeEnabled,
} from "@/lib/demo-supabase";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export function isRealSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes("your-project-id") &&
      !supabaseAnonKey.includes("your-anon-public-key")
  );
}

export function isDemoModeActive(): boolean {
  return !isRealSupabaseConfigured() && isDemoModeEnabled();
}

export function isSupabaseConfigured(): boolean {
  return isRealSupabaseConfigured() || isDemoModeEnabled();
}

let browserClient: SupabaseClient | null = null;
let demoClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (isRealSupabaseConfigured()) {
    if (!browserClient) {
      browserClient = createClient(supabaseUrl, supabaseAnonKey);
    }
    return browserClient;
  }

  if (isDemoModeEnabled()) {
    if (!demoClient) {
      demoClient = createDemoSupabaseClient();
    }
    return demoClient;
  }

  return null;
}
