/* Extra slides for the global deck: more community stats and the people behind them. */
import { motion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import {
  artistImage,
  MONTHS,
  plural,
  profileName,
  profileUrl,
  tealAlbumUrl,
  tealArtistUrl,
  tealTrackUrl,
  type GlobalWrappedData,
  type Profile,
  type Spotlight,
  type SpotlightKind,
} from "./data";
import type { DeckSection } from "./formats";
import { fit, Kicker, Lede, Note, SlideFrame } from "./slides";
import {
  ArtistPhoto,
  CountUp,
  Cover,
  Disc,
  Pop,
  Rise,
  SketchBarChart,
  SketchClock,
  SketchCrown,
  SketchFire,
  SketchHeart,
  SketchHighlight,
  SketchMoon,
  SketchSparkle,
  SketchStamp,
  SketchSun,
  SketchWave,
  Sticker,
  StickerBolt,
  StickerCD,
  StickerCrown,
  StickerFlame,
  StickerFlower,
  StickerHeadphones,
  StickerHeartBadge,
  StickerMixtape,
  StickerMoonStars,
  StickerNotes,
  StickerPlanet,
  StickerRainbowCloud,
  StickerSmiley,
  StickerStar,
  StickerVinyl,
  TapeStrip,
  TealLink,
} from "./ui";

export function ordinal(n: number) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

/** "2026-07-21" → "july 21st" */
function fmtDay(iso: string) {
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1] ?? ""} ${ordinal(d)}`;
}

/** "2026-01-01T00:20:56Z" → "12:20am" */
function fmtClock(iso: string) {
  const [h, m] = iso.slice(11, 16).split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

/** Days of `year` so far (all of them once it's over). */
function daysSoFar(year: number) {
  const start = Date.UTC(year, 0, 1);
  const end = Math.min(Date.now(), Date.UTC(year + 1, 0, 1));
  return Math.max(1, Math.round((end - start) / 864e5));
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/* ───────────────────────── people ───────────────────────── */

function Avatar({ did, p, className = "" }: { did: string; p?: Profile; className?: string }) {
  const [failed, setFailed] = useState(false);
  const base = `aspect-square shrink-0 rounded-full border-2 border-[var(--ink)] bg-[var(--soft)] ${className}`;
  if (p?.avatar && !failed) return <img src={p.avatar} alt="" className={`object-cover ${base}`} onError={() => setFailed(true)} decoding="async" />;
  const letter = (p?.handle ?? did.replace(/^did:[a-z]+:/, ""))[0]?.toUpperCase() ?? "?";
  return (
    <span className={`@container grid place-items-center ${base}`} aria-hidden>
      <span className="display text-[46cqw]">{letter}</span>
    </span>
  );
}

function Person({ did, profiles, className = "", avatarClass = "w-11" }: { did: string; profiles: Record<string, Profile>; className?: string; avatarClass?: string }) {
  const p = profiles[did];
  return (
    <TealLink href={profileUrl(did, p)} className={`flex min-w-0 items-center gap-3 ${className}`}>
      <Avatar did={did} p={p} className={avatarClass} />
      <span className="min-w-0 truncate font-semibold">{profileName(did, p)}</span>
    </TealLink>
  );
}

const AWARDS: Record<SpotlightKind, { title: string; unit: (s: Spotlight) => string; detail: (s: Spotlight) => string }> = {
  most_days: {
    title: "the regular",
    unit: () => "days",
    detail: (s) => `pressed play on ${s.value} different days this year. music was just always on.`,
  },
  streak: {
    title: "the unbroken streak",
    unit: () => "days",
    detail: (s) => (s.date && s.end_date ? `in a row, from ${fmtDay(s.date)} to ${fmtDay(s.end_date)}. not a single day off.` : "in a row without missing a day."),
  },
  marathon: {
    title: "the marathon",
    unit: () => "min",
    detail: (s) => `${(s.value / 60).toFixed(1)} hours in one sitting${s.date ? ` on ${fmtDay(s.date)}` : ""}, never more than a few minutes between songs.`,
  },
  explorer: {
    title: "the explorer",
    unit: () => "artists",
    detail: () => "different artists in one year. always digging for the next thing.",
  },
  superfan: {
    title: "the superfan",
    unit: () => "plays",
    detail: (s) => `of ${s.artist ?? "one artist"}. the most anyone played a single artist.`,
  },
  on_repeat: {
    title: "on repeat",
    unit: () => "plays",
    detail: (s) => `of “${s.track ?? "one song"}”${s.artist ? ` by ${s.artist}` : ""}. one song, over and over.`,
  },
  first_play: { title: "first play", unit: () => "", detail: () => "" },
};

function AwardCard({ s, profiles, active, delay }: { s: Spotlight; profiles: Record<string, Profile>; active: boolean; delay: number }) {
  const a = AWARDS[s.kind];
  return (
    <Rise as="li" active={active} delay={delay} y={28} className="cutout flex min-w-0 flex-col p-[min(4.5cqw,1.4rem)]">
      <p className="font-hand text-[1.6rem] leading-none text-[var(--pop)]">{a.title}</p>
      <Person did={s.did} profiles={profiles} className="mt-3 text-[min(4.4cqw,1.05rem)]" />
      <p className="display condensed mt-4 whitespace-nowrap text-[min(15cqw,4.5rem)] tnum">
        <CountUp value={s.value} active={active} delay={delay + 0.1} />
        <span className="ml-1.5 text-[0.36em] text-[var(--pop)]">{a.unit(s)}</span>
      </p>
      <p className="mt-1 text-[min(3.8cqw,0.95rem)] leading-snug opacity-85 text-pretty">{a.detail(s)}</p>
    </Rise>
  );
}

/* ───────────────────────── built on teal ───────────────────────── */

type Shoutout = { name: string; by: string; href: string; link: string; blurb: string; shot: string; alt: string; crop?: string };

const SHOTS = "/wrapped/built-on-teal";

const BUILT_ON_TEAL: Shoutout[][] = [
  [
    {
      name: "malachite",
      by: "ewan croft",
      href: "https://malachite.croft.click/",
      link: "malachite.croft.click",
      blurb: "bring your history with you. imports last.fm, spotify, apple music, youtube music and listenbrainz exports straight into your teal.fm repo.",
      shot: `${SHOTS}/malachite.jpg`,
      alt: "the malachite homepage: “bring your listening history back under your control.”",
    },
    {
      name: "multi-scrobbler",
      by: "foxxmd",
      href: "https://docs.multi-scrobbler.app/configuration/clients/tealfm/",
      link: "docs.multi-scrobbler.app",
      blurb: "a self-hosted hub that watches all your players and sends every play to teal.fm, alongside everywhere else you keep track.",
      shot: `${SHOTS}/multi-scrobbler.jpg`,
      alt: "the multi-scrobbler docs page for its teal.fm client",
    },
  ],
  [
    {
      name: "colibri",
      by: "colibri.social",
      href: "https://bsky.app/profile/colibri.social/post/3n2qljsv2hc24",
      link: "see the post",
      blurb: "reads what you're playing on teal.fm and shows the artist and track right next to your name in the member list.",
      shot: `${SHOTS}/colibri.jpg`,
      alt: "a colibri profile card showing its owner listening to “blooming (again)” on teal.fm",
      crop: "object-center",
    },
    {
      name: "atmochi",
      by: "arigonzalez.dev",
      href: "https://atmochi.pet/",
      link: "atmochi.pet",
      blurb: "a little pixel pet that eats your atmosphere. every song you track on teal.fm is a snack.",
      shot: `${SHOTS}/atmochi.jpg`,
      alt: "the atmochi homepage: a purple pixel blob above “a pet that eats your atmosphere”",
    },
  ],
];

function ShoutoutCard({ x, active, delay, tilt }: { x: Shoutout; active: boolean; delay: number; tilt: number }) {
  return (
    <Rise as="li" active={active} delay={delay} y={28} className="cutout flex min-w-0 flex-col p-[min(4cqw,1.25rem)]">
      <div className="relative" style={{ transform: `rotate(${tilt}deg)` }}>
        <TapeStrip variant={tilt < 0 ? "striped" : "coral"} className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2" />
        <TealLink href={x.href} className="taped block overflow-hidden rounded-md">
          <img src={x.shot} alt={x.alt} loading="lazy" decoding="async" className={`aspect-[16/10] w-full object-cover ${x.crop ?? "object-top"}`} />
        </TealLink>
      </div>
      <h3 className="display mt-5 break-words text-[min(10cqw,3.25rem)]">
        <TealLink href={x.href}>{x.name}</TealLink>
      </h3>
      <p className="font-hand mt-1 text-[1.4rem] leading-none text-[var(--pop)]">by {x.by}</p>
      <p className="mt-3 flex-1 text-[min(4.2cqw,1.05rem)] leading-snug opacity-85 text-pretty">{x.blurb}</p>
      <TealLink href={x.href} className="meta mt-4 self-start text-xs font-bold uppercase tracking-[0.12em]">
        {x.link} →
      </TealLink>
    </Rise>
  );
}

const EMBED_ORIGIN = "https://embed.bsky.app";

/** A Bluesky post embed (what embed.bsky.app/static/embed.js builds), resized by the height the iframe posts back. */
function BskyEmbed({ uri, colorMode = "system", className = "" }: { uri: string; colorMode?: "system" | "light" | "dark"; className?: string }) {
  const [id] = useState(() => String(Math.random()).slice(2));
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== EMBED_ORIGIN || e.data?.id !== id) return;
      if (typeof e.data.height === "number") setHeight(e.data.height);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [id]);
  const params = new URLSearchParams({ id, colorMode });
  if (typeof location !== "undefined") params.set("ref_url", encodeURIComponent(location.origin + location.pathname));
  return (
    <div data-interactive className={`pointer-events-auto w-full max-w-[600px] ${className}`}>
      <iframe
        title="bluesky post"
        src={`${EMBED_ORIGIN}/embed/${uri.slice("at://".length)}?${params}`}
        loading="lazy"
        className="block w-full border-0"
        // the embed page doesn't declare a color-scheme; match it so browsers don't paint an opaque backdrop behind the card's rounded corners
        style={{ height: height ?? 480, colorScheme: "light" }}
        scrolling="no"
        allow="fullscreen; autoplay; picture-in-picture"
      />
    </div>
  );
}

/* ───────────────────────── sections ───────────────────────── */

/** The extra sections, keyed by the existing section they follow. */
export function extraSections(g: GlobalWrappedData): Record<string, DeckSection[]> {
  const e = g.extras;
  const profiles = g.profiles ?? {};
  const out: Record<string, DeckSection[]> = {};
  const after = (id: string, ...sections: DeckSection[]) => (out[id] = [...(out[id] ?? []), ...sections]);
  const spot = (kind: SpotlightKind) => e?.spotlights.find((s) => s.kind === kind);

  if (e && e.total_plays > 0) {
    const perDay = Math.round(e.total_plays / daysSoFar(g.year));
    const perListener = Math.round(e.total_plays / Math.max(1, g.total_users));
    after("listeners", {
      id: "plays",
      label: "plays",
      mood: "ink",
      render: (active) => (
        <SlideFrame
          mood="ink"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.35} tilt={-12} className="hidden lg:block absolute left-[8%] top-[12%]">
                <StickerCD className="h-20 w-20" />
              </Sticker>
              <Sticker active={active} delay={0.55} tilt={14} className="absolute -right-12 -bottom-12">
                <StickerVinyl className="h-40 w-40 sm:h-52 sm:w-52" />
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>every single play</Kicker>
            <SketchSparkle className="h-8 w-8 text-[var(--pop)]" />
          </div>
          <Rise active={active} delay={0.1} y={60}>
            <p className="display condensed text-[min(26cqw,13rem)] tnum">
              <CountUp value={e.total_plays} active={active} duration={2.4} />
            </p>
          </Rise>
          <Rise active={active} delay={0.25}>
            <p className="display text-[min(10cqw,4.5rem)]">plays, stamped.</p>
          </Rise>
          <Rise active={active} delay={0.6} className="mt-6 max-w-2xl">
            <Lede>
              that's about <span className="text-[var(--pop)]">{perDay.toLocaleString()}</span> a day, and{" "}
              <span className="text-[var(--pop)]">{perListener.toLocaleString()}</span> for every listener.
            </Lede>
          </Rise>
        </SlideFrame>
      ),
    });
  }

  if (e && e.solo_artists > 0 && g.total_users > 1)
    after("catalog", {
      id: "long-tail",
      label: "the long tail",
      mood: "yellow",
      render: (active) => (
        <SlideFrame
          mood="yellow"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.4} tilt={-16} className="hidden lg:block absolute -left-6 bottom-[14%]">
                <StickerPlanet className="h-24 w-30" />
              </Sticker>
              <Sticker active={active} delay={0.55} tilt={12} className="absolute right-[6%] top-[10%]">
                <StickerStar className="h-16 w-16 sm:h-22 sm:w-22" />
              </Sticker>
            </>
          }
        >
          <Kicker active={active}>the long tail</Kicker>
          <Rise active={active} delay={0.1} y={60}>
            <p className="display condensed text-[min(26cqw,12rem)] tnum">
              <CountUp value={e.solo_artists} active={active} />
            </p>
          </Rise>
          <Rise active={active} delay={0.3} className="max-w-3xl">
            <p className="display text-[min(8.5cqw,4rem)]">artists had exactly one listener.</p>
          </Rise>
          <Rise active={active} delay={0.6} className="mt-6 max-w-2xl">
            <Lede>
              that's {pct(e.solo_artists, g.unique_artists)}% of every artist anyone played. somebody out there was their only fan on teal.fm.
            </Lede>
          </Rise>
          {e.one_play_tracks > 0 && (
            <Rise active={active} delay={0.9} className="mt-4 max-w-2xl">
              <Note>and {plural(e.one_play_tracks, "song")} got played exactly once, by anyone, all year.</Note>
            </Rise>
          )}
        </SlideFrame>
      ),
    });

  const shared = e?.shared_artists ?? [];
  const common = shared[0];
  if (common && common.listeners >= 2)
    after("artists", {
      id: "common-ground",
      label: "common ground",
      mood: "teal",
      render: (active) => (
        <SlideFrame
          mood="teal"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.4} tilt={-14} className="hidden lg:block absolute right-[4%] -bottom-4">
                <StickerHeartBadge className="h-20 w-22" />
              </Sticker>
              <Sticker active={active} delay={0.55} tilt={18} className="hidden lg:block absolute right-[14%] bottom-[6%]">
                <StickerSmiley className="h-14 w-14" />
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>common ground</Kicker>
            <SketchHeart className="h-7 w-7 text-[var(--pop)]" />
          </div>
          <div className="@2xl:flex @2xl:items-start @2xl:gap-12">
            <Pop active={active} tilt={2} className="relative w-[44cqw] max-w-[16rem] shrink-0">
              <TapeStrip variant="yellow" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 -rotate-3" />
              <TealLink href={tealArtistUrl(common.name)} className="taped block">
                <ArtistPhoto name={common.name} src={artistImage(common)} className="aspect-square w-full rounded-md" />
              </TealLink>
            </Pop>
            <div className="min-w-0 flex-1">
              <Rise active={active} delay={0.2}>
                <Lede className="mt-6 @2xl:mt-0">the artist the most of us had in common:</Lede>
              </Rise>
              <Rise active={active} delay={0.3} y={40}>
                <h2 className="display mt-2 break-words" style={{ fontSize: fit(common.name, 13, 7) }}>
                  <TealLink href={tealArtistUrl(common.name)}>{common.name}</TealLink>
                </h2>
              </Rise>
              <Rise active={active} delay={0.45} className="mt-3">
                <Lede>
                  <span className="text-[var(--pop)]">{plural(common.listeners, "different listener")}</span>
                  {g.total_users > 1 ? `, ${pct(common.listeners, g.total_users)}% of everyone.` : "."}
                </Lede>
              </Rise>
              {shared.length > 1 && (
                <ol className="mt-6 grid gap-2">
                  {shared.slice(1, 5).map((x, i) => (
                    <Rise as="li" key={x.name} active={active} delay={0.6 + i * 0.07} y={12} className="flex min-w-0 items-center gap-3 border-b border-dashed border-[var(--rule)] pb-2">
                      <span className="meta w-[2.5ch] shrink-0 text-right text-sm font-bold text-[var(--pop)]">{String(i + 2).padStart(2, "0")}</span>
                      <TealLink href={tealArtistUrl(x.name)} className="min-w-0 flex-1 truncate font-semibold">
                        {x.name}
                      </TealLink>
                      <span className="meta shrink-0 text-xs">{plural(x.listeners, "listener")}</span>
                    </Rise>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </SlideFrame>
      ),
    });

  const st = e?.shared_track;
  const top = g.top_tracks[0];
  const sameAsTop = st && top && st.title.toLowerCase() === top.title.toLowerCase() && st.artist.toLowerCase() === top.artist.toLowerCase();
  const sharedSong: DeckSection | null =
    st && st.listeners >= 2 && !sameAsTop
      ? {
          id: "shared-song",
          label: "the song that got around",
          mood: "coral",
          render: (active) => (
            <SlideFrame
              mood="coral"
              format="scroll"
              stickers={
                <>
                  <Sticker active={active} delay={0.4} tilt={-12} className="hidden lg:block absolute left-[4%] -bottom-6">
                    <StickerNotes className="h-20 w-20" />
                  </Sticker>
                  <Sticker active={active} delay={0.55} tilt={16} className="absolute -right-6 top-[8%]">
                    <StickerRainbowCloud className="h-20 w-26 sm:h-24 sm:w-32" />
                  </Sticker>
                </>
              }
            >
              <Kicker active={active}>the song that got around</Kicker>
              <div className="@2xl:flex @2xl:items-center @2xl:gap-12">
                <Pop active={active} tilt={-3} className="relative mb-6 w-[48cqw] max-w-[17rem] shrink-0 @2xl:mb-0">
                  <TapeStrip variant="striped" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rotate-2" />
                  <TealLink href={tealTrackUrl(st.artist, st.title)} className="taped block">
                    <Cover title={st.title} artist={st.artist} releaseMbId={st.release_mb_id ?? undefined} releaseName={st.release_name ?? undefined} className="aspect-square w-full rounded-sm" />
                  </TealLink>
                </Pop>
                <div className="min-w-0 flex-1">
                  <Rise active={active} delay={0.2} y={40}>
                    <h2 className="display break-words" style={{ fontSize: fit(st.title, 13, 7) }}>
                      <TealLink href={tealTrackUrl(st.artist, st.title)}>{st.title}</TealLink>
                    </h2>
                  </Rise>
                  <Rise active={active} delay={0.35} className="mt-2">
                    <Lede>
                      <TealLink href={tealArtistUrl(st.artist)}>{st.artist}</TealLink>
                    </Lede>
                  </Rise>
                  <Rise active={active} delay={0.55} className="mt-6">
                    <Lede>
                      more different people played this than any other song:{" "}
                      <span className="text-[var(--pop)]">{plural(st.listeners, "listener")}</span>.
                    </Lede>
                  </Rise>
                </div>
              </div>
            </SlideFrame>
          ),
        }
      : null;

  const albums = e?.top_albums ?? [];
  const album = albums[0];
  const albumsSlide: DeckSection | null = album
    ? {
        id: "albums",
        label: "top albums",
        mood: "paper",
        render: (active) => (
          <SlideFrame
            mood="paper"
            format="scroll"
            stickers={
              <>
                <Sticker active={active} delay={0.4} tilt={-18} className="hidden lg:block absolute -left-6 bottom-[10%]">
                  <StickerMixtape className="h-18 w-26" />
                </Sticker>
                <Sticker active={active} delay={0.55} tilt={12} className="absolute -right-8 -top-6">
                  <StickerFlower className="h-24 w-24 sm:h-30 sm:w-30" />
                </Sticker>
              </>
            }
          >
            <Kicker active={active}>front to back</Kicker>
            <Rise active={active} delay={0.05}>
              <h2 className="display mb-[min(6cqw,2.5rem)] text-[min(11cqw,5.25rem)]">the albums we lived in.</h2>
            </Rise>
            <div className="grid gap-[min(6cqw,2.5rem)] @3xl:grid-cols-[minmax(0,17rem)_1fr] @3xl:items-start">
              <Rise active={active} delay={0.15} y={30} className="min-w-0">
                <TealLink href={tealAlbumUrl(album.artist, album.title)} className="block">
                  <div className="relative w-[52cqw] max-w-[17rem]">
                    <TapeStrip variant="coral" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 -rotate-2" />
                    <Cover title={album.title} artist={album.artist} releaseMbId={album.release_mb_id ?? undefined} releaseName={album.title} className="taped aspect-square w-full rounded-sm" />
                  </div>
                  <p className="mt-4 text-[min(6cqw,1.6rem)] font-semibold leading-tight">{album.title}</p>
                </TealLink>
                <p className="text-sm opacity-75">
                  {album.artist} · <span className="meta text-[var(--pop)]">{plural(album.plays, "play")}</span>
                </p>
              </Rise>
              <ol className="grid gap-3">
                {albums.slice(1).map((x, i) => (
                  <Rise as="li" key={`${x.title}-${x.artist}`} active={active} delay={0.3 + i * 0.07} y={16} className="flex min-w-0 items-center gap-3 border-b border-dashed border-[var(--rule)] pb-3">
                    <span className="meta w-[2.5ch] shrink-0 text-right text-sm font-bold text-[var(--pop)]">{String(i + 2).padStart(2, "0")}</span>
                    <TealLink href={tealAlbumUrl(x.artist, x.title)} className="flex min-w-0 flex-1 items-center gap-3">
                      <Cover title={x.title} artist={x.artist} releaseMbId={x.release_mb_id ?? undefined} releaseName={x.title} className="h-14 w-14 shrink-0 rounded-md border-2 border-[var(--ink)]" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[min(4.6cqw,1.15rem)] font-semibold leading-tight">{x.title}</p>
                        <p className="truncate text-xs opacity-70">{x.artist}</p>
                      </div>
                    </TealLink>
                    <span className="meta shrink-0 text-xs font-medium">{x.plays}×</span>
                  </Rise>
                ))}
              </ol>
            </div>
          </SlideFrame>
        ),
      }
    : null;
  after("tracks", ...[sharedSong, albumsSlide].filter((x): x is DeckSection => !!x));

  // when we listened
  const when: DeckSection[] = [];
  if (e && e.total_plays > 0) {
    const now = new Date();
    const months = g.year === now.getUTCFullYear() ? e.monthly_plays.slice(0, now.getUTCMonth() + 1) : e.monthly_plays;
    const peakMonth = months.indexOf(Math.max(...months));
    const busy = e.busiest_day;
    when.push({
      id: "months",
      label: "month by month",
      mood: "teal",
      render: (active) => (
        <SlideFrame
          mood="teal"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.4} tilt={16} className="hidden lg:block absolute -left-6 top-[22%]">
                <StickerFlame className="h-30 w-26" />
              </Sticker>
              <Sticker active={active} delay={0.55} tilt={-20} className="absolute right-[6%] -bottom-5">
                <StickerBolt className="h-20 w-17 sm:h-24 sm:w-20" />
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>month by month</Kicker>
            <SketchFire className="h-8 w-7 text-[var(--pop)]" />
          </div>
          <Rise active={active} delay={0.05}>
            <h2 className="display text-[min(12cqw,5.5rem)]">
              <span className="relative inline-block text-[var(--pop)]">
                <SketchHighlight className="text-[var(--accent)]" />
                <span className="relative">{MONTHS[peakMonth]}</span>
              </span>{" "}
              was our loudest month.
            </h2>
          </Rise>
          <div className="mt-[min(7cqw,2.5rem)]">
            <SketchBarChart
              values={months}
              labels={months.map((v, m) => `${MONTHS[m]} · ${plural(v, "play")}`)}
              highlightIndex={peakMonth}
              active={active}
              ariaLabel={`everyone's plays by month, peaking in ${MONTHS[peakMonth]}`}
              className="h-[min(38cqw,13rem)] w-full"
              delay={0.25}
            />
            <div className="meta mt-2 flex justify-between text-[min(3.2cqw,0.8rem)] uppercase">
              {months.map((_, m) => (
                <span key={m} className="flex-1 text-center">
                  {MONTHS[m][0]}
                </span>
              ))}
            </div>
          </div>
          {busy && (
            <Rise active={active} delay={1} className="mt-6 max-w-2xl">
              <Lede>
                busiest single day: <span className="text-[var(--pop)]">{fmtDay(busy.date)}</span>, with {plural(busy.plays, "play")}
                {busy.listeners > 1 ? ` from ${busy.listeners.toLocaleString()} listeners` : ""}.
              </Lede>
            </Rise>
          )}
        </SlideFrame>
      ),
    });

    const days = e.weekday_plays;
    const peakDay = days.indexOf(Math.max(...days));
    const weekdayAvg = days.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const weekendAvg = days.slice(5).reduce((a, b) => a + b, 0) / 2;
    const diff = weekdayAvg > 0 ? Math.round(((weekendAvg - weekdayAvg) / weekdayAvg) * 100) : 0;
    const line =
      Math.abs(diff) < 8
        ? "weekday or weekend, the music never really slowed down."
        : diff > 0
          ? `weekends ran ${diff}% busier than the average weekday.`
          : `the average weekday got ${Math.round(((weekdayAvg - weekendAvg) / Math.max(1, weekendAvg)) * 100)}% more plays than a weekend day. music for getting through the week.`;
    when.push({
      id: "weekdays",
      label: "day of the week",
      mood: "yellow",
      render: (active) => (
        <SlideFrame
          mood="yellow"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.4} tilt={-14} className="absolute right-[6%] top-[10%]">
                <StickerMoonStars className="h-18 w-18 sm:h-22 sm:w-22" />
              </Sticker>
              <Sticker active={active} delay={0.55} tilt={16} className="hidden lg:block absolute -left-8 -bottom-8">
                <StickerFlower className="h-32 w-32" />
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>day of the week</Kicker>
            <SketchSun className="h-7 w-7 text-[var(--pop)]" />
          </div>
          <Rise active={active} delay={0.05}>
            <h2 className="display text-[min(12cqw,5.5rem)]">
              <span className="text-[var(--pop)]">{WEEKDAYS[peakDay]}s</span> hit different.
            </h2>
          </Rise>
          <div className="mt-[min(7cqw,2.5rem)]">
            <SketchBarChart
              values={days}
              labels={days.map((v, i) => `${WEEKDAYS[i]} · ${plural(v, "play")}`)}
              highlightIndex={peakDay}
              active={active}
              ariaLabel={`everyone's plays by day of the week, peaking on ${WEEKDAYS[peakDay]}`}
              className="h-[min(38cqw,13rem)] w-full"
              delay={0.25}
            />
            <div className="meta mt-2 flex justify-between text-[min(3.2cqw,0.8rem)] uppercase">
              {WEEKDAYS.map((d) => (
                <span key={d} className="flex-1 text-center">
                  {d.slice(0, 3)}
                </span>
              ))}
            </div>
          </div>
          <Rise active={active} delay={1} className="mt-6 max-w-2xl">
            <Lede>{line}</Lede>
          </Rise>
        </SlideFrame>
      ),
    });
  }

  const first = spot("first_play");
  const firstTrack = first?.track;
  const firstDate = first?.date;
  if (first && firstTrack && firstDate)
    when.push({
      id: "first-play",
      label: "the first song",
      mood: "ink",
      render: (active) => (
        <SlideFrame
          mood="ink"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.4} tilt={-12} className="hidden lg:block absolute left-[6%] top-[10%]">
                <StickerStar className="h-14 w-14" />
              </Sticker>
              <Sticker active={active} delay={0.55} tilt={10} className="absolute -right-4 -bottom-6">
                <StickerHeadphones className="h-24 w-24 sm:h-30 sm:w-30" />
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>{`the first song of ${g.year}`}</Kicker>
            <SketchMoon className="h-7 w-7 text-[var(--pop)]" />
          </div>
          <div className="@2xl:flex @2xl:items-center @2xl:gap-14">
            <div className="relative mb-8 w-[44cqw] max-w-[15rem] shrink-0 @2xl:mb-0 @2xl:mr-[calc(min(44cqw,15rem)*0.3)]">
              <motion.div className="absolute inset-0" animate={{ x: active ? "28%" : 0, rotate: active ? 160 : 0 }} transition={{ duration: 1.1, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}>
                <Disc className="h-full w-full text-[var(--pop)]" />
              </motion.div>
              <Pop active={active} tilt={-2} className="relative">
                <TealLink href={tealTrackUrl(first.artist ?? "", firstTrack)} className="block">
                  <Cover title={firstTrack} artist={first.artist ?? ""} className="aspect-square w-full rounded-sm" />
                </TealLink>
              </Pop>
            </div>
            <div className="min-w-0 flex-1">
              <Rise active={active} delay={0.15}>
                <p className="meta text-sm uppercase tracking-[0.14em] opacity-75">
                  {fmtDay(firstDate)} · {fmtClock(firstDate)} utc
                </p>
              </Rise>
              <Rise active={active} delay={0.25} y={40}>
                <h2 className="display mt-2 break-words" style={{ fontSize: fit(firstTrack, 12, 7) }}>
                  <TealLink href={tealTrackUrl(first.artist ?? "", firstTrack)}>{firstTrack}</TealLink>
                </h2>
              </Rise>
              {first.artist && (
                <Rise active={active} delay={0.35} className="mt-1">
                  <Lede>
                    <TealLink href={tealArtistUrl(first.artist)}>{first.artist}</TealLink>
                  </Lede>
                </Rise>
              )}
              <Rise active={active} delay={0.6} className="mt-6">
                <p className="mb-2 text-[min(4.2cqw,1.05rem)] opacity-80">the year on teal.fm kicked off with</p>
                <Person did={first.did} profiles={profiles} className="text-[min(5cqw,1.3rem)]" avatarClass="w-12" />
              </Rise>
            </div>
          </div>
        </SlideFrame>
      ),
    });
  after("tracks", ...when);

  // the people
  const people: DeckSection[] = [];
  const users = g.top_users.slice(0, 5);
  if (users.length > 0) {
    const [champ, ...rest] = users;
    people.push({
      id: "top-listeners",
      label: "top listeners",
      mood: "coral",
      render: (active) => (
        <SlideFrame
          mood="coral"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.4} tilt={-14} className="hidden lg:block absolute right-[4%] top-[10%]">
                <StickerCrown className="h-18 w-24" />
              </Sticker>
              <Sticker active={active} delay={0.55} tilt={16} className="absolute -right-8 -bottom-8">
                <StickerStar className="h-26 w-26 sm:h-32 sm:w-32" />
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>heaviest rotation</Kicker>
            <SketchCrown className="h-7 w-9 text-[var(--pop)]" />
          </div>
          <Rise active={active} delay={0.05}>
            <h2 className="display mb-[min(6cqw,2.5rem)] text-[min(11cqw,5.25rem)]">{g.year}'s most dedicated ears.</h2>
          </Rise>
          <div className="grid gap-[min(6cqw,2.5rem)] @3xl:grid-cols-[minmax(0,20rem)_1fr] @3xl:items-center">
            <Pop active={active} tilt={-2} className="cutout min-w-0 p-[min(5cqw,1.5rem)]">
              <SketchStamp className="mb-4 text-[var(--pop)]">#1 listener</SketchStamp>
              <Person did={champ.did} profiles={profiles} className="text-[min(5.4cqw,1.35rem)]" avatarClass="w-16" />
              <p className="display condensed mt-4 whitespace-nowrap text-[min(17cqw,4.25rem)] tnum">
                <CountUp value={Math.round(champ.minutes / 60)} active={active} delay={0.3} />
                <span className="ml-1.5 text-[0.36em] text-[var(--pop)]">hours</span>
              </p>
              <p className="text-sm opacity-80">
                {plural(champ.plays, "play")}, about {(champ.minutes / 60 / daysSoFar(g.year)).toFixed(1)} hours every day.
              </p>
            </Pop>
            {rest.length > 0 && (
              <ol className="grid gap-3">
                {rest.map((u, i) => (
                  <Rise as="li" key={u.did} active={active} delay={0.3 + i * 0.08} y={16} className="flex min-w-0 items-center gap-3 border-b border-dashed border-[var(--rule)] pb-3">
                    <span className="meta w-[2.5ch] shrink-0 text-right text-sm font-bold text-[var(--pop)]">{String(i + 2).padStart(2, "0")}</span>
                    <Person did={u.did} profiles={profiles} className="flex-1 text-[min(4.6cqw,1.15rem)]" avatarClass="w-12" />
                    <span className="meta shrink-0 text-right text-xs">
                      <span className="font-bold">{Math.round(u.minutes / 60).toLocaleString()}h</span>
                      <br />
                      <span className="opacity-70">{plural(u.plays, "play")}</span>
                    </span>
                  </Rise>
                ))}
              </ol>
            )}
          </div>
        </SlideFrame>
      ),
    });
  }

  const awardsSlide = (id: string, label: string, mood: "paper" | "teal", kicker: string, heading: string, kinds: SpotlightKind[], icon: ReactNode): DeckSection | null => {
    const winners = kinds.map(spot).filter((s): s is Spotlight => !!s && s.value > 0);
    if (winners.length === 0) return null;
    return {
      id,
      label,
      mood,
      render: (active) => (
        <SlideFrame
          mood={mood}
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.6} tilt={-10} className="hidden lg:block absolute right-[4%] top-[8%]">
                {mood === "paper" ? <StickerHeartBadge className="h-16 w-17" /> : <StickerBolt className="h-20 w-17" />}
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>{kicker}</Kicker>
            {icon}
          </div>
          <Rise active={active} delay={0.05}>
            <h2 className="display mb-[min(6cqw,2.5rem)] text-[min(11cqw,5.25rem)]">{heading}</h2>
          </Rise>
          <ul className="grid grid-cols-1 gap-[min(4cqw,1.25rem)] @3xl:grid-cols-3">
            {winners.map((s, i) => (
              <AwardCard key={s.kind} s={s} profiles={profiles} active={active} delay={0.2 + i * 0.15} />
            ))}
          </ul>
        </SlideFrame>
      ),
    };
  };

  const dedicated = awardsSlide("awards-dedicated", "the dedicated", "paper", "awards, part one", "the ones who never pressed pause.", ["most_days", "streak", "marathon"], <SketchClock className="h-8 w-8 text-[var(--pop)]" />);
  const obsessed = awardsSlide("awards-obsessed", "the obsessed", "teal", "awards, part two", "the deep divers and the devoted.", ["explorer", "superfan", "on_repeat"], <SketchWave className="h-6 w-14 text-[var(--pop)]" />);
  for (const x of [dedicated, obsessed]) if (x) people.push(x);
  after("spread", ...people);

  // shoutouts to things people built on top of teal
  const [tools, everywhere] = BUILT_ON_TEAL;
  const shoutoutSlide = (id: string, label: string, mood: "yellow" | "paper", kicker: string, heading: string, items: Shoutout[], icon: ReactNode, stickers: (active: boolean) => ReactNode): DeckSection => ({
    id,
    label,
    mood,
    render: (active) => (
      <SlideFrame mood={mood} format="scroll" stickers={stickers(active)}>
        <div className="flex items-start justify-between">
          <Kicker active={active}>{kicker}</Kicker>
          {icon}
        </div>
        <Rise active={active} delay={0.05}>
          <h2 className="display mb-[min(6cqw,2.5rem)] text-[min(11cqw,5.25rem)]">{heading}</h2>
        </Rise>
        <ul className="grid grid-cols-1 gap-[min(5cqw,1.75rem)] @3xl:grid-cols-2">
          {items.map((x, i) => (
            <ShoutoutCard key={x.name} x={x} active={active} delay={0.2 + i * 0.15} tilt={i % 2 ? 1.5 : -1.5} />
          ))}
        </ul>
      </SlideFrame>
    ),
  });

  after(
    "spread",
    shoutoutSlide("built-on-teal", "built on teal", "yellow", "showcase: built on teal, part one", "getting your plays in.", tools, <SketchSparkle className="h-8 w-8 text-[var(--pop)]" />, (active) => (
      <>
        <Sticker active={active} delay={0.5} tilt={-12} className="hidden lg:block absolute right-[4%] top-[8%]">
          <StickerMixtape className="h-16 w-22" />
        </Sticker>
        <Sticker active={active} delay={0.65} tilt={18} className="absolute -right-8 -bottom-8">
          <StickerCD className="h-24 w-24 sm:h-30 sm:w-30" />
        </Sticker>
      </>
    )),
    shoutoutSlide("built-on-teal-2", "teal out in the wild", "paper", "showcase: built on teal, part two", "your music, showing up everywhere.", everywhere, <SketchHeart className="h-7 w-7 text-[var(--pop)]" />, (active) => (
      <Sticker active={active} delay={0.6} tilt={-10} className="hidden lg:block absolute right-[4%] top-[8%]">
        <StickerPlanet className="h-18 w-24" />
      </Sticker>
    )),
    {
      id: "baileys-ipod",
      label: "ipod stamper",
      mood: "ink",
      render: (active) => (
        <SlideFrame
          mood="ink"
          format="scroll"
          stickers={
            <Sticker active={active} delay={0.6} tilt={14} className="hidden lg:block absolute -left-8 -bottom-8">
              <StickerHeadphones className="h-30 w-30" />
            </Sticker>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>showcase: built on teal, part three</Kicker>
            <SketchSparkle className="h-8 w-8 text-[var(--pop)]" />
          </div>
          <div className="grid gap-[min(6cqw,3rem)] @3xl:grid-cols-[minmax(0,1fr)_minmax(0,600px)] @3xl:items-center">
            <div className="min-w-0">
              <Rise active={active} delay={0.05}>
                <h2 className="display text-[min(13cqw,4.75rem)]">ipod stamper.</h2>
              </Rise>
              <Rise active={active} delay={0.2}>
                <p className="font-hand mt-2 text-[1.6rem] leading-none text-[var(--pop)]">
                  by <TealLink href="https://bsky.app/profile/pds.dad">bailey townsend</TealLink>
                </p>
              </Rise>
              <Rise active={active} delay={0.3} className="mt-5 max-w-xl">
                <Lede>plug in an ipod nano, and its plays sync straight to a pds and onto teal.fm. the click wheel lives on.</Lede>
              </Rise>
            </div>
            <Rise active={active} delay={0.35} className="min-w-0">
              <BskyEmbed uri="at://did:plc:rnpkyqnmsw4ipey6eotbdnnf/app.bsky.feed.post/3n2mnwzsrf22s" colorMode="dark" />
            </Rise>
          </div>
        </SlideFrame>
      ),
    },
  );

  return out;
}
