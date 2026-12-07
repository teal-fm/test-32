import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import {
  artistImage,
  bskyIntent,
  buddyName,
  buddyUrl,
  compareYears,
  tealAlbumUrl,
  tealArtistUrl,
  tealTrackUrl,
  fmtDuration,
  hourLabel,
  MONTHS,
  minutesYardstick,
  plural,
  YEAR,
  type Derived,
  type WrappedData,
} from "./data";
import type { ShareKind } from "./share";
import {
  ArtistPhoto,
  CountUp,
  Cover,
  Disc,
  Handwritten,
  moodProps,
  Pop,
  Rise,
  TealLink,
  SketchArrow,
  SketchBarChart,
  SketchCassette,
  SketchCircle,
  SketchClock,
  SketchCrown,
  SketchDivider,
  SketchFire,
  SketchFlower,
  SketchHeadphones,
  SketchHeart,
  SketchHighlight,
  SketchMeter,
  SketchMoon,
  SketchNote,
  SketchRainbow,
  SketchRays,
  SketchSparkle,
  SketchSun,
  SketchUnderline,
  SketchWave,
  Sticker,
  StickerBolt,
  StickerBoombox,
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
  type Mood,
} from "./ui";

/** The formats a person can pick for their own year. */
export type PersonalFormat = "stories" | "recap";
/** How a slide is laid out; "scroll" is the global page's full-width deck. */
export type Format = PersonalFormat | "scroll";

export interface SlideActions {
  share: (kind: ShareKind) => void;
  busy: ShareKind | null;
  restart?: () => void;
  openRecap?: () => void;
}

export interface SlideProps {
  d: WrappedData;
  x: Derived;
  handle: string;
  active: boolean;
  format: Format;
  actions: SlideActions;
}

export interface SlideDef {
  id: string;
  mood: Mood;
  /** ms before stories auto-advance; Infinity waits for the listener */
  duration: number;
  label: string;
  Component: (p: SlideProps) => ReactNode;
}

/* ───────────────────────── frame + type ───────────────────────── */

export function SlideFrame({
  mood,
  format,
  children,
  stickers,
  className = "",
  align = "center",
}: {
  mood: Mood;
  format: Format;
  children: ReactNode;
  stickers?: ReactNode;
  className?: string;
  align?: "center" | "start";
}) {
  return (
    <div
      className={`ruled grain @container relative isolate flex h-full w-full flex-col overflow-hidden ${className}`}
      {...moodProps(mood)}
    >
      {stickers && (
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-0 z-0 overflow-hidden select-none ${format === "stories" ? "opacity-85" : ""}`}
        >
          {stickers}
        </div>
      )}
      <div
        className={`relative z-10 mx-auto flex w-full flex-1 flex-col px-[max(1.25rem,6cqw)] ${
          align === "center" ? "justify-center" : "justify-start"
        } ${
          format === "stories"
            ? "min-h-0 max-w-[36rem] overflow-y-auto pt-[4.75rem] pb-[max(1.5rem,env(safe-area-inset-bottom))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : "max-w-6xl py-20 md:pr-14"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

export function Kicker({ children, active, delay = 0 }: { children: ReactNode; active: boolean; delay?: number }) {
  if (typeof children === "string") {
    return (
      <p className="mb-[min(3cqw,1rem)] text-[clamp(1.45rem,5.4cqw,1.95rem)] leading-none text-[var(--pop)]">
        <Handwritten active={active} delay={delay}>
          {children}
        </Handwritten>
      </p>
    );
  }
  return (
    <Rise active={active} delay={delay} y={12}>
      <p className="font-hand mb-[min(3cqw,1rem)] text-[clamp(1.35rem,5.2cqw,1.85rem)] leading-none text-[var(--pop)]">
        {children}
      </p>
    </Rise>
  );
}

export function Lede({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-[min(5.6cqw,1.65rem)] font-medium leading-[1.22] tracking-[-0.01em] text-balance ${className}`}>
      {children}
    </p>
  );
}

export function Note({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p className={`text-[min(4.2cqw,1.05rem)] font-normal leading-snug opacity-80 text-pretty ${className}`}>
      {children}
    </p>
  );
}

/** Font size that keeps a name or title on as few lines as possible. */
export function fit(text: string, max: number, min: number, budget = 120) {
  const longestWord = Math.max(1, ...text.split(/\s+/).map((w) => w.length));
  const v = Math.max(min, Math.min(max, budget / longestWord, (budget * 1.9) / Math.max(1, text.length)));
  return `min(${v.toFixed(2)}cqw, ${(v * 0.5).toFixed(2)}rem)`;
}

/** A short beat after a slide opens, for teaser-then-reveal slides. */
function useBeat(active: boolean, ms: number) {
  const reduce = useReducedMotion();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!active) {
      setOn(false);
      return;
    }
    if (reduce) {
      setOn(true);
      return;
    }
    const t = setTimeout(() => setOn(true), ms);
    return () => clearTimeout(t);
  }, [active, ms, reduce]);
  return on;
}

export function Btn({
  children,
  onClick,
  href,
  variant = "solid",
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  variant?: "solid" | "ghost";
  disabled?: boolean;
}) {
  const cls = `pointer-events-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ink)] px-5 text-[0.9rem] font-semibold transition-[transform,opacity,background-color] duration-200 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${
    variant === "solid"
      ? "bg-[var(--ink)] text-[var(--bg)] shadow-[3px_3px_0_var(--shadow)]"
      : "bg-[var(--card)]/70 hover:bg-current/10"
  }`;
  if (href)
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls} data-interactive>
        {children}
      </a>
    );
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cls} data-interactive>
      {children}
    </button>
  );
}

/* ───────────────────────── slides ───────────────────────── */

function Intro({ d, handle, active, format }: SlideProps) {
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="teal"
      format={format}
      stickers={
        wide ? (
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
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="absolute left-3 top-[10%]">
              <StickerNotes className="h-13 w-13" />
            </Sticker>
            <Sticker active={active} delay={0.48} tilt={20} className="absolute left-13 top-[12%]">
              <StickerStar className="h-8 w-8" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-16} className="absolute -right-9 -bottom-9">
              <StickerVinyl className="h-34 w-34" />
            </Sticker>
          </>
        )
      }
    >
      <h1 className="display condensed relative">
        <Rise active={active} delay={0.05} y={80} as="span" className="block text-[min(40cqw,18rem)]">
          20
        </Rise>
        <Rise active={active} delay={0.15} y={80} as="span" className="relative inline-block text-[min(40cqw,18rem)] -mt-[0.06em] pl-[0.3em]">
          26
          <SketchUnderline className="mt-[0.04em] h-[0.13em] w-full text-[var(--accent)]" />
        </Rise>
        <Pop active={active} delay={0.5} tilt={-5} className="absolute left-[54%] top-[32%] w-[28cqw] max-w-44">
          {d.profile_picture ? (
            <div className="relative">
              <TapeStrip variant="coral" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rotate-3" />
              <div className="taped rounded-full">
                <img src={d.profile_picture} alt="" className="aspect-square w-full rounded-full object-cover" crossOrigin="anonymous" />
              </div>
            </div>
          ) : (
            <SketchSparkle className="mx-auto h-[16cqw] max-h-20 w-[16cqw] max-w-20 text-[var(--pop)]" />
          )}
        </Pop>
      </h1>
      <Rise active={active} delay={0.35} className="mt-[min(6cqw,2rem)]">
        <Lede>
          hey <span className="meta rounded-lg border border-[var(--ink)] bg-[var(--card)] px-2 py-0.5 text-[0.85em]">@{handle}</span>, here's your year in music.
        </Lede>
      </Rise>
      <Rise active={active} delay={0.65} className="mt-auto pt-6">
        <p className="meta flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em]">
          {format === "stories" || format === "recap" ? (
            <>
              tap to start
              <motion.span animate={{ x: [0, 6, 0] }} transition={{ repeat: Infinity, duration: 1.2 }}>
                →
              </motion.span>
            </>
          ) : (
            <>
              scroll
              <motion.span animate={{ y: [0, 6, 0] }} transition={{ repeat: Infinity, duration: 1.2 }}>
                ↓
              </motion.span>
            </>
          )}
        </p>
      </Rise>
    </SlideFrame>
  );
}

function Minutes({ d, x, active, format }: SlideProps) {
  const minutes = Math.round(d.total_minutes);
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="yellow"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.4} tilt={-18} className="hidden lg:block absolute -left-6 top-[44%]">
              <StickerBolt className="h-28 w-24" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={16} className="absolute right-[5%] top-[34%]">
              <StickerHeadphones className="h-28 w-28 sm:h-36 sm:w-36" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={-18} className="absolute -left-4 bottom-[8%]">
              <StickerBolt className="h-20 w-17" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={14} className="absolute -right-6 bottom-3">
              <StickerHeadphones className="h-26 w-26" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>time well spent</Kicker>
        <SketchHeadphones className="h-9 w-9 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.1}>
        <Lede>you listened for</Lede>
      </Rise>
      <Rise active={active} delay={0.2} y={60}>
        <p className="display condensed my-[min(3cqw,1rem)] whitespace-nowrap text-[min(23cqw,13rem)]">
          <CountUp value={minutes} active={active} duration={2.2} delay={0.2} />
        </p>
      </Rise>
      <Rise active={active} delay={0.35}>
        <p className="display relative inline-block text-[min(12cqw,5rem)] -mt-[0.04em]">
          <span className="relative">minutes</span>
          <SketchUnderline className="mt-[0.04em] h-[0.15em] w-full text-[var(--pop)]" />
        </p>
      </Rise>
      <Rise active={active} delay={1.4} className="mt-[min(7cqw,2.5rem)] space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="meta rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-medium shadow-[2px_3px_0_var(--shadow)]">
            {Math.round(x.hours).toLocaleString()} hours
          </span>
          <span className="meta rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] px-3.5 py-1.5 text-xs font-medium shadow-[2px_3px_0_var(--shadow)]">
            {x.days >= 1 ? `${x.days.toFixed(1)} full days` : `${plural(d.total_plays, "play")}`}
          </span>
          <SketchArrow className="hidden h-8 w-12 text-[var(--pop)] sm:block" />
        </div>
        <Note>{minutesYardstick(d.total_minutes)}</Note>
      </Rise>
    </SlideFrame>
  );
}

const BUBBLES = [
  { x: 8, y: 6, s: 34, t: -4 },
  { x: 58, y: 0, s: 26, t: 5 },
  { x: 72, y: 34, s: 22, t: -6 },
  { x: 36, y: 30, s: 28, t: 3 },
  { x: 0, y: 46, s: 22, t: 6 },
  { x: 52, y: 62, s: 26, t: -3 },
  { x: 18, y: 72, s: 18, t: -7 },
  { x: 80, y: 70, s: 16, t: 7 },
];

function Discovery({ d, active, format }: SlideProps) {
  const artists = d.top_artists.slice(0, BUBBLES.length);
  const n = d.new_artists_count;
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="paper"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.4} tilt={-10} className="hidden lg:block absolute left-[48%] top-[8%]">
              <StickerRainbowCloud className="h-22 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.58} tilt={14} className="absolute right-[10%] top-[12%]">
              <StickerPlanet className="h-24 w-30 sm:h-30 sm:w-38" />
            </Sticker>
            <Sticker active={active} delay={0.72} tilt={-20} className="hidden lg:block absolute right-[4%] top-[24%]">
              <StickerStar className="h-10 w-10" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={-8} className="absolute left-[28%] top-[9%]">
              <StickerRainbowCloud className="h-16 w-22" />
            </Sticker>
            <Sticker active={active} delay={0.58} tilt={14} className="absolute -right-5 top-[10%]">
              <StickerPlanet className="h-22 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.72} tilt={-20} className="absolute right-4 top-[23%]">
              <StickerStar className="h-8 w-8" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>the lineup</Kicker>
        <SketchRainbow className="h-7 w-10 text-[var(--pop)]" />
      </div>
      <div className="relative mb-[min(4cqw,1.5rem)] aspect-[1/0.78] w-full max-w-[34rem]">
        {artists.map((a, i) => {
          const b = BUBBLES[i];
          return (
            <Pop
              key={a.name}
              active={active}
              delay={0.15 + i * 0.08}
              tilt={b.t}
              className="absolute"
              style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.s}%` }}
            >
              <TealLink href={tealArtistUrl(a.name)} className="block rounded-full border-2 border-[var(--ink)] bg-[var(--mat)] p-1 shadow-[3px_4px_0_var(--shadow)] transition-transform hover:scale-[1.04]">
                <ArtistPhoto name={a.name} src={artistImage(a)} className="aspect-square w-full rounded-full" />
              </TealLink>
            </Pop>
          );
        })}
      </div>
      <Rise active={active} delay={0.5}>
        <p className="display condensed text-[min(22cqw,10rem)] text-[var(--pop)]">
          <CountUp value={n} active={active} delay={0.5} />
        </p>
      </Rise>
      <Rise active={active} delay={0.6}>
        <Lede>different artists this year.</Lede>
      </Rise>
      <Rise active={active} delay={1.2} className="mt-3">
        <Note>
          {n > 500
            ? "you really got around."
            : n > 150
              ? "a little bit of everything."
              : "you know what you like."}
        </Note>
      </Rise>
    </SlideFrame>
  );
}

