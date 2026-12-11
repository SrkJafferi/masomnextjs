import { getAuthContext } from "@/features/auth/session";
import { listProgramPosterMedia } from "@/features/programs/media";
import { logCmsError } from "@/lib/cms/logging";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const { user, isAdmin } = await getAuthContext();
  if (!user || !isAdmin) {
    return new Response("Unauthorized", { status: user ? 403 : 401, headers });
  }

  try {
    return Response.json(await listProgramPosterMedia(), { headers });
  } catch (error) {
    logCmsError("programs:listMedia", error);
    return new Response("Could not load the media library.", { status: 500, headers });
  }
}
