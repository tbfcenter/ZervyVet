export interface HomeCareInput {
  clinicName: string;
  petName: string;
  hnCode: string;
  visitNo: string;
  diagnosis?: string | null;
  plan?: string | null;
  nextVisitDateLabel?: string | null;
  items?: Array<{
    item_name: string;
    quantity: number;
    unit: string;
    usage_instruction?: string | null;
  }>;
  portalUrl?: string | null;
}

/**
 * สร้างข้อความ "ใบคำแนะนำดูแลสัตว์ป่วยกลับบ้าน" ที่อ่านง่ายสำหรับเจ้าของสัตว์เลี้ยง
 * พร้อมส่งเข้า LINE หรือคัดลอกได้ใน 1 คลิก
 */
export function buildHomeCareSummary(input: HomeCareInput): string {
  const lines: string[] = [
    `📋 สรุปการดูแลน้อง${input.petName} (${input.hnCode})`,
    `โดย ${input.clinicName || "Zervy Vet"} · เคส ${input.visitNo}`,
    "",
  ];

  if (input.diagnosis?.trim()) {
    lines.push(`🩺 การวินิจฉัย: ${input.diagnosis.trim()}`);
  }
  if (input.plan?.trim()) {
    lines.push(`📝 คำแนะนำการดูแล: ${input.plan.trim()}`);
  }

  const meds = (input.items ?? []).filter(
    (it) => it.usage_instruction?.trim() || it.item_name.trim()
  );
  if (meds.length > 0) {
    lines.push("", "💊 ยาและรายการกลับบ้าน:");
    meds.forEach((m, idx) => {
      const usage = m.usage_instruction?.trim()
        ? ` — ${m.usage_instruction.trim()}`
        : "";
      lines.push(`${idx + 1}. ${m.item_name} (${m.quantity} ${m.unit})${usage}`);
    });
  }

  if (input.nextVisitDateLabel?.trim()) {
    lines.push("", `📅 นัดหมายครั้งถัดไป: ${input.nextVisitDateLabel.trim()}`);
  }

  lines.push(
    "",
    "⚠️ หากพบอาการผิดปกติ เช่น ซึมมาก อาเจียนต่อเนื่อง หายใจลำบาก หรือแพ้ยา กรุณาติดต่อคลินิกทันทีค่ะ"
  );

  if (input.portalUrl?.trim()) {
    lines.push(`🔗 สมุดสุขภาพดิจิทัล: ${input.portalUrl.trim()}`);
  }

  return lines.join("\n");
}