function TopArtist({ d, active, format }: SlideProps) {
  const a = d.top_artists[0];
  const revealed = useBeat(active, 1500);
  const share = d.total_plays > 0 ? Math.round((a.plays / d.total_plays) * 100) : 0;
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="coral"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={revealed} delay={0.35} tilt={-14} className="hidden lg:block absolute -left-4 -bottom-4">
              <StickerStar className="h-28 w-28" />
            </Sticker>
            <Sticker active={revealed} delay={0.48} tilt={16} className="hidden lg:block absolute left-[5%] bottom-[10%]">
              <StickerCrown className="h-18 w-24" />
            </Sticker>
            <Sticker active={revealed} delay={0.6} tilt={-8} className="absolute left-[10%] -bottom-3">
              <StickerHeartBadge className="h-16 w-17 sm:h-20 sm:w-22" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={revealed} delay={0.35} tilt={-14} className="absolute -left-4 -bottom-4">
              <StickerStar className="h-24 w-24" />
            </Sticker>
            <Sticker active={revealed} delay={0.48} tilt={18} className="absolute left-[10%] bottom-[8%]">
              <StickerCrown className="h-14 w-18" />
            </Sticker>
            <Sticker active={revealed} delay={0.6} tilt={-8} className="absolute left-[22%] -bottom-2">
              <StickerHeartBadge className="h-13 w-14" />
            </Sticker>
          </>
        )
      }
    >
      <motion.div
        className="absolute inset-x-[max(1.25rem,6cqw)] top-1/2 -translate-y-1/2"
        animate={{ opacity: revealed ? 0 : active ? 1 : 0, scale: revealed ? 0.94 : 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden={revealed}
      >
        <p className="display text-[min(12cqw,5.5rem)] text-balance">
          and the artist you couldn't stop playing…
        </p>
      </motion.div>

      <div className={revealed ? "" : "pointer-events-none"} aria-hidden={!revealed}>
        <div className="flex items-start justify-between">
          <Kicker active={revealed}>your #1 artist</Kicker>
          <SketchCrown className="h-7 w-9 text-[var(--pop)]" />
        </div>
        <div className="relative @2xl:flex @2xl:items-end @2xl:gap-10">
          <Pop active={revealed} tilt={-2} className="relative mt-4 w-[58cqw] max-w-[19rem] shrink-0">
            <SketchRays className="mx-auto mb-1 h-7 w-28 text-[var(--pop)]" />
            <div className="relative">
              <TapeStrip variant="dotted" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rotate-2" />
              <TealLink href={tealArtistUrl(a.name)} className="taped block">
                <ArtistPhoto name={a.name} src={artistImage(a)} className="aspect-square w-full rounded-md" />
              </TealLink>
              <Pop
                active={revealed}
                delay={0.4}
                tilt={6}
                className="absolute -right-5 -top-4 z-20 flex h-[22cqw] max-h-24 w-[22cqw] max-w-24 flex-col items-center justify-center rounded-full bg-[var(--card)] text-center text-[var(--ink)] shadow-[3px_4px_0_var(--shadow)] @2xl:-right-7 @2xl:-top-6"
              >
                <SketchCircle className="absolute inset-0 h-full w-full text-[var(--pop)]" />
                <span className="display relative text-[min(6cqw,1.65rem)] leading-none tnum">{share}%</span>
                <span className="meta relative mt-0.5 text-[min(2.5cqw,0.62rem)] uppercase tracking-[0.08em] opacity-80">of plays</span>
              </Pop>
            </div>
          </Pop>
          <div className="min-w-0 flex-1">
            <Rise active={revealed} delay={0.2} y={40}>
              <h2 className="display mt-[min(6cqw,2rem)] break-words" style={{ fontSize: fit(a.name, 17, 8.5) }}>
                <TealLink href={tealArtistUrl(a.name)}>{a.name}</TealLink>
              </h2>
            </Rise>
            <Rise active={revealed} delay={0.45} className="mt-4 flex gap-6 tnum">
              <div>
                <p className="display text-[min(10cqw,3.75rem)]">
                  <CountUp value={Math.round(a.minutes / 60)} active={revealed} delay={0.4} />
                </p>
                <p className="meta text-xs uppercase tracking-[0.14em] opacity-80">hours</p>
              </div>
              <div>
                <p className="display text-[min(10cqw,3.75rem)]">
                  <CountUp value={a.plays} active={revealed} delay={0.5} />
                </p>
                <p className="meta text-xs uppercase tracking-[0.14em] opacity-80">plays</p>
              </div>
            </Rise>
            {a.top_track && (
              <Rise active={revealed} delay={0.8} className="mt-5">
                <Note>
                  <span className="mr-1.5 inline-flex items-baseline gap-1 text-[1.45em] leading-none text-[var(--pop)]">
                    <span className="font-hand">→</span>
                    <Handwritten active={revealed} delay={0.7}>
                      on repeat:
                    </Handwritten>
                  </span>
                  <span className="font-semibold opacity-100">{a.top_track}</span>
                  {a.top_track_plays ? <span className="meta text-[0.85em]"> ({plural(a.top_track_plays, "time")})</span> : null}.
                </Note>
              </Rise>
            )}
          </div>
        </div>
      </div>
    </SlideFrame>
  );
}

