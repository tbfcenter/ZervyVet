import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  buildPaymentBreakdown,
  extractInvoiceChannelAmounts,
} from "@/lib/enterprise-tx";
import {
  getLabMetricsForSpecies,
  getMetricRangeForSpecies,
} from "@/lib/lab-reference";
import { buildKhorYorSummary } from "@/lib/khoryor-export";
import { buildHomeCareSummary } from "@/lib/home-care";
import { parseThaiVoiceToSoap } from "@/lib/voice-soap";
import { numberToThaiBahtText } from "@/lib/thai-baht-text";
import { buildClinicFlexBubble } from "@/lib/line-flex";
import type { Invoice, Product, StockMovement } from "@/types/database";

describe("enterprise-tx: payment breakdown", () => {
  it("handles cash / transfer / credit_card single channels", () => {
    assert.deepEqual(
      buildPaymentBreakdown({ paymentMethod: "cash", paidAmount: 500 }),
      { cash: 500, transfer: 0, credit_card: 0 }
    );
    assert.deepEqual(
      buildPaymentBreakdown({ paymentMethod: "transfer", paidAmount: 1250.5 }),
      { cash: 0, transfer: 1250.5, credit_card: 0 }
    );
    assert.deepEqual(
      buildPaymentBreakdown({ paymentMethod: "credit_card", paidAmount: 900 }),
      { cash: 0, transfer: 0, credit_card: 900 }
    );
  });

  it("handles mixed split payment and clamps cash part to total", () => {
    assert.deepEqual(
      buildPaymentBreakdown({
        paymentMethod: "mixed",
        paidAmount: 1000,
        splitCash: 350,
        splitSecondMethod: "transfer",
      }),
      { cash: 350, transfer: 650, credit_card: 0 }
    );
    assert.deepEqual(
      buildPaymentBreakdown({
        paymentMethod: "mixed",
        paidAmount: 800,
        splitCash: 1200,
        splitSecondMethod: "credit_card",
      }),
      { cash: 800, transfer: 0, credit_card: 0 }
    );
  });

  it("extracts channel amounts from payment_breakdown or legacy payment_method", () => {
    const newInv = {
      paid_amount: 1000,
      payment_method: "mixed",
      payment_breakdown: { cash: 400, transfer: 600, credit_card: 0 },
    } as Invoice;
    assert.deepEqual(extractInvoiceChannelAmounts(newInv), {
      cash: 400,
      transfer: 600,
      credit_card: 0,
    });

    const legacyCash = { paid_amount: 250, payment_method: "cash" } as Invoice;
    assert.deepEqual(extractInvoiceChannelAmounts(legacyCash), {
      cash: 250,
      transfer: 0,
      credit_card: 0,
    });

    const legacyMixed = { paid_amount: 500, payment_method: "mixed" } as Invoice;
    assert.deepEqual(extractInvoiceChannelAmounts(legacyMixed), {
      cash: 0,
      transfer: 0,
      credit_card: 500,
    });
  });
});

describe("lab-reference: species-specific ranges", () => {
  it("returns 12 metrics for each species with distinct ranges for dog vs cat", () => {
    const dogMetrics = getLabMetricsForSpecies("dog");
    const catMetrics = getLabMetricsForSpecies("cat");
    const exoticMetrics = getLabMetricsForSpecies("exotic");
    assert.equal(dogMetrics.length, 12);
    assert.equal(catMetrics.length, 12);
    assert.equal(exoticMetrics.length, 12);

    const dogCrea = getMetricRangeForSpecies("CREA", "dog");
    const catCrea = getMetricRangeForSpecies("CREA", "cat");
    assert.ok(dogCrea && catCrea);
    assert.notDeepEqual(
      { min: dogCrea.min, max: dogCrea.max },
      { min: catCrea.min, max: catCrea.max }
    );
  });

  it("returns null for unknown metric key", () => {
    assert.equal(getMetricRangeForSpecies("UNKNOWN_XYZ", "dog"), null);
  });
});

describe("khoryor-export: regulatory stock summary", () => {
  it("aggregates in/out/return/adjust for tracked medicines and excludes services", () => {
    const products = [
      {
        id: "p1",
        sku: "MED-001",
        name: "Amoxicillin 250mg",
        category: "medicine",
        base_unit: "เม็ด",
        stock_qty: 88,
        is_track_stock: true,
      },
      {
        id: "p2",
        sku: "SRV-001",
        name: "ค่าตรวจรักษา",
        category: "service",
        base_unit: "ครั้ง",
        stock_qty: 0,
        is_track_stock: false,
      },
    ] as Product[];

    const movements = [
      { product_id: "p1", movement_type: "in", qty_change: 100 },
      { product_id: "p1", movement_type: "out_visit", qty_change: -15 },
      { product_id: "p1", movement_type: "return", qty_change: 5 },
      { product_id: "p1", movement_type: "adjust", qty_change: -2 },
    ] as StockMovement[];

    const summary = buildKhorYorSummary(products, movements);
    assert.equal(summary.length, 1);
    assert.deepEqual(summary[0], {
      productId: "p1",
      sku: "MED-001",
      name: "Amoxicillin 250mg",
      category: "ยาควบคุม/ยารักษา",
      unit: "เม็ด",
      totalIn: 100,
      totalOut: 15,
      totalReturn: 5,
      totalAdjust: -2,
      currentStock: 88,
    });
  });
});

