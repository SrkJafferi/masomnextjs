/** Shared CMS media bucket names (mirrors supabase/migrations/*_storage.sql). */
export const CMS_BUCKETS = {
  banners: "banners",
  programs: "programs",
  /** Dedicated Website Popup artwork bucket (public read, admin-only write). */
  popup: "popup",
} as const;

export type CmsBucket = (typeof CMS_BUCKETS)[keyof typeof CMS_BUCKETS];

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ACCEPTED_IMAGE_TYPES = ["image/webp", "image/jpeg", "image/png"] as const;
export const ACCEPTED_IMAGE_LABEL = "WebP, JPEG, or PNG";

export type CmsImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

export const EXTENSION_BY_TYPE: Record<CmsImageType, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

const UUID_IMAGE_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$/i;

export type ImageValidation = { ok: true } | { ok: false; error: string };

/** Client- and server-safe gate: only small image files of an allowed type. */
export function validateImageFile(file: File | null): ImageValidation {
  if (!file || file.size === 0) {
    return { ok: false, error: "Please choose an image file." };
  }
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type as CmsImageType)) {
    return { ok: false, error: `Only ${ACCEPTED_IMAGE_LABEL} images are allowed.` };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Image must be 5 MB or smaller." };
  }
  return { ok: true };
}

/**
 * Inspects a file's leading 12 bytes ("magic number") and returns the actual
 * image type, or null if the bytes do not match JPEG, PNG, or WebP.
 */
export function detectImageTypeFromBytes(header: Uint8Array): CmsImageType | null {
  const matches = (signature: number[], offset = 0) =>
    header.length >= offset + signature.length &&
    signature.every((byte, index) => header[offset + index] === byte);

  // JPEG: FF D8 FF
  if (matches([0xff, 0xd8, 0xff])) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // WebP: "RIFF" .... "WEBP"
  if (matches([0x52, 0x49, 0x46, 0x46]) && matches([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}

/** Reads the leading 12 bytes of a Blob/File and detects its real image type. */
export async function detectImageType(file: Blob): Promise<CmsImageType | null> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return detectImageTypeFromBytes(header);
}

/** True when `name` is a server-generated UUID object key matching `type`. */
export function isValidUuidImageName(name: string, type?: CmsImageType): boolean {
  if (!UUID_IMAGE_NAME_RE.test(name)) return false;
  if (!type) return true;
  return name.toLowerCase().endsWith(`.${EXTENSION_BY_TYPE[type]}`);
}
