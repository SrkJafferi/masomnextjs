import "server-only";

import { randomUUID } from "node:crypto";

import { getSupabasePublicEnv } from "@/config/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import {
  ACCEPTED_IMAGE_LABEL,
  ACCEPTED_IMAGE_TYPES,
  CMS_BUCKETS,
  EXTENSION_BY_TYPE,
  MAX_IMAGE_BYTES,
  detectImageType,
  detectImageTypeFromBytes,
  isValidUuidImageName,
  validateImageFile,
  type CmsBucket,
  type CmsImageType,
  type ImageValidation,
} from "./image-validation";

export {
  ACCEPTED_IMAGE_LABEL,
  ACCEPTED_IMAGE_TYPES,
  CMS_BUCKETS,
  MAX_IMAGE_BYTES,
  validateImageFile,
  type CmsBucket,
  type CmsImageType,
  type ImageValidation,
};

export type UploadResult = { ok: true; path: string } | { ok: false; error: string };
export type SignedUploadResult =
  | { ok: true; path: string; signedUrl: string; token: string }
  | { ok: false; error: string };

export type ResolvedUploadInput =
  | { kind: "none" }
  | { kind: "uploaded"; path: string }
  | { kind: "error"; error: string };

/**
 * Issues a single-use signed upload URL for a server-generated UUID path in a
 * CMS bucket using the authenticated admin's Supabase session (enforces Storage RLS).
 */
export async function createSignedCmsUpload(
  bucket: CmsBucket,
  contentType: CmsImageType,
): Promise<SignedUploadResult> {
  const extension = EXTENSION_BY_TYPE[contentType];
  const path = `${randomUUID()}.${extension}`;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(path);

  if (error || !data) {
    return { ok: false, error: "Could not start image upload. Please try again." };
  }
  return { ok: true, path: data.path, signedUrl: data.signedUrl, token: data.token };
}

/**
 * Verifies a directly uploaded object exists in `bucket` and that its leading
 * 12 bytes match the expected image signature (preventing spoofed extensions
 * or arbitrary client-chosen paths). Deletes invalid objects immediately.
 */
export async function verifyUploadedCmsImage(
  bucket: CmsBucket,
  path: string,
): Promise<UploadResult> {
  if (!isValidUuidImageName(path)) {
    return { ok: false, error: "The uploaded image reference is invalid." };
  }

  const publicUrl = resolveImageSrc(bucket, path);
  if (!publicUrl) {
    return { ok: false, error: "The uploaded image could not be verified." };
  }

  try {
    const response = await fetch(publicUrl, {
      headers: { Range: "bytes=0-11" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: "The uploaded image could not be found. Please upload it again.",
      };
    }

    const header = new Uint8Array(await response.arrayBuffer()).slice(0, 12);
    const detected = detectImageTypeFromBytes(header);
    if (!detected || !isValidUuidImageName(path, detected)) {
      await deleteImage(bucket, path);
      return { ok: false, error: `Only ${ACCEPTED_IMAGE_LABEL} images are allowed.` };
    }

    return { ok: true, path };
  } catch {
    return {
      ok: false,
      error: "Could not verify the uploaded image. Please try again.",
    };
  }
}

/**
 * Uploads an image to a CMS bucket using the caller's authenticated session,
 * so Storage RLS (admin-only writes) is enforced. Returns the bucket-relative
 * object path to persist in the row's *_path column.
 */
export async function uploadImage(bucket: CmsBucket, file: File): Promise<UploadResult> {
  const valid = validateImageFile(file);
  if (!valid.ok) return valid;

  const detected = await detectImageType(file);
  if (!detected) {
    return { ok: false, error: `Only ${ACCEPTED_IMAGE_LABEL} images are allowed.` };
  }

  const extension = EXTENSION_BY_TYPE[detected];
  const path = `${randomUUID()}.${extension}`;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: detected,
    upsert: false,
  });

  if (error) {
    return { ok: false, error: "Image upload failed. Please try again." };
  }
  return { ok: true, path };
}

/**
 * Resolves either a directly uploaded storage path (`pathField`) or a fallback
 * multipart `File` (`fileField`) submitted through a Server Action form.
 */
export async function resolveCmsImageUpload(
  bucket: CmsBucket,
  formData: FormData,
  fileField: string,
  pathField: string,
): Promise<ResolvedUploadInput> {
  const directRaw = formData.get(pathField);
  if (typeof directRaw === "string" && directRaw.trim().length > 0) {
    const verified = await verifyUploadedCmsImage(bucket, directRaw.trim());
    return verified.ok
      ? { kind: "uploaded", path: verified.path }
      : { kind: "error", error: verified.error };
  }

  const file = formData.get(fileField);
  if (file instanceof File && file.size > 0) {
    const upload = await uploadImage(bucket, file);
    return upload.ok
      ? { kind: "uploaded", path: upload.path }
      : { kind: "error", error: upload.error };
  }

  return { kind: "none" };
}

/** Removes an object from a bucket. Silently ignores empty/local paths. */
export async function deleteImage(
  bucket: CmsBucket,
  path: string | null | undefined,
): Promise<void> {
  if (!path || path.startsWith("/") || /^https?:\/\//.test(path)) return;
  const supabase = await createSupabaseServerClient();
  await supabase.storage.from(bucket).remove([path]);
}

/**
 * Turns a stored *_path value into a usable <img> src. Handles three shapes so
 * the same mapping works for CMS uploads and local reference-data fallbacks:
 *   - absolute URL  -> returned as-is
 *   - "/local.png"  -> a public/ asset, returned as-is
 *   - "uuid.webp"   -> resolved to the bucket's public URL
 */
export function resolveImageSrc(
  bucket: CmsBucket,
  path: string | null | undefined,
): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path) || path.startsWith("/")) return path;
  const { url } = getSupabasePublicEnv();
  return `${url}/storage/v1/object/public/${bucket}/${encodeURI(path)}`;
}