describe("home-care: owner discharge summary", () => {
  it("formats diagnosis, plan, medications, next visit, and portal link", () => {
    const text = buildHomeCareSummary({
      clinicName: "Zervy Vet Clinic",
      petName: "โมจิ",
      hnCode: "HN-0001",
      visitNo: "VN-20261221-001",
      diagnosis: "Gastroenteritis",
      plan: "งดอาหารมัน 3 วัน",
      nextVisitDateLabel: "25 ธ.ค. 2569",
      items: [
        {
          item_name: "Amoxy-Clav",
          quantity: 10,
          unit: "เม็ด",
          usage_instruction: "วันละ 2 ครั้ง หลังอาหาร",
        },
      ],
      portalUrl: "https://example.com/portal/HN-0001?k=abc",
    });

    assert.ok(text.includes("โมจิ"));
    assert.ok(text.includes("HN-0001"));
    assert.ok(text.includes("Gastroenteritis"));
    assert.ok(text.includes("Amoxy-Clav"));
    assert.ok(text.includes("25 ธ.ค. 2569"));
    assert.ok(text.includes("https://example.com/portal/HN-0001?k=abc"));
  });
});

describe("voice-soap: Thai speech parser", () => {
  it("extracts vitals and routes Thai clinical phrases into SOAP sections", () => {
    const parsed = parseThaiVoiceToSoap(
      "ซึมไม่กินอาหาร 2 วันครับ ตรวจร่างกายพบเยื่อเมือกซีด อุณหภูมิ 39.5 น้ำหนัก 4.2 กก. ครับ วินิจฉัยภาวะติดเชื้อในทางเดินอาหารครับ จ่ายยาฆ่าเชื้อและนัดติดตาม 5 วัน"
    );
    assert.equal(parsed.temp_c, "39.5");
    assert.equal(parsed.weight_kg, "4.2");
    assert.ok(parsed.subjective?.includes("ซึมไม่กินอาหาร"));
    assert.ok(parsed.objective?.includes("เยื่อเมือกซีด"));
    assert.ok(parsed.assessment?.includes("วินิจฉัย"));
    assert.ok(parsed.plan?.includes("จ่ายยาฆ่าเชื้อ"));
  });
});

describe("thai-baht-text: Revenue Dept wording", () => {
  it("converts integers, satang, and edge numbers accurately", () => {
    assert.equal(numberToThaiBahtText(0), "ศูนย์บาทถ้วน");
    assert.equal(numberToThaiBahtText(11), "สิบเอ็ดบาทถ้วน");
    assert.equal(numberToThaiBahtText(21), "ยี่สิบเอ็ดบาทถ้วน");
    assert.equal(numberToThaiBahtText(101), "หนึ่งร้อยเอ็ดบาทถ้วน");
    assert.equal(numberToThaiBahtText(585), "ห้าร้อยแปดสิบห้าบาทถ้วน");
    assert.equal(numberToThaiBahtText(121.5), "หนึ่งร้อยยี่สิบเอ็ดบาทห้าสิบสตางค์");
    assert.equal(numberToThaiBahtText(1000000), "หนึ่งล้านบาทถ้วน");
    assert.equal(numberToThaiBahtText(1000001), "หนึ่งล้านหนึ่งบาทถ้วน");
    assert.equal(numberToThaiBahtText(11000001), "สิบเอ็ดล้านหนึ่งบาทถ้วน");
    assert.equal(numberToThaiBahtText(21000101), "ยี่สิบเอ็ดล้านหนึ่งร้อยเอ็ดบาทถ้วน");
  });
});

describe("line-flex: Flex bubble builder", () => {
  it("builds valid bubble structure with CTA button and rows", () => {
    const bubble = buildClinicFlexBubble({
      badge: "แจ้งเตือนวัคซีน",
      title: "น้องโมจิ ครบกำหนดวัคซีน",
      subtitle: "Zervy Vet Clinic",
      rows: [{ label: "วันที่นัด", value: "25 ธ.ค. 2569" }],
      ctaLabel: "เปิดสมุดวัคซีน",
      ctaUrl: "https://example.com/portal/HN-0001",
      footerNote: "ขอบคุณที่ไว้วางใจ",
    });
    assert.equal(bubble.type, "bubble");
    assert.ok(bubble.body);
    assert.ok(bubble.footer);
  });
});
