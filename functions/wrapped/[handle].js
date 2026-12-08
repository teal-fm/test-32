// Cloudflare Pages Function for /wrapped/:handle.
//
// The site is a client-rendered SPA, so link-preview crawlers (Bluesky,
// Discord, iMessage…) only ever see index.html's generic <head>. This adds
// per-person Open Graph tags to that HTML on the way out; the og:image is
// the API's rendered top-5s card, edge-cached by functions/og. Browsers
// get the same page, plus tags.

const YEAR = 2026;
const SITE = "https://yearinmusic.teal.fm";

// atproto handles and DIDs only; anything else is served untouched.
const VALID = /^[A-Za-z0-9][A-Za-z0-9.:_-]{0,252}$/;

const escape = (s) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function onRequestGet(context) {
  const response = await context.next();
  const raw = String(context.params.handle ?? "");
  let handle = raw;
  try {
    handle = decodeURIComponent(raw).replace(/^@/, "");
  } catch {
    return response;
  }
  if (!VALID.test(handle) || !(response.headers.get("content-type") ?? "").includes("text/html")) {
    return response;
  }

  const who = handle.startsWith("did:") ? "their" : `@${handle}'s`;
  const title = `${who} ${YEAR} year in music · teal.fm`;
  const description = `top artists, top songs, and the rest of ${who} ${YEAR} in music, tracked on teal.fm.`;
  const url = `${SITE}/wrapped/${encodeURIComponent(handle)}`;
  // Served via functions/og so the card is cached at the Cloudflare edge.
  const image = `${SITE}/og/${YEAR}/${encodeURIComponent(handle)}.png`;

  const tags = [
    ["property", "og:type", "website"],
    ["property", "og:site_name", "teal.fm year in music"],
    ["property", "og:title", title],
    ["property", "og:description", description],
    ["property", "og:url", url],
    ["property", "og:image", image],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", `${who} top 5 artists and songs of ${YEAR}`],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", title],
    ["name", "twitter:description", description],
    ["name", "twitter:image", image],
  ]
    .map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escape(value)}" />`)
    .join("\n    ");

  return new HTMLRewriter()
    .on("title", {
      element(el) {
        el.setInnerContent(title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", description);
      },
    })
    .on("head", {
      element(el) {
        el.append(tags, { html: true });
      },
    })
    .transform(response);
}
