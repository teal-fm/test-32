import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { useEffect } from "react";
import { artistImage, plural, tealArtistUrl, tealTrackUrl, useGlobalWrapped, type GlobalWrappedData } from "@/wrapped/data";
import { ScrollDeck, type DeckSection } from "@/wrapped/formats";
import { extraSections, ordinal } from "@/wrapped/global";
import { fit, Kicker, Lede, Note, SlideFrame } from "@/wrapped/slides";
import { ArtistPhoto, CountUp, Cover, Disc, ErrorScreen, Handwritten, LoadingScreen, Pop, prefetchCovers, Rise, SketchBarChart, SketchCrown, SketchDivider, SketchFlower, SketchGlobe, SketchHeadphones, SketchHeart, SketchRainbow, SketchUnderline, Sticker, StickerBolt, StickerBoombox, StickerCD, StickerCrown, StickerFlame, StickerFlower, StickerHeadphones, StickerHeartBadge, StickerMixtape, StickerNotes, StickerPlanet, StickerRainbowCloud, StickerSmiley, StickerStar, StickerVinyl, TapeStrip, TealLink } from "@/wrapped/ui";

export const Route = createFileRoute("/global-wrapped/$year")({
  component: GlobalWrapped,
  head: ({ params }) => ({
    meta: [
      { title: `everyone's ${params.year} on teal.fm` },
      { name: "description", content: `the whole teal.fm community's ${params.year} in music.` },
    ],
  }),
});

function GlobalWrapped() {
  const { year } = Route.useParams();
  const state = useGlobalWrapped(year);
  useEffect(() => {
    if (state.status !== "ready") return;
    const { top_tracks, extras } = state.data;
    prefetchCovers(top_tracks.slice(0, 10));
    if (extras) prefetchCovers(extras.top_albums.map((a) => ({ title: a.title, artist: a.artist, release_mb_id: a.release_mb_id ?? undefined, release_name: a.title })));
  }, [state]);
  if (state.status === "loading") return <LoadingScreen label="adding up everyone's plays" />;
  if (state.status === "error")
    return (
      <ErrorScreen title="hmm." message={state.message}>
        <Link to="/" className="inline-flex min-h-11 items-center rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-5 font-semibold text-[var(--bg)] shadow-[3px_3px_0_var(--shadow)]">
          back home
        </Link>
      </ErrorScreen>
    );
  return <ScrollDeck badge={`teal.fm · everyone · ${year}`} sections={withExtras(globalSections(state.data), extraSections(state.data))} />;
}

/** Slots each extra section in after the section it follows. */
function withExtras(base: DeckSection[], extras: Record<string, DeckSection[]>) {
  return base.flatMap((s) => [s, ...(extras[s.id] ?? [])]);
}

function Percentiles({ title, data, active, format, delay = 0 }: { title: string; data: Array<[number, number]>; active: boolean; format: (v: number) => string; delay?: number }) {
  const rows = data.filter(([p]) => p < 100);
  const logs = rows.map(([, v]) => Math.log10(Math.max(1, v)));
  const medianIdx = rows.findIndex(([p]) => p === 50);
  const median = data.find(([p]) => p === 50)?.[1] ?? 0;
  const top = data.find(([p]) => p === 95)?.[1] ?? rows[rows.length - 1]?.[1] ?? 0;
  return (
    <Rise active={active} delay={delay} className="cutout p-4">
      <p className="meta mb-2 text-xs uppercase tracking-[0.14em] opacity-75">{title}</p>
      <SketchBarChart
        values={logs}
        labels={rows.map(([p, v]) => `${p === 0 ? "lightest listener" : p === 50 ? "median" : `${ordinal(p)} percentile`} · ${format(v)}`)}
        highlightIndex={medianIdx}
        active={active}
        ariaLabel={`${title}: median ${format(median)}, top 5% ${format(top)}`}
        className="h-24 w-full"
        delay={delay}
      />
      <p className="meta mt-2 text-xs">
        median <span className="font-bold">{format(median)}</span> · top 5% <span className="font-bold">{format(top)}+</span>
      </p>
    </Rise>
  );
}