function RowNum({ n }: { n: number }) {
  return (
    <span className="meta w-[2.5ch] shrink-0 text-right text-[min(4.8cqw,1.2rem)] font-bold text-[var(--pop)]">
      {String(n).padStart(2, "0")}
    </span>
  );
}

function Rotation({ d, active, format }: SlideProps) {
  const rows = d.top_artists.slice(1, 5);
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="paper"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.35} tilt={-24} className="absolute -right-16 top-[38%]">
              <StickerVinyl className="h-40 w-40 sm:h-52 sm:w-52" />
            </Sticker>
            <Sticker active={active} delay={0.52} tilt={14} className="hidden lg:block absolute right-[10%] top-[32%]">
              <StickerNotes className="h-13 w-13" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={-24} className="absolute -right-12 -bottom-8">
              <StickerVinyl className="h-36 w-36" />
            </Sticker>
            <Sticker active={active} delay={0.52} tilt={14} className="absolute right-[24%] bottom-4">
              <StickerNotes className="h-11 w-11" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>heavy rotation</Kicker>
        <SketchNote className="h-7 w-7 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.05}>
        <h2 className="display mb-[min(6cqw,2rem)] text-[min(12cqw,4.75rem)]">the rest of your top five</h2>
      </Rise>
      <ol className="space-y-[min(3cqw,0.9rem)]">
        {rows.map((a, i) => (
          <Rise as="li" key={a.name} active={active} delay={0.2 + i * 0.12} y={20} className="flex min-w-0 items-center gap-[min(4cqw,1.25rem)] border-b border-dashed border-[var(--rule)] pb-[min(3cqw,0.9rem)]">
            <RowNum n={i + 2} />
            <TealLink href={tealArtistUrl(a.name)} className="flex min-w-0 flex-1 items-center gap-[min(4cqw,1.25rem)]">
              <ArtistPhoto name={a.name} src={artistImage(a)} className="aspect-square w-[14cqw] max-w-16 shrink-0 rounded-xl border-2 border-[var(--ink)] shadow-[2px_3px_0_var(--shadow)]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[min(5.6cqw,1.55rem)] font-semibold leading-tight tracking-[-0.015em]">{a.name}</p>
                <p className="meta text-[min(3.4cqw,0.85rem)] opacity-75">
                  {plural(a.plays, "play")} · {Math.round(a.minutes / 60).toLocaleString()} hrs
                </p>
              </div>
            </TealLink>
          </Rise>
        ))}
      </ol>
    </SlideFrame>
  );
}

