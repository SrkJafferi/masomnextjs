"use client";

import type { ActionResult, ProgramFormEcho } from "@/lib/cms/validation";

import {
  ACCEPTED_IMAGE_LABEL,
  detectImageType,
  validateImageFile,
  type CmsBucket,
} from "./image-validation";

export type DirectUploadResult =
  { ok: true; path: string } | { ok: false; error: string };

/**
 * Uploads an image directly from the browser to Supabase Storage using a
 * single-use signed upload URL, keeping large binary payloads out of Next.js
 * Server Actions behind Apache/Passenger.
 */
export async function uploadCmsImageDirect(
  bucket: CmsBucket,
  file: File,
): Promise<DirectUploadResult> {
  const valid = validateImageFile(file);
  if (!valid.ok) return valid;

  const detected = await detectImageType(file);
  if (!detected) {
    return { ok: false, error: `Only ${ACCEPTED_IMAGE_LABEL} images are allowed.` };
  }

  let signResponse: Response;
  try {
    signResponse = await fetch("/api/admin/media/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bucket,
        contentType: detected,
        sizeBytes: file.size,
      }),
    });
  } catch {
    return { ok: false, error: "Could not reach the server. Please try again." };
  }

  if (!signResponse.ok) {
    if (signResponse.status === 401 || signResponse.status === 403) {
      return { ok: false, error: "Your session has expired. Please sign in again." };
    }
    if (signResponse.status === 405) {
      return { ok: false, error: "This deployment is read-only." };
    }
    const payload = (await signResponse.json().catch(() => null)) as {
      error?: unknown;
    } | null;
    const message =
      typeof payload?.error === "string" && payload.error.trim().length > 0
        ? payload.error
        : "Could not start image upload. Please try again.";
    return { ok: false, error: message };
  }

  const { path, signedUrl } = (await signResponse.json()) as {
    path: string;
    signedUrl: string;
  };

  const uploadBody = new FormData();
  uploadBody.append("cacheControl", "3600");
  uploadBody.append("", new File([file], path, { type: detected }));

  let uploadResponse: Response;
  try {
    uploadResponse = await fetch(signedUrl, {
      method: "PUT",
      headers: { "x-upsert": "false" },
      body: uploadBody,
    });
  } catch {
    return { ok: false, error: "Image upload failed. Please try again." };
  }

  if (!uploadResponse.ok) {
    return { ok: false, error: "Image upload failed. Please try again." };
  }

  return { ok: true, path };
}

/**
 * Wraps a `useActionState` action so an attached `File` is uploaded directly to
 * Supabase Storage first and replaced in `FormData` with the resulting object
 * path (`pathField`), keeping the Server Action payload small and fast.
 */
export function withDirectImageUpload(
  options: {
    bucket: CmsBucket;
    fileField: string;
    pathField: string;
    getFallbackFile?: () => File | null;
    echoValues?: (formData: FormData) => ProgramFormEcho;
  },
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>,
): (prev: ActionResult, formData: FormData) => Promise<ActionResult> {
  const uploadedByFile = new WeakMap<File, string>();

  return async (prev, formData) => {
    const rawFile = formData.get(options.fileField);
    const file =
      rawFile instanceof File && rawFile.size > 0
        ? rawFile
        : (options.getFallbackFile?.() ?? null);

    if (file && file.size > 0) {
      let path = uploadedByFile.get(file);
      if (!path) {
        const upload = await uploadCmsImageDirect(options.bucket, file);
        if (!upload.ok) {
          return {
            status: "error",
            message: upload.error,
            ...(options.echoValues ? { values: options.echoValues(formData) } : {}),
          };
        }
        path = upload.path;
        uploadedByFile.set(file, path);
      }
      formData.delete(options.fileField);
      formData.set(options.pathField, path);
    }

    const result = await action(prev, formData);
    // Clear the cached path on success or non-validation failure (the server
    // deletes failed uploads on DB errors, so a retry must upload fresh).
    if (result.status === "success" || (result.status === "error" && !result.values)) {
      if (file) uploadedByFile.delete(file);
    }
    return result;
  };
}
