// Cloudflare Pages Function for /og/:year/:handle.png
//
// Serves the wrapped share card from the Cloudflare edge. The API host isn't
// behind Cloudflare, and Pages Function responses never reach the CDN cache on
// their own, so this keeps cards in the colo's cache with the Cache API and
// only asks the API on a miss. The API's Cache-Control decides how long a card
// stays: a long s-maxage for finished cards, a few minutes for empty ones.

const API = "https://yearinmusic-api.teal.fm";

// Bump with the API's card version (og_image cache file name) so edges stop
// serving the old design.
const VERSION = 2;

const VALID_HANDLE = /^[A-Za-z0-9][A-Za-z0-9.:_-]{0,252}$/;
const VALID_YEAR = /^\d{4}$/;

export async function onRequestGet(context) {
  const year = String(context.params.year ?? "");
  const file = String(context.params.file ?? "");
  let handle;
  try {
    handle = decodeURIComponent(file).replace(/\.png$/i, "").replace(/^@/, "");
  } catch {
    return new Response("bad handle", { status: 400 });
  }
  if (!VALID_YEAR.test(year) || !VALID_HANDLE.test(handle)) {
    return new Response("bad handle", { status: 400 });
  }

  // Handles are case-insensitive; one cache entry per person, not per spelling.
  const key = handle.startsWith("did:") ? handle : handle.toLowerCase();
  const cacheKey = new Request(
    `https://${new URL(context.request.url).host}/og/${year}/${encodeURIComponent(key)}.png?v=${VERSION}`,
  );
  const cache = caches.default;

  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const origin = await fetch(
    `${API}/api/wrapped/${year}/og?handle=${encodeURIComponent(handle)}`,
  );
  if (!origin.ok) {
    return new Response(origin.body, {
      status: origin.status,
      headers: { "cache-control": "no-store" },
    });
  }

  const response = new Response(origin.body, origin);
  response.headers.delete("vary");
  response.headers.delete("set-cookie");
  response.headers.set("access-control-allow-origin", "*");
  if (!response.headers.has("cache-control")) {
    response.headers.set("cache-control", "public, max-age=300");
  }

  context.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}