function TopTrack({ d, active, format }: SlideProps) {
  const t = d.top_tracks[0];
  const reduce = useReducedMotion();
  const every = t.plays > 0 ? 365 / t.plays : 0;
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="ink"
      format={format}
      stickers={
        wide ? (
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
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={-14} className="absolute -left-5 -bottom-6">
              <StickerCD className="h-20 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.52} tilt={8} className="absolute left-[38%] -bottom-3">
              <StickerMixtape className="h-13 w-18" />
            </Sticker>
            <Sticker active={active} delay={0.65} tilt={-10} className="absolute -right-5 -bottom-4">
              <StickerBoombox className="h-18 w-26" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>song of the year</Kicker>
        <SketchNote className="h-7 w-7 text-[var(--pop)]" />
      </div>
      <div className="@2xl:flex @2xl:items-center @2xl:gap-12">
        <div className="relative mb-[min(8cqw,2.5rem)] w-[56cqw] max-w-[19rem] shrink-0 @2xl:mb-0 @2xl:mr-[calc(min(56cqw,19rem)*0.36)]">
          <motion.div
            className="absolute inset-0"
            initial={{ x: 0 }}
            animate={{ x: active ? "34%" : 0 }}
            transition={{ duration: 0.9, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.div
              className="h-full w-full"
              animate={reduce || !active ? undefined : { rotate: 360 }}
              transition={{ duration: 3.2, repeat: Infinity, ease: "linear" }}
            >
              <Disc className="h-full w-full text-[var(--pop)]" />
            </motion.div>
          </motion.div>
          <Pop active={active} tilt={-2} className="relative">
            <TapeStrip variant="teal" className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 -rotate-2" />
            <TealLink href={tealTrackUrl(t.artist, t.title)} className="taped block">
              <Cover title={t.title} artist={t.artist} releaseMbId={t.release_mb_id} releaseName={t.release_name} className="aspect-square w-full rounded-sm" />
            </TealLink>
          </Pop>
        </div>
        <div className="min-w-0 flex-1">
          <Rise active={active} delay={0.3} y={40}>
            <h2 className="display break-words" style={{ fontSize: fit(t.title, 16, 8) }}>
              <TealLink href={tealTrackUrl(t.artist, t.title)}>{t.title}</TealLink>
            </h2>
          </Rise>
          <Rise active={active} delay={0.45} className="mt-3">
            <Lede>
              <TealLink href={tealArtistUrl(t.artist)}>{t.artist}</TealLink>
              {t.release_name && t.release_name !== t.title && (
                <span className="opacity-70">
                  {" · "}
                  <TealLink href={tealAlbumUrl(t.artist, t.release_name)}>{t.release_name}</TealLink>
                </span>
              )}
            </Lede>
          </Rise>
          <Rise active={active} delay={0.9} className="mt-[min(6cqw,2rem)] flex items-baseline gap-3">
            <span className="display condensed text-[min(18cqw,6.5rem)] text-[var(--pop)]">
              <CountUp value={t.plays} active={active} delay={0.9} />
            </span>
            <span className="meta text-sm uppercase tracking-[0.12em]">plays</span>
          </Rise>
          <Rise active={active} delay={1.3}>
            <Note>
              {every >= 1
                ? `about once every ${Math.round(every)} day${Math.round(every) === 1 ? "" : "s"}.`
                : `about ${(t.plays / 365).toFixed(1)} times a day. genuinely impressive.`}
            </Note>
          </Rise>
        </div>
      </div>
    </SlideFrame>
  );
}

function OnRepeat({ d, active, format }: SlideProps) {
  const rows = d.top_tracks.slice(1, 10);
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="paper"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.35} tilt={-18} className="hidden lg:block absolute -left-6 top-[12%]">
              <StickerHeartBadge className="h-26 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.5} tilt={14} className="hidden lg:block absolute left-[10%] top-[16%]">
              <StickerNotes className="h-11 w-11" />
            </Sticker>
            <Sticker active={active} delay={0.62} tilt={-10} className="absolute -right-6 -bottom-6">
              <StickerCD className="h-26 w-26 sm:h-32 sm:w-32" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={-18} className="absolute -left-4 -bottom-4">
              <StickerHeartBadge className="h-18 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.5} tilt={14} className="absolute left-12 bottom-3">
              <StickerNotes className="h-9 w-9" />
            </Sticker>
            <Sticker active={active} delay={0.62} tilt={-10} className="absolute -right-6 -bottom-6">
              <StickerCD className="h-24 w-24" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>on repeat</Kicker>
        <SketchCassette className="h-7 w-10 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.05}>
        <h2 className="display mb-[min(3.5cqw,1.5rem)] text-[min(9.5cqw,4.25rem)]">your top ten, continued</h2>
      </Rise>
      <ol className="grid grid-cols-1 gap-[min(2cqw,0.6rem)] @3xl:grid-flow-col @3xl:grid-cols-2 @3xl:grid-rows-5 @3xl:gap-x-10">
        {rows.map((t, i) => (
          <Rise as="li" key={`${t.title}-${t.artist}`} active={active} delay={0.12 + i * 0.07} y={16} className="flex min-w-0 items-center gap-[min(3.2cqw,0.9rem)] border-b border-dashed border-[var(--rule)] pb-[min(1.8cqw,0.5rem)]">
            <span className="meta w-[2.5ch] shrink-0 text-right text-[min(4.2cqw,1rem)] font-bold text-[var(--pop)]">{String(i + 2).padStart(2, "0")}</span>
            <TealLink href={tealTrackUrl(t.artist, t.title)} className="flex min-w-0 flex-1 items-center gap-[min(3.2cqw,0.9rem)]">
              <Cover title={t.title} artist={t.artist} releaseMbId={t.release_mb_id} releaseName={t.release_name} className="aspect-square w-[10cqw] max-w-12 shrink-0 rounded-md border-2 border-[var(--ink)]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[min(4.4cqw,1.15rem)] font-semibold leading-tight">{t.title}</p>
                <p className="truncate text-[min(3.4cqw,0.85rem)] opacity-70">{t.artist}</p>
              </div>
            </TealLink>
            <span className="meta shrink-0 text-[min(3.5cqw,0.85rem)] opacity-80">{t.plays}×</span>
          </Rise>
        ))}
      </ol>
    </SlideFrame>
  );
}

function BigThree({ d, x, active, format }: SlideProps) {
  const top = d.top_artists.slice(0, 3);
  const segs = top.map((a) => (d.total_minutes > 0 ? (a.minutes / d.total_minutes) * 100 : 0));
  const colors = ["var(--ink)", "var(--pop)", "var(--accent)"];
  const names =
    top.length === 3
      ? `${top[0].name}, ${top[1].name} and ${top[2].name}`
      : top.map((a) => a.name).join(" and ");
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="paper"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.4} tilt={-14} className="absolute -right-7 top-[11%]">
              <StickerStar className="h-30 w-30 sm:h-40 sm:w-40" />
            </Sticker>
            <Sticker active={active} delay={0.54} tilt={22} className="hidden lg:block absolute right-[10%] top-[13%]">
              <StickerCrown className="h-18 w-24" />
            </Sticker>
            <Sticker active={active} delay={0.68} tilt={-18} className="hidden lg:block absolute right-[14%] top-[28%]">
              <StickerBolt className="h-12 w-10" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={-14} className="absolute -right-7 top-[10%]">
              <StickerStar className="h-28 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.54} tilt={22} className="absolute right-12 top-[11%]">
              <StickerCrown className="h-15 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.68} tilt={-18} className="absolute right-20 top-[24%]">
              <StickerBolt className="h-10 w-8" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>the big {top.length === 3 ? "three" : top.length === 2 ? "two" : "one"}</Kicker>
        <SketchCrown className="h-7 w-9 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.1} y={60}>
        <p className="display condensed text-[min(38cqw,16rem)] tnum">
          <CountUp value={x.top3Share} active={active} />
          <span className="text-[0.5em] text-[var(--pop)]">%</span>
        </p>
      </Rise>
      <Rise active={active} delay={0.3}>
        <Lede>of everything you played went to {names}.</Lede>
      </Rise>
      <SketchMeter
        active={active}
        ariaLabel={`top artists share: ${x.top3Share}%`}
        className="mt-[min(7cqw,2.5rem)] h-8 w-full"
        segments={segs.map((pct, i) => ({ pct, color: colors[i], label: `${top[i].name} · ${Math.round(pct)}%` }))}
      />
      <Rise active={active} delay={1.5} className="mt-4">
        <Note>
          {x.top3Share >= 40
            ? "your top three really ran the show."
            : x.top3Share >= 20
              ? "a steady core rotation."
              : "you kept things pretty spread out."}
        </Note>
      </Rise>
    </SlideFrame>
  );
}

