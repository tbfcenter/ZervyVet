import type { SupabaseClient } from "@supabase/supabase-js";
import { isRealSupabaseConfigured } from "@/lib/supabase";

export interface CompressedImageResult {
  blob: Blob;
  dataUrl: string;
  mimeType: string;
  ext: string;
}

export async function compressImageFile(
  file: File,
  options?: { maxDim?: number; quality?: number; preserveTransparency?: boolean }
): Promise<CompressedImageResult> {
  const maxDim = options?.maxDim ?? 960;
  const quality = options?.quality ?? 0.82;
  const preserveTransparency =
    options?.preserveTransparency ?? file.type === "image/png";

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error("ไฟล์รูปภาพไม่ถูกต้อง"));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("เบราว์เซอร์ไม่รองรับ Canvas"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        const mimeType = preserveTransparency ? "image/png" : "image/jpeg";
        const ext = preserveTransparency ? "png" : "jpg";
        const dataUrl = canvas.toDataURL(mimeType, quality);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("บีบอัดรูปภาพไม่สำเร็จ"));
              return;
            }
            resolve({ blob, dataUrl, mimeType, ext });
          },
          mimeType,
          quality
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses an image file client-side and uploads it to Supabase Storage
 * bucket `clinic-assets`. Falls back cleanly to a compressed Data URL when
 * running in Demo Mode or if the Storage bucket has not been provisioned yet.
 */
export async function uploadClinicAsset(params: {
  supabase: SupabaseClient | null;
  file: File;
  folder: "logos" | "vaccines" | "attachments" | "signatures";
  maxDim?: number;
  quality?: number;
  preserveTransparency?: boolean;
}): Promise<{ url: string; storedInBucket: boolean }> {
  const compressed = await compressImageFile(params.file, {
    maxDim: params.maxDim,
    quality: params.quality,
    preserveTransparency: params.preserveTransparency,
  });

  if (
    !params.supabase ||
    !isRealSupabaseConfigured() ||
    !params.supabase.storage?.from
  ) {
    return { url: compressed.dataUrl, storedInBucket: false };
  }

  try {
    const rand = Math.random().toString(36).slice(2, 8);
    const objectPath = `${params.folder}/${Date.now()}-${rand}.${compressed.ext}`;
    const { error } = await params.supabase.storage
      .from("clinic-assets")
      .upload(objectPath, compressed.blob, {
        contentType: compressed.mimeType,
        upsert: false,
      });

    if (error) {
      return { url: compressed.dataUrl, storedInBucket: false };
    }

    const { data: pub } = params.supabase.storage
      .from("clinic-assets")
      .getPublicUrl(objectPath);

    if (pub?.publicUrl) {
      return { url: pub.publicUrl, storedInBucket: true };
    }
  } catch {
    // Graceful fallback to compressed data URL
  }

  return { url: compressed.dataUrl, storedInBucket: false };
}
