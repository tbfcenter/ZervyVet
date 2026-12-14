import type { SupabaseClient } from "@supabase/supabase-js";
import type { Product, ProductBatch, VisitItem } from "@/types/database";

export interface FefoResult {
  warnings: string[];
}

/**
 * ตัดสต็อกแบบ FEFO (First Expired, First Out)
 * ตามกติกา Q3=A: หากสต็อกไม่พอ ให้ตัดเท่าที่มี/อัปเดตยอดและคืน warning โดยไม่บล็อกการปิดบิล
 */
export async function deductStockFEFO(
  supabase: SupabaseClient,
  visitId: string,
  items: VisitItem[]
): Promise<FefoResult> {
  const warnings: string[] = [];

  for (const item of items) {
    if (!item.product_id || Number(item.quantity) <= 0) continue;

    const { data: prodData } = await supabase
      .from("products")
      .select("id, name, stock_qty, is_track_stock, base_unit")
      .eq("id", item.product_id)
      .single();

    const product = prodData as Pick<
      Product,
      "id" | "name" | "stock_qty" | "is_track_stock" | "base_unit"
    > | null;

    if (!product || !product.is_track_stock) continue;

    let remainingToDeduct = Number(item.quantity);

    const { data: batchesData } = await supabase
      .from("product_batches")
      .select("*")
      .eq("product_id", product.id)
      .gt("qty_remaining", 0)
      .order("expiry_date", { ascending: true });

    const batches = (batchesData ?? []) as ProductBatch[];

    for (const batch of batches) {
      if (remainingToDeduct <= 0) break;
      const available = Number(batch.qty_remaining);
      const take = Math.min(available, remainingToDeduct);

      await supabase
        .from("product_batches")
        .update({ qty_remaining: Number((available - take).toFixed(2)) })
        .eq("id", batch.id);

      await supabase.from("stock_movements").insert({
        product_id: product.id,
        batch_id: batch.id,
        movement_type: "out_visit",
        qty_change: -take,
        ref_type: "visit",
        ref_id: visitId,
        note: `ตัดสต็อก FEFO Lot ${batch.lot_no}`,
      });

      remainingToDeduct = Number((remainingToDeduct - take).toFixed(2));
    }

    if (remainingToDeduct > 0) {
      warnings.push(
        `${product.name} สต็อกใน Lot ไม่พออีก ${remainingToDeduct} ${product.base_unit}`
      );
      await supabase.from("stock_movements").insert({
        product_id: product.id,
        batch_id: null,
        movement_type: "out_visit",
        qty_change: -remainingToDeduct,
        ref_type: "visit",
        ref_id: visitId,
        note: "ตัดสต็อกเกินยอด Lot (ปิดบิลหน้าเคาน์เตอร์)",
      });
    }

    const nextStock = Number(
      (Number(product.stock_qty) - Number(item.quantity)).toFixed(2)
    );
    await supabase
      .from("products")
      .update({ stock_qty: nextStock, updated_at: new Date().toISOString() })
      .eq("id", product.id);
  }

  return { warnings };
}