function Clock({ x, active, format }: SlideProps) {
  const max = Math.max(1, ...x.localHours);
  const R0 = 26;
  const R1 = 48;
  const mood: Mood = x.persona.night ? "ink" : "paper";
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood={mood}
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.4} tilt={-15} className="hidden lg:block absolute -left-8 -bottom-6">
              {x.persona.night ? <StickerMoonStars className="h-30 w-30" /> : <StickerRainbowCloud className="h-28 w-36" />}
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={16} className="absolute left-[14%] bottom-4">
              <StickerSmiley className="h-18 w-18 sm:h-22 sm:w-22" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-20} className="hidden lg:block absolute right-[24%] top-[10%]">
              <StickerStar className="h-11 w-11" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={-15} className="absolute -left-6 -bottom-5">
              {x.persona.night ? <StickerMoonStars className="h-22 w-22" /> : <StickerRainbowCloud className="h-20 w-26" />}
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={16} className="absolute left-[24%] bottom-3">
              <StickerSmiley className="h-15 w-15" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-20} className="absolute right-[24%] top-[10%]">
              <StickerStar className="h-9 w-9" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>your listening clock</Kicker>
        {x.persona.night ? <SketchMoon className="h-8 w-8 text-[var(--pop)]" /> : <SketchSun className="h-8 w-8 text-[var(--pop)]" />}
      </div>
      <div className="@2xl:flex @2xl:items-center @2xl:gap-10">
        <Rise active={active} delay={0.1} className="mx-auto mb-[min(6cqw,2rem)] w-[70cqw] max-w-[20rem] shrink-0 @2xl:mx-0">
          <svg viewBox="0 0 100 100" className="w-full overflow-visible" role="img" aria-label={`plays by hour, peaking at ${hourLabel(x.peakHour, true)}`}>
            <g filter="url(#sketch-subtle)">
              <circle cx="50" cy="50" r={R0 - 3} fill="var(--soft)" stroke="var(--ink)" strokeWidth="1.4" />
              {x.localHours.map((v, h) => {
                const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
                const len = R0 + (v / max) * (R1 - R0);
                const peak = h === x.peakHour;
                return (
                  <motion.line
                    key={h}
                    x1={50 + R0 * Math.cos(a)}
                    y1={50 + R0 * Math.sin(a)}
                    stroke={peak ? "var(--pop)" : "currentColor"}
                    strokeWidth={peak ? 4.2 : 3}
                    strokeLinecap="round"
                    initial={{ x2: 50 + R0 * Math.cos(a), y2: 50 + R0 * Math.sin(a) }}
                    animate={
                      active
                        ? { x2: 50 + len * Math.cos(a), y2: 50 + len * Math.sin(a) }
                        : { x2: 50 + R0 * Math.cos(a), y2: 50 + R0 * Math.sin(a) }
                    }
                    transition={{ duration: 0.8, delay: 0.2 + h * 0.03, ease: [0.22, 1, 0.36, 1] }}
                  />
                );
              })}
              {[0, 6, 12, 18].map((h) => {
                const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
                return (
                  <text key={h} x={50 + 15 * Math.cos(a)} y={50 + 15 * Math.sin(a)} textAnchor="middle" dominantBaseline="central" fontSize="5" fontWeight="600" fontFamily="var(--font-mono)" fill="currentColor" opacity=".75">
                    {hourLabel(h)}
                  </text>
                );
              })}
            </g>
          </svg>
        </Rise>
        <div className="min-w-0 flex-1">
          <Rise active={active} delay={0.6}>
            <p className="meta text-xs uppercase tracking-[0.14em] opacity-75">you're a</p>
            <h2 className="display mt-1 break-words text-[min(14cqw,5.5rem)]">{x.persona.name}</h2>
          </Rise>
          <Rise active={active} delay={0.9} className="mt-3">
            <Lede>
              {x.persona.blurb} peak hour: <span className="meta text-[0.9em] text-[var(--pop)]">{hourLabel(x.peakHour, true)}</span>.
            </Lede>
          </Rise>
        </div>
      </div>
    </SlideFrame>
  );
}

function Months({ x, active, format }: SlideProps) {
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="teal"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.4} tilt={16} className="hidden lg:block absolute -left-6 top-[22%]">
              <StickerFlame className="h-34 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-20} className="absolute left-[46%] -bottom-5">
              <StickerBolt className="h-20 w-17 sm:h-24 sm:w-20" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={16} className="absolute -left-4 bottom-6">
              <StickerFlame className="h-24 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-20} className="absolute left-[46%] -bottom-5">
              <StickerBolt className="h-20 w-17" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>month by month</Kicker>
        <SketchFire className="h-8 w-7 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.05}>
        <h2 className="display text-[min(13cqw,5.75rem)]">
          <span className="relative inline-block text-[var(--pop)]">
            <SketchHighlight className="text-[var(--accent)]" />
            <span className="relative">{MONTHS[x.peakMonth]}</span>
          </span>
          <br />
          went the hardest.
        </h2>
      </Rise>
      <div className="mt-[min(8cqw,3rem)]">
        <SketchBarChart
          values={x.months}
          labels={x.months.map((v, m) => `${MONTHS[m]} · ${plural(v, "play")}`)}
          highlightIndex={x.peakMonth}
          active={active}
          ariaLabel={`plays by month, peaking in ${MONTHS[x.peakMonth]}`}
          className="h-[min(42cqw,14rem)] w-full"
          delay={0.25}
        />
        <div className="meta mt-2 flex justify-between text-[min(3.2cqw,0.8rem)] uppercase">
          {MONTHS.map((mo) => (
            <span key={mo} className="flex-1 text-center">
              {mo[0]}
            </span>
          ))}
        </div>
      </div>
      <Rise active={active} delay={1} className="mt-5">
        <Note>
          <span className="meta font-medium">{plural(x.months[x.peakMonth], "play")}</span> in {MONTHS[x.peakMonth]} alone.
        </Note>
      </Rise>
    </SlideFrame>
  );
}

function Week({ d, active, format }: SlideProps) {
  const wd = d.weekday_avg_minutes / 60;
  const we = d.weekend_avg_minutes / 60;
  const total = wd + we || 1;
  const diff = wd > 0 ? Math.round(((we - wd) / wd) * 100) : 0;
  let line: string;
  if (Math.abs(diff) < 10) line = "monday or saturday, pretty much the same pace.";
  else if (diff > 0) line = `weekends get ${diff}% more playtime.`;
  else line = `weekdays get ${Math.round(((wd - we) / Math.max(we, 0.01)) * 100) > 999 ? "way" : `${Math.round(((wd - we) / Math.max(we, 0.01)) * 100)}%`} more playtime than weekends.`;
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="paper"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.4} tilt={-22} className="absolute right-[8%] top-[12%]">
              <StickerMixtape className="h-18 w-26 sm:h-20 sm:w-28" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={18} className="hidden lg:block absolute -left-8 -bottom-8">
              <StickerFlower className="h-36 w-36" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-10} className="hidden lg:block absolute left-[12%] bottom-4">
              <StickerSmiley className="h-16 w-16" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={-22} className="absolute right-4 top-[11%]">
              <StickerMixtape className="h-14 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={18} className="absolute -left-6 -bottom-6">
              <StickerFlower className="h-26 w-26" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-10} className="absolute left-[22%] bottom-3">
              <StickerSmiley className="h-14 w-14" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>weekday vs weekend</Kicker>
        <SketchSun className="h-7 w-7 text-[var(--pop)]" />
      </div>
      <SketchDivider className="mb-5 text-[var(--rule)]" />
      <div className="grid grid-cols-2 gap-[min(6cqw,2rem)]">
        {[
          { label: "weekdays", v: wd },
          { label: "weekends", v: we },
        ].map((s, i) => (
          <Rise key={s.label} active={active} delay={0.1 + i * 0.15} y={50}>
            <p className="display condensed text-[min(26cqw,10rem)] tnum">
              <CountUp value={s.v} decimals={1} active={active} delay={0.15 + i * 0.15} />
            </p>
            <p className="meta text-[min(3.8cqw,0.95rem)] opacity-80">hrs / day on {s.label}</p>
          </Rise>
        ))}
      </div>
      <SketchMeter
        active={active}
        className="mt-[min(8cqw,3rem)] h-7 w-full"
        segments={[
          { pct: (wd / total) * 100, color: "var(--ink)", label: `weekdays · ${wd.toFixed(1)} hrs/day` },
          { pct: (we / total) * 100, color: "var(--pop)", label: `weekends · ${we.toFixed(1)} hrs/day` },
        ]}
      />
      <Rise active={active} delay={1.1} className="mt-6">
        <Lede>{line}</Lede>
      </Rise>
    </SlideFrame>
  );
}

