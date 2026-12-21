import { getSupabaseClient } from "@/lib/supabase";

export async function sendLineNotification(params: {
  lineUserId?: string | null;
  recipientLabel: string;
  message: string;
  refType?: string;
  refId?: string;
}): Promise<{ ok: boolean; status: "sent" | "simulated" | "failed"; note?: string }> {
  try {
    const supabase = getSupabaseClient();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (supabase?.auth && typeof supabase.auth.getSession === "function") {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = (sessionData?.session as { access_token?: string } | null)
        ?.access_token;
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
    }

    const res = await fetch("/api/notify/line", {
      method: "POST",
      headers,
      body: JSON.stringify({
        lineUserId: params.lineUserId ?? undefined,
        recipientLabel: params.recipientLabel,
        message: params.message,
      }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      status: "sent" | "simulated" | "failed";
      note?: string;
      error?: string;
    };

    if (supabase) {
      await supabase.from("notification_logs").insert({
        channel: "line",
        recipient: params.recipientLabel,
        message: params.message,
        ref_type: params.refType ?? null,
        ref_id: params.refId ?? null,
        status: data.status ?? (data.ok ? "sent" : "failed"),
        error_message: data.error ?? data.note ?? null,
      });
    }

    return {
      ok: data.ok,
      status: data.status ?? "simulated",
      note: data.note ?? data.error,
    };
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      note: err instanceof Error ? err.message : "เชื่อมต่อ LINE API ไม่สำเร็จ",
    };
  }
}
