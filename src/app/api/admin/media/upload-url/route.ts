import { z } from "zod";

import { getAuthContext } from "@/features/auth/session";
import {
  ACCEPTED_IMAGE_LABEL,
  ACCEPTED_IMAGE_TYPES,
  CMS_BUCKETS,
  MAX_IMAGE_BYTES,
} from "@/lib/media/image-validation";
import { createSignedCmsUpload } from "@/lib/media/storage";

const headers = { "Cache-Control": "private, no-store" };

const uploadUrlRequestSchema = z.object({
  bucket: z.enum([CMS_BUCKETS.programs, CMS_BUCKETS.banners, CMS_BUCKETS.popup]),
  contentType: z.enum(ACCEPTED_IMAGE_TYPES, {
    message: `Only ${ACCEPTED_IMAGE_LABEL} images are allowed.`,
  }),
  sizeBytes: z
    .number()
    .int()
    .min(1, { message: "Please choose an image file." })
    .max(MAX_IMAGE_BYTES, { message: "Image must be 5 MB or smaller." }),
});

export async function POST(request: Request) {
  const { user, isAdmin } = await getAuthContext();
  if (!user || !isAdmin) {
    return Response.json(
      { error: "Your session has expired. Please sign in again." },
      { status: user ? 403 : 401, headers },
    );
  }

  if (process.env.MASOM_READ_ONLY === "1") {
    return Response.json(
      { error: "This deployment is read-only." },
      { status: 405, headers },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid upload request." }, { status: 400, headers });
  }

  const parsed = uploadUrlRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid upload request." },
      { status: 400, headers },
    );
  }

  const signed = await createSignedCmsUpload(parsed.data.bucket, parsed.data.contentType);
  if (!signed.ok) {
    return Response.json({ error: signed.error }, { status: 500, headers });
  }

  return Response.json(
    { path: signed.path, signedUrl: signed.signedUrl, token: signed.token },
    { headers },
  );
}