function Streak({ d, x, active, format }: SlideProps) {
  const start = new Date(Date.UTC(d.year, 0, 1));
  const days = Array.from({ length: 371 }, (_, i) => new Date(start.getTime() + i * 864e5)).filter((dt) => dt.getUTCFullYear() === d.year);
  const offset = (start.getUTCDay() + 6) % 7; // monday-first
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="yellow"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="absolute -right-5 top-[16%]">
              <StickerFlame className="h-24 w-20 sm:h-30 sm:w-26" />
            </Sticker>
            <Sticker active={active} delay={0.54} tilt={24} className="hidden lg:block absolute right-[5%] top-[44%]">
              <StickerBolt className="h-22 w-18" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-18} className="absolute -right-4 bottom-[10%]">
              <StickerStar className="h-16 w-16 sm:h-20 sm:w-20" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="absolute -right-4 top-[11%]">
              <StickerFlame className="h-22 w-18" />
            </Sticker>
            <Sticker active={active} delay={0.54} tilt={24} className="absolute right-4 top-[42%]">
              <StickerBolt className="h-15 w-13" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-18} className="absolute -right-3 bottom-4">
              <StickerStar className="h-15 w-15" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>consistency</Kicker>
        <SketchFire className="h-8 w-7 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.1} y={60} className="flex items-end gap-3">
        <span className="display condensed text-[min(34cqw,15rem)] tnum">
          <CountUp value={d.longest_streak} active={active} />
        </span>
        <span className="display mb-[0.55em] text-[min(9cqw,3.5rem)]">
          day
          <br />
          streak
        </span>
      </Rise>
      <Rise active={active} delay={0.3}>
        <Lede>
          {d.longest_streak >= 60
            ? "barely took the headphones off for two months straight."
            : d.longest_streak >= 30
              ? "a full month without missing a single day."
              : d.longest_streak >= 7
                ? "over a week straight without skipping a day."
                : "a few good runs in there."}
        </Lede>
      </Rise>
      <Rise active={active} delay={0.6} className="cutout mt-[min(6cqw,2rem)] p-3 sm:p-4">
        <svg viewBox={`0 0 ${53 * 6} ${7 * 6}`} className="w-full" role="img" aria-label={`${d.days_active} days with music in ${d.year}`}>
          <g filter="url(#sketch-subtle)">
            {days.map((dt, i) => {
              const idx = i + offset;
              const col = Math.floor(idx / 7);
              const row = idx % 7;
              const plays = x.byDate.get(dt.toISOString().slice(0, 10)) ?? 0;
              const t = plays / x.maxDay;
              return (
                <rect
                  key={i}
                  x={col * 6}
                  y={row * 6}
                  width="5"
                  height="5"
                  rx="1.2"
                  fill={plays ? "var(--pop)" : "var(--soft)"}
                  opacity={plays ? 0.4 + 0.6 * Math.min(1, t * 1.6) : 1}
                />
              );
            })}
          </g>
        </svg>
        <p className="meta mt-2.5 text-[min(3.5cqw,0.9rem)]">
          music on {d.days_active.toLocaleString()} days of {d.year}
        </p>
      </Rise>
    </SlideFrame>
  );
}

function Marathon({ d, active, format }: SlideProps) {
  const h = Math.floor(d.longest_session_minutes / 60);
  const m = Math.round(d.longest_session_minutes % 60);
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="ink"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.35} tilt={12} className="hidden lg:block absolute left-[6%] top-[12%]">
              <StickerNotes className="h-14 w-14" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-12} className="absolute right-[20%] -bottom-14">
              <StickerVinyl className="h-36 w-36 sm:h-46 sm:w-46" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-20} className="hidden lg:block absolute right-[32%] bottom-2">
              <StickerHeadphones className="h-22 w-22" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={12} className="absolute right-5 top-[11%]">
              <StickerNotes className="h-11 w-11" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-12} className="absolute right-[14%] -bottom-12">
              <StickerVinyl className="h-34 w-34" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={-20} className="absolute right-[40%] bottom-2">
              <StickerHeadphones className="h-16 w-16" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>marathon session</Kicker>
        <SketchClock className="h-8 w-8 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.1}>
        <Lede>your longest listening session ran</Lede>
      </Rise>
      <Rise active={active} delay={0.25} y={60}>
        <p className="display condensed my-2 text-[min(28cqw,13rem)] tnum">
          {h > 0 && (
            <>
              <CountUp value={h} active={active} delay={0.3} />
              <span className="text-[0.45em] text-[var(--pop)]">h </span>
            </>
          )}
          <CountUp value={m} active={active} delay={0.4} />
          <span className="text-[0.45em] text-[var(--pop)]">m</span>
        </p>
      </Rise>
      <SketchWave className="my-3 h-5 w-40 text-[var(--pop)]" />
      <Rise active={active} delay={0.9}>
        <Lede>
          {d.longest_session_minutes >= 300
            ? "five-plus hours straight without stopping."
            : d.longest_session_minutes >= 120
              ? "settled in for a couple hours and let it play."
              : d.longest_session_minutes >= 60
                ? "about an album's worth in one sitting."
                : "short and sweet."}
        </Lede>
      </Rise>
    </SlideFrame>
  );
}

function DeepCuts({ d, active, format }: SlideProps) {
  const div = Math.round(d.listening_diversity * 100);
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="paper"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.35} tilt={14} className="hidden lg:block absolute -left-8 top-[11%]">
              <StickerPlanet className="h-28 w-36" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-16} className="absolute -right-5 -bottom-5">
              <StickerCD className="h-24 w-24 sm:h-30 sm:w-30" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={12} className="hidden lg:block absolute right-[10%] bottom-[8%]">
              <StickerFlower className="h-16 w-16" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={14} className="absolute -left-6 bottom-4">
              <StickerPlanet className="h-20 w-26" />
            </Sticker>
            <Sticker active={active} delay={0.55} tilt={-16} className="absolute -right-5 -bottom-5">
              <StickerCD className="h-24 w-24" />
            </Sticker>
            <Sticker active={active} delay={0.7} tilt={12} className="absolute right-14 bottom-4">
              <StickerFlower className="h-14 w-14" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>listening habits</Kicker>
        <SketchFlower className="h-7 w-7 text-[var(--pop)]" />
      </div>
      <SketchDivider className="mb-6 text-[var(--rule)]" />
      <div className="grid gap-[min(9cqw,3rem)] @3xl:grid-cols-2">
        <Rise active={active} delay={0.1}>
          <p className="meta text-xs uppercase tracking-[0.14em] opacity-75">average song length</p>
          <p className="display condensed mt-1 text-[min(26cqw,8.5rem)] tnum">{fmtDuration(d.avg_track_length_ms)}</p>
          <Note className="mt-2">
            {d.avg_track_length_ms > 300000
              ? "you like songs that take their time."
              : d.avg_track_length_ms > 210000
                ? "right around standard album-track length."
                : "short tracks, quick hooks."}
          </Note>
        </Rise>
        <Rise active={active} delay={0.45}>
          <p className="meta text-xs uppercase tracking-[0.14em] opacity-75">unique songs</p>
          <p className="display condensed mt-1 text-[min(26cqw,8.5rem)] text-[var(--pop)] tnum">
            <CountUp value={div} active={active} delay={0.5} />%
          </p>
          <Note className="mt-2">
            {d.listening_diversity > 0.7
              ? "always looking for something new."
              : d.listening_diversity > 0.4
                ? "good mix of old favorites and new stuff."
                : "when a track hits, it stays on loop."}
          </Note>
        </Rise>
      </div>
    </SlideFrame>
  );
}

