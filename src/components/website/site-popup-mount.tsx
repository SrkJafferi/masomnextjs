import { getPublicSiteSettings } from "@/features/site-settings/queries";
import { resolveImageSrc } from "@/lib/media/storage";

import { SitePopup, type SitePopupConfig } from "./site-popup";

/**
 * Server entry point for the CMS-controlled Website Popup.
 *
 * Mounted once in the (website) layout, next to the WhatsApp button and
 * Assistant. Reads popup config through the SAME cached public Site Settings
 * read as every other public surface — one shared fetch per request, no
 * cookies(), no headers(), no per-user DB access, no dynamic rendering. When
 * disabled (or the migration has not run yet) this renders NOTHING.
 */
export async function SitePopupMount() {
  const settings = await getPublicSiteSettings();

  const config: SitePopupConfig = {
    enabled: settings.popup_enabled,
    imageUrl: resolveImageSrc("popup", settings.popup_image_url) ?? "",
    delaySeconds: settings.popup_delay_seconds,
    displayPages: settings.popup_display_pages ?? [],
    frequency:
      settings.popup_frequency === "always" ? ("always" as const) : ("session" as const),
    linkUrl: settings.popup_link_url ?? "",
  };

  return <SitePopup config={config} />;
}