function globalSections(g: GlobalWrappedData): DeckSection[] {
  const s: DeckSection[] = [];
  const a = g.top_artists[0];
  const t = g.top_tracks[0];
  const hours = Math.round(g.verified_minutes / 60);
  const catalogDigits = Math.max(4, ...[g.unique_artists, g.unique_tracks].map((v) => v.toLocaleString().length));

  s.push({
    id: "intro",
    label: "intro",
    mood: "teal",
    render: (active) => (
      <SlideFrame
        mood="teal"
        format="scroll"
        stickers={
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="hidden lg:block absolute left-[5%] top-[11%]">
              <StickerNotes className="h-18 w-18" />
            </Sticker>
            <Sticker active={active} delay={0.48} tilt={20} className="hidden lg:block absolute left-[12%] top-[16%]">
              <StickerStar className="h-10 w-10" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-16} className="absolute -right-10 -bottom-10">
              <StickerVinyl className="h-38 w-38 sm:h-46 sm:w-46" />
            </Sticker>
          </>
        }
      >
        <div className="flex items-center justify-between">
          <Kicker active={active}>teal.fm · everyone</Kicker>
          <SketchGlobe className="h-8 w-8 text-[var(--pop)]" />
        </div>
        <Rise active={active} delay={0.05} y={80}>
          <h1 className="display condensed relative inline-block text-[min(36cqw,18rem)]">
            {g.year}
            <SketchUnderline className="mt-[0.04em] h-[0.13em] w-full text-[var(--accent)]" />
          </h1>
        </Rise>
        <Rise active={active} delay={0.3} className="mt-5 max-w-2xl">
          <Lede>the whole community's year in music, added up. scroll ↓</Lede>
        </Rise>
      </SlideFrame>
    ),
  });

  s.push({
    id: "listeners",
    label: "listeners",
    mood: "paper",
    render: (active) => (
      <SlideFrame
        mood="paper"
        format="scroll"
        stickers={
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="hidden lg:block absolute left-[14%] -bottom-5">
              <StickerSmiley className="h-24 w-24" />
            </Sticker>
            <Sticker active={active} delay={0.5} tilt={18} className="hidden lg:block absolute left-[32%] bottom-2">
              <StickerHeartBadge className="h-16 w-17" />
            </Sticker>
            <Sticker active={active} delay={0.65} tilt={-20} className="absolute right-[12%] -bottom-4">
              <StickerFlower className="h-22 w-22 sm:h-26 sm:w-26" />
            </Sticker>
          </>
        }
      >
        <div className="flex items-start justify-between">
          <Kicker active={active}>the community</Kicker>
          <SketchHeart className="h-7 w-7 text-[var(--pop)]" />
        </div>
        <Rise active={active} delay={0.1} y={60}>
          <p className="display condensed text-[min(34cqw,16rem)] tnum">
            <CountUp value={g.total_users} active={active} />
          </p>
        </Rise>
        <Rise active={active} delay={0.3} className="mt-3 max-w-2xl">
          <Lede>listeners scrobbled their {g.year} to teal.fm, every play stored in their own atproto repo.</Lede>
        </Rise>
      </SlideFrame>
    ),
  });

  s.push({
    id: "hours",
    label: "hours",
    mood: "yellow",
    render: (active) => (
      <SlideFrame
        mood="yellow"
        format="scroll"
        stickers={
          <>
            <Sticker active={active} delay={0.35} tilt={-18} className="hidden lg:block absolute -left-6 top-[44%]">
              <StickerBolt className="h-28 w-24" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={16} className="absolute right-[5%] top-[34%]">
              <StickerHeadphones className="h-28 w-28 sm:h-36 sm:w-36" />
            </Sticker>
          </>
        }
      >
        <div className="flex items-start justify-between">
          <Kicker active={active}>together, we listened to</Kicker>
          <SketchHeadphones className="h-8 w-8 text-[var(--pop)]" />
        </div>
        <Rise active={active} delay={0.1} y={60}>
          <p className="display condensed text-[min(28cqw,14rem)] tnum">
            <CountUp value={hours} active={active} duration={2.4} />
          </p>
        </Rise>
        <Rise active={active} delay={0.25}>
          <p className="display text-[min(10cqw,4.5rem)]">hours of music</p>
        </Rise>
        <Rise active={active} delay={0.6} className="mt-5 max-w-xl">
          <Note>that's {Math.round(hours / 24).toLocaleString()} days back to back, counting only plays matched to MusicBrainz.</Note>
        </Rise>
      </SlideFrame>
    ),
  });

  s.push({
    id: "catalog",
    label: "artists and songs",
    mood: "paper",
    render: (active) => (
      <SlideFrame
        mood="paper"
        format="scroll"
        stickers={
          <>
            <Sticker active={active} delay={0.35} tilt={-10} className="hidden lg:block absolute left-[46%] top-[8%]">
              <StickerRainbowCloud className="h-22 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={14} className="absolute right-[8%] top-[12%]">
              <StickerCD className="h-24 w-24 sm:h-30 sm:w-30" />
            </Sticker>
            <Sticker active={active} delay={0.68} tilt={-18} className="hidden lg:block absolute left-[4%] bottom-[16%]">
              <StickerMixtape className="h-16 w-22" />
            </Sticker>
          </>
        }
      >
        <div className="flex items-start justify-between">
          <Kicker active={active}>all together</Kicker>
          <SketchRainbow className="h-7 w-10 text-[var(--pop)]" />
        </div>
        <SketchDivider className="mb-6 text-[var(--rule)]" />
        <div className="grid gap-[min(6cqw,3rem)] @3xl:grid-cols-2">
          {[
            { v: g.unique_artists, k: "different artists" },
            { v: g.unique_tracks, k: "different songs" },
          ].map((x, i) => (
            <Rise key={x.k} active={active} delay={0.1 + i * 0.2} y={50} className="min-w-0">
              {/* sized against its own column (each cell is a container), by digit count, so two big counts side by side never collide */}
              <div className="@container">
                <p className="display condensed tnum whitespace-nowrap" style={{ fontSize: `min(${(175 / catalogDigits).toFixed(2)}cqw, 11rem)` }}>
                  <CountUp value={x.v} active={active} delay={0.1 + i * 0.2} />
                </p>
              </div>
              <p className="display text-[min(8cqw,3rem)]">{x.k}</p>
            </Rise>
          ))}
        </div>
      </SlideFrame>
    ),
  });

  if (a)
    s.push({
      id: "top-artist",
      label: "top artist",
      mood: "coral",
      render: (active) => (
        <SlideFrame
          mood="coral"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.35} tilt={-14} className="hidden lg:block absolute -left-4 -bottom-4">
                <StickerStar className="h-28 w-28" />
              </Sticker>
              <Sticker active={active} delay={0.48} tilt={16} className="hidden lg:block absolute left-[5%] bottom-[10%]">
                <StickerCrown className="h-18 w-24" />
              </Sticker>
              <Sticker active={active} delay={0.6} tilt={-8} className="absolute left-[10%] -bottom-3">
                <StickerHeartBadge className="h-16 w-17 sm:h-20 sm:w-22" />
              </Sticker>
            </>
          }
        >
          <div className="flex items-start justify-between">
            <Kicker active={active}>teal.fm's #1 artist</Kicker>
            <SketchCrown className="h-7 w-9 text-[var(--pop)]" />
          </div>
          <div className="@2xl:flex @2xl:items-end @2xl:gap-12">
            <Pop active={active} tilt={-2} className="relative w-[56cqw] max-w-[20rem] shrink-0">
              <TapeStrip variant="striped" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rotate-2" />
              <TealLink href={tealArtistUrl(a.name)} className="taped block">
                <ArtistPhoto name={a.name} src={artistImage(a)} className="aspect-square w-full rounded-md" />
              </TealLink>
            </Pop>
            <div className="min-w-0 flex-1">
              <Rise active={active} delay={0.2} y={40}>
                <h2 className="display mt-6 break-words" style={{ fontSize: fit(a.name, 16, 8) }}>
                  <TealLink href={tealArtistUrl(a.name)}>{a.name}</TealLink>
                </h2>
              </Rise>
              <Rise active={active} delay={0.4} className="mt-4">
                <Lede>
                  {plural(a.plays, "play")} · {Math.round(a.minutes / 60).toLocaleString()} hours across the whole network.
                </Lede>
              </Rise>
            </div>
          </div>
        </SlideFrame>
      ),
    });

  if (g.top_artists.length > 1)
    s.push({
      id: "artists",
      label: "top artists",
      mood: "paper",
      render: (active) => (
        <SlideFrame
          mood="paper"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.35} tilt={-24} className="absolute -right-16 top-[38%]">
                <StickerVinyl className="h-40 w-40 sm:h-52 sm:w-52" />
              </Sticker>
              <Sticker active={active} delay={0.52} tilt={14} className="hidden lg:block absolute right-[10%] top-[32%]">
                <StickerNotes className="h-13 w-13" />
              </Sticker>
            </>
          }
        >
          <Kicker active={active}>everyone's rotation</Kicker>
          <ol className="grid grid-cols-1 gap-x-10 gap-y-[min(3cqw,1rem)] @3xl:grid-flow-col @3xl:grid-cols-2 @3xl:grid-rows-5">
            {g.top_artists.slice(1, 10).map((x, i) => (
              <Rise as="li" key={x.name} active={active} delay={0.1 + i * 0.06} y={16} className="flex min-w-0 items-center gap-4 border-b border-dashed border-[var(--rule)] pb-[min(3cqw,1rem)]">
                <span className="meta w-[2.5ch] shrink-0 text-right text-sm font-bold text-[var(--pop)]">{String(i + 2).padStart(2, "0")}</span>
                <TealLink href={tealArtistUrl(x.name)} className="flex min-w-0 flex-1 items-center gap-4">
                  <ArtistPhoto name={x.name} src={artistImage(x)} className="aspect-square w-14 shrink-0 rounded-xl border-2 border-[var(--ink)]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[min(4.8cqw,1.35rem)] font-semibold leading-tight tracking-[-0.015em]">{x.name}</p>
                    <p className="meta text-xs opacity-70">{plural(x.plays, "play")}</p>
                  </div>
                </TealLink>
              </Rise>
            ))}
          </ol>
        </SlideFrame>
      ),
    });

  if (t)
    s.push({
      id: "top-track",
      label: "top song",
      mood: "ink",
      render: (active) => (
        <SlideFrame
          mood="ink"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.4} tilt={-14} className="hidden lg:block absolute left-[10%] -bottom-8">
                <StickerCD className="h-26 w-26" />
              </Sticker>
              <Sticker active={active} delay={0.52} tilt={8} className="absolute left-[44%] -bottom-4">
                <StickerMixtape className="h-16 w-24 sm:h-18 sm:w-26" />
              </Sticker>
              <Sticker active={active} delay={0.65} tilt={-10} className="absolute right-[6%] -bottom-6">
                <StickerBoombox className="h-20 w-30 sm:h-26 sm:w-38" />
              </Sticker>
            </>
          }
        >
          <Kicker active={active}>teal.fm's song of the year</Kicker>
          <div className="@2xl:flex @2xl:items-center @2xl:gap-14">
            <div className="relative mb-8 w-[54cqw] max-w-[19rem] shrink-0 @2xl:mb-0 @2xl:mr-[calc(min(54cqw,19rem)*0.36)]">
              <motion.div className="absolute inset-0" animate={{ x: active ? "34%" : 0, rotate: active ? 180 : 0 }} transition={{ duration: 1.1, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}>
                <Disc className="h-full w-full text-[var(--pop)]" />
              </motion.div>
              <Pop active={active} tilt={-2} className="relative">
                <TapeStrip variant="coral" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 -rotate-2" />
                <TealLink href={tealTrackUrl(t.artist, t.title)} className="taped block">
                  <Cover title={t.title} artist={t.artist} releaseMbId={t.release_mb_id} releaseName={t.release_name} className="aspect-square w-full rounded-sm" />
                </TealLink>
              </Pop>
            </div>
            <div className="min-w-0 flex-1">
              <Rise active={active} delay={0.25} y={40}>
                <h2 className="display break-words" style={{ fontSize: fit(t.title, 15, 8) }}>
                  <TealLink href={tealTrackUrl(t.artist, t.title)}>{t.title}</TealLink>
                </h2>
              </Rise>
              <Rise active={active} delay={0.4} className="mt-3">
                <Lede>
                  <TealLink href={tealArtistUrl(t.artist)}>{t.artist}</TealLink> · <span className="meta text-[0.8em] text-[var(--pop)]">{plural(t.plays, "play")}</span>
                </Lede>
              </Rise>
            </div>
          </div>
        </SlideFrame>
      ),
    });

  if (g.top_tracks.length > 1)
    s.push({
      id: "tracks",
      label: "top songs",
      mood: "paper",
      render: (active) => (
        <SlideFrame
          mood="paper"
          format="scroll"
          stickers={
            <>
              <Sticker active={active} delay={0.35} tilt={-18} className="hidden lg:block absolute -left-6 top-[12%]">
                <StickerFlower className="h-26 w-26" />
              </Sticker>
              <Sticker active={active} delay={0.5} tilt={14} className="hidden lg:block absolute left-[10%] top-[16%]">
                <StickerNotes className="h-11 w-11" />
              </Sticker>
              <Sticker active={active} delay={0.62} tilt={-12} className="absolute -right-6 -bottom-6">
                <StickerSmiley className="h-26 w-26 sm:h-32 sm:w-32" />
              </Sticker>
            </>
          }
        >
          <Kicker active={active}>on everyone's repeat</Kicker>
          <ol className="grid grid-cols-1 gap-x-10 gap-y-3 @3xl:grid-flow-col @3xl:grid-cols-2 @3xl:grid-rows-5">
            {g.top_tracks.slice(1, 10).map((x, i) => (
              <Rise as="li" key={`${x.title}-${x.artist}`} active={active} delay={0.1 + i * 0.06} y={16} className="flex min-w-0 items-center gap-3 border-b border-dashed border-[var(--rule)] pb-2.5">
                <span className="meta w-[2.5ch] shrink-0 text-right text-sm font-bold text-[var(--pop)]">{String(i + 2).padStart(2, "0")}</span>
                <TealLink href={tealTrackUrl(x.artist, x.title)} className="flex min-w-0 flex-1 items-center gap-3">
                  <Cover title={x.title} artist={x.artist} releaseMbId={x.release_mb_id} releaseName={x.release_name} className="h-12 w-12 shrink-0 rounded-md border-2 border-[var(--ink)]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[min(4.6cqw,1.15rem)] font-semibold leading-tight">{x.title}</p>
                    <p className="truncate text-xs opacity-70">{x.artist}</p>
                  </div>
                </TealLink>
                <span className="meta shrink-0 text-xs font-medium">{x.plays}×</span>
              </Rise>
            ))}
          </ol>
        </SlideFrame>
      ),
    });

  s.push({
    id: "spread",
    label: "how much people listened",
    mood: "teal",
    render: (active) => (
      <SlideFrame
        mood="teal"
        format="scroll"
        stickers={
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="hidden lg:block absolute -right-5 top-[16%]">
              <StickerFlame className="h-28 w-24" />
            </Sticker>
            <Sticker active={active} delay={0.54} tilt={24} className="hidden lg:block absolute right-[5%] top-[44%]">
              <StickerBolt className="h-22 w-18" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-18} className="hidden lg:block absolute -right-4 bottom-[10%]">
              <StickerStar className="h-18 w-18" />
            </Sticker>
          </>
        }
      >
        <Kicker active={active}>where do you land?</Kicker>
        <Rise active={active} delay={0.05}>
          <h2 className="display mb-[min(6cqw,2.5rem)] text-[min(11cqw,5.25rem)]">every listener, lined up.</h2>
        </Rise>
        <div className="grid gap-5 @2xl:grid-cols-2">
          <Percentiles title="hours listened" data={g.distribution.minutes_percentiles} active={active} format={(v) => `${(v / 60).toFixed(v < 600 ? 1 : 0)}h`} delay={0.1} />
          <Percentiles title="plays" data={g.distribution.plays_percentiles} active={active} format={(v) => Math.round(v).toLocaleString()} delay={0.2} />
          <Percentiles title="different artists" data={g.distribution.artists_percentiles} active={active} format={(v) => Math.round(v).toLocaleString()} delay={0.3} />
          <Percentiles title="different songs" data={g.distribution.tracks_percentiles} active={active} format={(v) => Math.round(v).toLocaleString()} delay={0.4} />
        </div>
        <Rise active={active} delay={0.8} className="mt-6">
          <Note>bars run from the lightest listener to the top 5%, on a log scale. the bright bar is the median.</Note>
        </Rise>
      </SlideFrame>
    ),
  });

  s.push({
    id: "outro",
    label: "thanks",
    mood: "coral",
    render: (active) => (
      <SlideFrame
        mood="coral"
        format="scroll"
        stickers={
          <>
            <Sticker active={active} delay={0.35} tilt={-18} className="hidden lg:block absolute left-[8%] top-[11%]">
              <StickerPlanet className="h-20 w-26" />
            </Sticker>
            <Sticker active={active} delay={0.48} tilt={22} className="absolute right-[10%] top-[13%]">
              <StickerHeartBadge className="h-18 w-20 sm:h-24 sm:w-26" />
            </Sticker>
            <Sticker active={active} delay={0.58} tilt={-14} className="absolute -left-12 -bottom-12">
              <StickerVinyl className="h-38 w-38 sm:h-46 sm:w-46" />
            </Sticker>
            <Sticker active={active} delay={0.68} tilt={-12} className="hidden lg:block absolute -right-6 bottom-[8%]">
              <StickerRainbowCloud className="h-24 w-32" />
            </Sticker>
            <Sticker active={active} delay={0.78} tilt={16} className="hidden lg:block absolute left-[46%] bottom-3">
              <StickerStar className="h-11 w-11" />
            </Sticker>
          </>
        }
      >
        <div className="flex items-center justify-between">
          <Kicker active={active}>that's everyone</Kicker>
          <div className="flex items-center gap-2">
            <SketchFlower className="h-7 w-7 text-[var(--accent)]" />
            <SketchHeart className="h-7 w-7 text-[var(--pop)]" />
          </div>
        </div>
        <Rise active={active} delay={0.1}>
          <h2 className="display text-[min(13cqw,6.75rem)]">thanks for making {g.year} sound like this.</h2>
        </Rise>
        <Rise active={active} delay={0.3} className="mt-6">
          <p className="text-[min(5.5cqw,1.6rem)] font-medium">
            —{" "}
            <a className="text-[1.45em] font-normal hover:underline" href="https://bsky.app/profile/did:plc:tas6hj2xjrqben5653v5kohk" target="_blank" rel="noopener noreferrer">
              <Handwritten active={active} delay={0.3}>
                Matt
              </Handwritten>
            </a>{" "}
            &{" "}
            <a className="text-[1.45em] font-normal hover:underline" href="https://bsky.app/profile/did:plc:k644h4rq5bjfzcetgsa6tuby" target="_blank" rel="noopener noreferrer">
              <Handwritten active={active} delay={0.5}>
                Natalie
              </Handwritten>
            </a>
          </p>
        </Rise>
        <Rise active={active} delay={0.5} className="mt-8">
          <Link to="/" className="inline-flex min-h-11 items-center rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-6 font-semibold text-[var(--bg)] shadow-[3px_3px_0_var(--shadow)] transition-transform hover:-translate-y-0.5">
            now see your own year →
          </Link>
        </Rise>
      </SlideFrame>
    ),
  });

  return s;
}