function Buddies({ d, active, format }: SlideProps) {
  const buddies = (d.similar_users ?? []).slice(0, 3);
  const tags = ["music twin", "taste buddy", "close match"];
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="paper"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="hidden lg:block absolute left-[14%] -bottom-5">
              <StickerSmiley className="h-24 w-24" />
            </Sticker>
            <Sticker active={active} delay={0.5} tilt={18} className="hidden lg:block absolute left-[32%] bottom-2">
              <StickerHeartBadge className="h-16 w-17" />
            </Sticker>
            <Sticker active={active} delay={0.65} tilt={-20} className="absolute right-[16%] -bottom-4">
              <StickerStar className="h-20 w-20 sm:h-24 sm:w-24" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={-14} className="absolute left-5 -bottom-4">
              <StickerSmiley className="h-20 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.5} tilt={18} className="absolute left-[38%] bottom-2">
              <StickerHeartBadge className="h-14 w-15" />
            </Sticker>
            <Sticker active={active} delay={0.65} tilt={-20} className="absolute -right-4 -bottom-4">
              <StickerStar className="h-20 w-20" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>music buddies</Kicker>
        <SketchHeart className="h-7 w-7 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.05}>
        <h2 className="display mb-[min(6cqw,2rem)] text-[min(12cqw,5rem)]">you're not listening alone.</h2>
      </Rise>
      <ul className="grid grid-cols-1 gap-[min(3.5cqw,1rem)] @3xl:grid-cols-3">
        {buddies.map((b, i) => (
          <Rise as="li" key={b.did} active={active} delay={0.25 + i * 0.15} y={24} className="cutout min-w-0 p-[min(4cqw,1.25rem)]">
            <a href={buddyUrl(b)} target="_blank" rel="noopener noreferrer" className="pointer-events-auto flex min-w-0 items-center gap-3 hover:opacity-80" data-interactive>
              {b.profile_picture ? (
                <img src={b.profile_picture} alt="" className="aspect-square w-12 shrink-0 rounded-full border-2 border-[var(--ink)] object-cover" />
              ) : (
                <span className="meta grid aspect-square w-12 shrink-0 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--soft)] text-sm font-bold">{String(i + 1).padStart(2, "0")}</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[min(4.4cqw,1.1rem)] font-semibold">{buddyName(b)}</span>
                <span className="font-hand block text-[1.15rem] leading-none text-[var(--pop)]">{tags[i]}</span>
              </span>
            </a>
            {b.shared_artists.length > 0 && (
              <p className="mt-3 text-[min(3.6cqw,0.9rem)] leading-snug opacity-85">
                you both love {b.shared_artists.slice(0, 3).join(", ")}
                {b.shared_artist_count > 3 ? ` + ${b.shared_artist_count - 3} more` : ""}.
              </p>
            )}
          </Rise>
        ))}
      </ul>
    </SlideFrame>
  );
}

export function ShareRow({ actions, compact = false }: { actions: SlideActions; compact?: boolean }) {
  const items: Array<[ShareKind, string]> = [
    ["summary", "top fives"],
    ["artist", "top artist"],
    ["song", "top song"],
    ["stats", "my stats"],
  ];
  return (
    <div className={`flex flex-wrap ${compact ? "gap-1.5" : "gap-2"}`}>
      {items.map(([k, label]) => (
        <Btn key={k} variant="ghost" onClick={() => actions.share(k)} disabled={actions.busy !== null}>
          {actions.busy === k ? "saving…" : `↓ ${label}`}
        </Btn>
      ))}
    </div>
  );
}

export { bskyIntent };

function Summary({ d, x, handle, active, format, actions }: SlideProps) {
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="ink"
      format={format}
      align="start"
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.4} tilt={20} className="hidden lg:block absolute -left-8 top-[44%]">
              <StickerMixtape className="h-20 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.6} tilt={-25} className="hidden lg:block absolute -right-6 top-[10%]">
              <StickerStar className="h-26 w-26" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.4} tilt={20} className="absolute -left-6 bottom-[18%]">
              <StickerMixtape className="h-14 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.6} tilt={-25} className="absolute -right-5 top-[10%]">
              <StickerStar className="h-20 w-20" />
            </Sticker>
          </>
        )
      }
    >
      <Rise active={active} className="flex items-center gap-3">
        {d.profile_picture && <img src={d.profile_picture} alt="" className="aspect-square w-10 rounded-full border-2 border-[var(--pop)] object-cover" />}
        <p className="meta min-w-0 truncate text-[min(4cqw,1rem)]">@{handle}</p>
      </Rise>
      <Rise active={active} delay={0.05}>
        <h2 className="display mt-[min(4cqw,1.25rem)] text-[min(12.5cqw,5.5rem)] text-balance">
          your <span className="text-[var(--pop)]">{d.year}</span>, wrapped up
        </h2>
      </Rise>
      <div className="mt-[min(5cqw,1.75rem)] grid grid-cols-2 gap-x-[min(5cqw,2rem)] gap-y-4">
        {[
          { title: "top artists", rows: d.top_artists.slice(0, 5).map((a) => ({ label: a.name, href: tealArtistUrl(a.name) })) },
          { title: "top songs", rows: d.top_tracks.slice(0, 5).map((t) => ({ label: t.title, href: tealTrackUrl(t.artist, t.title) })) },
        ].map((col, ci) => (
          <Rise key={col.title} active={active} delay={0.15 + ci * 0.1} className="min-w-0">
            <p className="font-hand mb-2 text-[1.4rem] leading-none text-[var(--pop)]">{col.title}</p>
            <ol className="space-y-1">
              {col.rows.map((r, i) => (
                <li key={r.href} className="flex items-baseline gap-2 text-[min(4.2cqw,1.1rem)] font-medium leading-tight">
                  <span className="meta w-[1.4ch] shrink-0 text-xs opacity-60">{i + 1}</span>
                  <TealLink href={r.href} className="min-w-0 truncate">{r.label}</TealLink>
                </li>
              ))}
            </ol>
          </Rise>
        ))}
      </div>
      <Rise active={active} delay={0.35} className="mt-[min(5cqw,1.75rem)] grid grid-cols-3 gap-3 border-t border-dashed border-[var(--rule)] pt-4">
        {[
          { k: "minutes", v: Math.round(d.total_minutes).toLocaleString(), word: false },
          { k: "day streak", v: d.longest_streak.toLocaleString(), word: false },
          { k: "listener", v: x.persona.name, word: true },
        ].map((s) => (
          <div key={s.k} className="min-w-0">
            <p className={`display leading-none tnum break-words ${s.word ? "text-[min(5cqw,1.75rem)] leading-[0.95]" : "text-[min(6.8cqw,2.3rem)]"}`}>{s.v}</p>
            <p className="meta mt-1 text-[11px] uppercase tracking-[0.12em] opacity-70">{s.k}</p>
          </div>
        ))}
      </Rise>
      <Rise active={active} delay={0.5} className="mt-auto pt-6">
        <p className="meta mb-2 text-xs uppercase tracking-[0.14em] opacity-70">customize & save a card</p>
        <ShareRow actions={actions} />
      </Rise>
    </SlideFrame>
  );
}

