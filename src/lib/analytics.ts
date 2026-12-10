import posthog, { type CaptureOptions, type Properties } from "posthog-js";

const POSTHOG_KEY = "phc_CwhMvNHnLbTmHzFbM7Leu2DyoaaZakfchmZxD6cCJNfW";
const POSTHOG_HOST = "https://us.i.posthog.com";

// Only the deployed build reports, so local `astro dev` sessions stay out of the data.
// The quiz is also rendered at build time, where there is no browser to report from.
const enabled = import.meta.env.PROD && typeof window !== "undefined";

if (enabled) posthog.init(POSTHOG_KEY, { api_host: POSTHOG_HOST });

export function track(
  event: string,
  properties?: Properties,
  options?: CaptureOptions,
) {
  if (enabled) posthog.capture(event, properties, options);
}
