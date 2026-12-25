"use client";

import { useRef, useState } from "react";
import { Mic, MicOff, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { getSupabaseClient } from "@/lib/supabase";
import { parseThaiVoiceToSoap, type ParsedSoapResult } from "@/lib/voice-soap";
import { Button } from "@/components/ui/button";

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceSoapBarProps {
  onApply: (parsed: ParsedSoapResult) => void;
  species?: string;
  breed?: string | null;
  weightKg?: number | null;
}

export function VoiceSoapBar({ onApply, species, breed, weightKg }: VoiceSoapBarProps) {
  const [listening, setListening] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  function toggleListening() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      toast.info("เบราว์เซอร์นี้ไม่รองรับไมค์ พิมพ์สรุปแล้วกดแยกเข้า SOAP ได้เลย");
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "th-TH";
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let full = "";
      for (let i = 0; i < event.results.length; i++) {
        full += event.results[i][0].transcript + " ";
      }
      setTranscript(full.trim());
    };

    rec.onerror = () => {
      setListening(false);
      toast.error("ไม่สามารถรับเสียงจากไมโครโฟนได้");
    };

    rec.onend = () => {
      setListening(false);
    };

    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  function handleParse() {
    if (!transcript.trim()) {
      toast.error("ยังไม่มีข้อความสำหรับแปลงเป็น SOAP");
      return;
    }
    const parsed = parseThaiVoiceToSoap(transcript);
    onApply(parsed);
    toast.success("แยกข้อความเข้าช่อง SOAP เรียบร้อย");
  }

  async function handleAiDraft() {
    if (!transcript.trim()) {
      toast.error("ยังไม่มีข้อความสำหรับให้ AI ร่าง SOAP");
      return;
    }
    setAiLoading(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      const supabase = getSupabaseClient();
      if (supabase) {
        const { data } = await supabase.auth.getSession().catch(() => ({
          data: { session: null },
        }));
        const token = data.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch("/api/ai/soap", {
        method: "POST",
        headers,
        body: JSON.stringify({ transcript, species, breed, weightKg }),
      });
      const json = (await res.json()) as {
        mode?: "gemini" | "openai" | "local_rules";
        soap?: ParsedSoapResult;
        note?: string;
        error?: string;
      };
      if (!res.ok || !json.soap) {
        throw new Error(json.error || "ประมวลผลไม่สำเร็จ");
      }
      onApply(json.soap);
      if (json.mode === "local_rules") {
        toast.info(json.note || "แยกเข้า SOAP ด้วยกฎในเครื่องแล้ว");
      } else {
        toast.success(
          `AI (${json.mode === "gemini" ? "Gemini" : "OpenAI"}) ร่าง SOAP เรียบร้อย`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "เรียกผู้ช่วย AI ไม่สำเร็จ");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-[#99F6E4] bg-[#F6F9FA] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#0F766E]">
          บันทึกเสียง SOAP
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={listening ? "navy" : "outline"}
            size="sm"
            onClick={toggleListening}
          >
            {listening ? (
              <>
                <MicOff className="h-3.5 w-3.5" />
                หยุดฟัง
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" />
                เริ่มพูด
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleParse}
            disabled={!transcript.trim()}
          >
            <Wand2 className="h-3.5 w-3.5" />
            แยกคำทันที
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleAiDraft()}
            disabled={!transcript.trim() || aiLoading}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? "กำลังร่าง..." : "AI ร่าง SOAP"}
          </Button>
        </div>
      </div>

      <textarea
        rows={2}
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="กดเริ่มพูดหรือพิมพ์สรุปอาการ แล้วกดแยกเข้า SOAP..."
        className="w-full rounded-lg border border-[#CCCCCC] bg-white px-3 py-2 text-xs text-[#101314] placeholder:text-[#666666] focus:border-[#0D9488] focus:outline-none"
      />
    </div>
  );
}