function Outro({ handle, active, format, actions }: SlideProps) {
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="coral"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.35} tilt={-18} className="hidden lg:block absolute left-[8%] top-[11%]">
              <StickerFlower className="h-20 w-20" />
            </Sticker>
            <Sticker active={active} delay={0.48} tilt={22} className="absolute right-[10%] top-[13%]">
              <StickerHeartBadge className="h-18 w-20 sm:h-24 sm:w-26" />
            </Sticker>
            <Sticker active={active} delay={0.58} tilt={-14} className="absolute -left-12 -bottom-12">
              <StickerVinyl className="h-38 w-38 sm:h-46 sm:w-46" />
            </Sticker>
            <Sticker active={active} delay={0.68} tilt={-12} className="hidden lg:block absolute -right-6 bottom-[8%]">
              <StickerBoombox className="h-24 w-34" />
            </Sticker>
            <Sticker active={active} delay={0.78} tilt={16} className="hidden lg:block absolute left-[46%] bottom-3">
              <StickerStar className="h-11 w-11" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.35} tilt={-18} className="absolute right-[24%] top-[10%]">
              <StickerFlower className="h-15 w-15" />
            </Sticker>
            <Sticker active={active} delay={0.48} tilt={22} className="absolute right-4 top-[11%]">
              <StickerHeartBadge className="h-16 w-17" />
            </Sticker>
            <Sticker active={active} delay={0.58} tilt={-14} className="absolute -left-10 -bottom-10">
              <StickerVinyl className="h-32 w-32" />
            </Sticker>
            <Sticker active={active} delay={0.68} tilt={-12} className="absolute -right-5 bottom-4">
              <StickerBoombox className="h-18 w-26" />
            </Sticker>
            <Sticker active={active} delay={0.78} tilt={16} className="absolute left-[46%] bottom-3">
              <StickerStar className="h-9 w-9" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-center justify-between">
        <Kicker active={active}>that's a wrap</Kicker>
        <div className="flex items-center gap-2">
          <SketchHeart className="h-6 w-7 text-[var(--pop)]" />
          <SketchFlower className="h-7 w-7 text-[var(--accent)]" />
          <SketchSparkle className="h-7 w-7 text-[var(--pop)]" />
        </div>
      </div>
      <Rise active={active} delay={0.1}>
        <h2 className="display text-[min(13.5cqw,6.5rem)]">thanks for listening with us.</h2>
      </Rise>
      <Rise active={active} delay={0.35} className="mt-[min(6cqw,2rem)]">
        <p className="text-[min(5.5cqw,1.5rem)] font-medium leading-snug">
          here's to another year of good music.
          <br />—{" "}
          <a className="pointer-events-auto text-[1.45em] font-normal hover:underline" href="https://bsky.app/profile/did:plc:tas6hj2xjrqben5653v5kohk" target="_blank" rel="noopener noreferrer" data-interactive>
            <Handwritten active={active} delay={0.45}>
              Matt
            </Handwritten>
          </a>{" "}
          &{" "}
          <a className="pointer-events-auto text-[1.45em] font-normal hover:underline" href="https://bsky.app/profile/did:plc:k644h4rq5bjfzcetgsa6tuby" target="_blank" rel="noopener noreferrer" data-interactive>
            <Handwritten active={active} delay={0.65}>
              Natalie
            </Handwritten>
          </a>
        </p>
      </Rise>
      <Rise active={active} delay={0.6} className="mt-[min(8cqw,2.75rem)] flex flex-wrap gap-2">
        {format === "recap" && actions.openRecap && <Btn onClick={actions.openRecap}>see the full recap ↓</Btn>}
        <Btn href={bskyIntent(handle)} variant={format === "recap" ? "ghost" : "solid"}>
          post on bluesky
        </Btn>
        {actions.restart && (
          <Btn variant="ghost" onClick={actions.restart}>
            ↺ play it again
          </Btn>
        )}
      </Rise>
      <Rise active={active} delay={0.75} className="mt-5">
        <Link to="/global-wrapped/$year" params={{ year: String(YEAR) }} className="meta pointer-events-auto text-xs uppercase tracking-[0.12em] underline decoration-1 underline-offset-4 hover:opacity-75" data-interactive>
          see what everyone on teal.fm played →
        </Link>
      </Rise>
    </SlideFrame>
  );
}

/* ───────────────────────── sequence ───────────────────────── */

function ThenNow({ d, active, format }: SlideProps) {
  const c = compareYears(d);
  if (!c) return null;
  const wide = format === "scroll";
  return (
    <SlideFrame
      mood="teal"
      format={format}
      stickers={
        wide ? (
          <>
            <Sticker active={active} delay={0.45} tilt={14} className="hidden lg:block absolute right-[6%] -bottom-6">
              <StickerVinyl className="h-32 w-32" />
            </Sticker>
            <Sticker active={active} delay={0.6} tilt={-16} className="hidden lg:block absolute -left-6 top-[38%]">
              <StickerStar className="h-20 w-20" />
            </Sticker>
          </>
        ) : (
          <>
            <Sticker active={active} delay={0.45} tilt={14} className="absolute -right-8 -bottom-8">
              <StickerVinyl className="h-28 w-28" />
            </Sticker>
            <Sticker active={active} delay={0.6} tilt={-16} className="absolute -left-5 bottom-[10%]">
              <StickerStar className="h-14 w-14" />
            </Sticker>
          </>
        )
      }
    >
      <div className="flex items-start justify-between">
        <Kicker active={active}>{`${c.prev.year} → ${d.year}`}</Kicker>
        <SketchArrow className="h-8 w-12 text-[var(--pop)]" />
      </div>
      <Rise active={active} delay={0.1} y={50}>
        <p className="display condensed text-[min(26cqw,10rem)] leading-none tnum">{c.change}</p>
      </Rise>
      <Rise active={active} delay={0.25}>
        <Lede className="mt-[min(2cqw,0.75rem)]">{c.headline}</Lede>
      </Rise>
      <Rise active={active} delay={0.45} className="mt-[min(6cqw,2rem)]">
        <div className="cutout p-[min(4cqw,1.25rem)]">
          <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-[min(4cqw,1rem)]">
            <span />
            <span className="meta pb-2 text-[min(3.2cqw,0.75rem)] uppercase tracking-[0.12em] opacity-70">{c.prev.year}</span>
            <span className="meta pb-2 text-[min(3.2cqw,0.75rem)] uppercase tracking-[0.12em] text-[var(--pop)]">{d.year}</span>
            {c.rows.map((r) => (
              <div key={r.label} className="contents [&>*]:border-t [&>*]:border-dashed [&>*]:border-[var(--rule)] [&>*]:py-[min(2cqw,0.6rem)]">
                <span className="meta text-[min(3.4cqw,0.8rem)] whitespace-nowrap opacity-75">{r.label}</span>
                <span className="truncate text-[min(4cqw,1rem)] opacity-75">{r.then}</span>
                <span className="truncate text-[min(4.2cqw,1.05rem)] font-semibold">{r.now}</span>
              </div>
            ))}
          </div>
        </div>
      </Rise>
      {c.notes.length > 0 && (
        <Rise active={active} delay={0.75} className="mt-[min(5cqw,1.5rem)] space-y-1.5">
          {c.notes.map((n) => (
            <Note key={n}>→ {n}</Note>
          ))}
        </Rise>
      )}
    </SlideFrame>
  );
}

export function buildSlides(d: WrappedData, x: Derived): SlideDef[] {
  const s: SlideDef[] = [];
  const add = (id: string, mood: Mood, duration: number, label: string, Component: SlideDef["Component"]) =>
    s.push({ id, mood, duration, label, Component });

  add("intro", "teal", 5000, "intro", Intro);
  add("minutes", "yellow", 7000, "minutes listened", Minutes);
  if (d.new_artists_count > 0) add("discovery", "paper", 7000, "artists", Discovery);
  if (d.top_artists.length > 0) add("top-artist", "coral", 9500, "top artist", TopArtist);
  if (d.top_artists.length > 1) add("rotation", "paper", 8000, "top five artists", Rotation);
  if (d.top_tracks.length > 0) add("top-track", "ink", 8500, "song of the year", TopTrack);
  if (d.top_tracks.length > 1) add("on-repeat", "paper", 9000, "top songs", OnRepeat);
  if (d.top_artists.length > 0) add("big-three", "paper", 7000, "top artist share", BigThree);
  add("clock", x.persona.night ? "ink" : "paper", 7500, "listening clock", Clock);
  if (d.activity_graph.length > 0) add("months", "teal", 7000, "months", Months);
  add("week", "paper", 7000, "weekday vs weekend", Week);
  add("streak", "yellow", 8000, "streak", Streak);
  if (d.longest_session_minutes > 0) add("marathon", "ink", 6500, "longest session", Marathon);
  add("deep-cuts", "paper", 8000, "song length and variety", DeepCuts);
  if (compareYears(d)) add("then-now", "teal", 10000, "compared to last year", ThenNow);
  if ((d.similar_users ?? []).length > 0) add("buddies", "paper", 9000, "music buddies", Buddies);
  add("summary", "ink", Infinity, "summary", Summary);
  add("outro", "coral", Infinity, "thanks", Outro);
  return s;
}
