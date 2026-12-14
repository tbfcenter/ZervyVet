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

/**
 * คืนสต็อกยาและสินค้าเข้าคลังอัตโนมัติ (ทั้งยอดรวมและ Lot เดิม) เมื่อกดยกเลิกบิล (Void Invoice)
 */
export async function restoreStockFromVoid(
  supabase: SupabaseClient,
  refId: string,
  invoiceNo: string
): Promise<number> {
  if (!refId) return 0;

  // ป้องกันการคืนสต็อกซ้ำกรณีเคยคืนไปแล้ว
  const { count: alreadyReturned } = await supabase
    .from("stock_movements")
    .select("id", { count: "exact", head: true })
    .eq("ref_id", refId)
    .eq("movement_type", "return");

  if ((alreadyReturned ?? 0) > 0) return 0;

  const { data: deductedRows } = await supabase
    .from("stock_movements")
    .select("id, product_id, batch_id, qty_change")
    .eq("ref_id", refId)
    .eq("movement_type", "out_visit");

  const movements = (deductedRows ?? []) as Array<{
    id: string;
    product_id: string;
    batch_id: string | null;
    qty_change: number;
  }>;

  if (movements.length === 0) return 0;

  const productDelta = new Map<string, number>();

  for (const mv of movements) {
    const restoreQty = Number(Math.abs(Number(mv.qty_change ?? 0)).toFixed(2));
    if (restoreQty <= 0) continue;

    if (mv.batch_id) {
      const { data: batchRow } = await supabase
        .from("product_batches")
        .select("id, qty_remaining")
        .eq("id", mv.batch_id)
        .maybeSingle();

      if (batchRow) {
        const nextBatchQty = Number(
          (Number((batchRow as { qty_remaining: number }).qty_remaining) + restoreQty).toFixed(2)
        );
        await supabase
          .from("product_batches")
          .update({ qty_remaining: nextBatchQty })
          .eq("id", mv.batch_id);
      }
    }

    await supabase.from("stock_movements").insert({
      product_id: mv.product_id,
      batch_id: mv.batch_id,
      movement_type: "return",
      qty_change: restoreQty,
      ref_type: "void_invoice",
      ref_id: refId,
      note: `คืนสต็อกอัตโนมัติจากการยกเลิกบิล ${invoiceNo}`,
    });

    productDelta.set(
      mv.product_id,
      Number(((productDelta.get(mv.product_id) ?? 0) + restoreQty).toFixed(2))
    );
  }

  for (const [productId, addQty] of productDelta.entries()) {
    const { data: prodRow } = await supabase
      .from("products")
      .select("id, stock_qty, is_track_stock")
      .eq("id", productId)
      .maybeSingle();

    const prod = prodRow as Pick<Product, "id" | "stock_qty" | "is_track_stock"> | null;
    if (!prod || !prod.is_track_stock) continue;

    const nextStock = Number((Number(prod.stock_qty) + addQty).toFixed(2));
    await supabase
      .from("products")
      .update({ stock_qty: nextStock, updated_at: new Date().toISOString() })
      .eq("id", productId);
  }

  return productDelta.size;
}
