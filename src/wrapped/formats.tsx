import { Link, useNavigate } from "@tanstack/react-router";
import {
  AnimatePresence,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  artistImage,
  buddyName,
  buddyUrl,
  compareYears,
  tealArtistUrl,
  tealTrackUrl,
  derive,
  fmtDuration,
  hourLabel,
  MONTHS,
  plural,
  useWrapped,
  YEAR,
  type Derived,
  type WrappedData,
} from "./data";
import { useShare } from "./share";
import { bskyIntent, buildSlides, ShareRow, type PersonalFormat, type SlideActions, type SlideDef } from "./slides";
import { ArtistPhoto, Cover, ErrorScreen, Handwritten, LoadingScreen, moodProps, MotionSettledContext, prefetchCovers, SketchArrow, SketchBarChart, SketchCassette, SketchClock, SketchCrown, SketchFire, SketchFlower, SketchHeadphones, SketchHeart, SketchHighlight, SketchMoon, SketchNote, SketchRainbow, SketchSparkle, SketchSun, Sticker, TealLink, StickerBolt, StickerBoombox, StickerCrown, StickerFlower, StickerHeartBadge, StickerMixtape, StickerSmiley, StickerStar, StickerVinyl, TapeStrip, ThemeToggle, type Mood, type TapeVariant } from "./ui";

/* ───────────────────────── shell ───────────────────────── */

export function WrappedRoute({ handle, format }: { handle: string; format: PersonalFormat }) {
  const state = useWrapped(handle);
  const { cards, share, busy } = useShare(state.status === "ready" ? state.data : null, handle);

  if (state.status === "loading") return <LoadingScreen />;
  if (state.status === "error")
    return (
      <ErrorScreen title={state.notFound ? "hmm." : "oops."} message={state.message}>
        <Link to="/" className="inline-flex min-h-11 items-center rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-5 font-semibold text-[var(--bg)] shadow-[3px_3px_0_var(--shadow)]">
          try another handle
        </Link>
      </ErrorScreen>
    );

  return (
    <>
      <Experience d={state.data} handle={handle} format={format} actions={{ share, busy }} />
      {cards}
    </>
  );
}

function Experience({ d, handle, format, actions }: { d: WrappedData; handle: string; format: PersonalFormat; actions: Pick<SlideActions, "share" | "busy"> }) {
  const x = useMemo(() => derive(d), [d]);
  const slides = useMemo(() => buildSlides(d, x), [d, x]);
  const [showRecap, setShowRecap] = useState(false);
  const [run, setRun] = useState(0);

  useEffect(() => {
    prefetchCovers(d.top_tracks.slice(0, 10));
  }, [d.top_tracks]);

  if (format === "recap" && showRecap)
    return (
      <Recap
        d={d}
        x={x}
        handle={handle}
        actions={actions}
        onReplay={() => {
          setShowRecap(false);
          setRun((r) => r + 1);
        }}
      />
    );

  return (
    <Stories
      key={run}
      d={d}
      x={x}
      handle={handle}
      slides={slides}
      format={format}
      actions={actions}
      onRestart={() => setRun((r) => r + 1)}
      onFinish={format === "recap" ? () => setShowRecap(true) : undefined}
    />
  );
}

/* ───────────────────────── stories ───────────────────────── */

function Stories({
  d,
  x,
  handle,
  slides,
  format,
  actions,
  onRestart,
  onFinish,
}: {
  d: WrappedData;
  x: Derived;
  handle: string;
  slides: SlideDef[];
  format: PersonalFormat;
  actions: Pick<SlideActions, "share" | "busy">;
  onRestart: () => void;
  onFinish?: () => void;
}) {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [flipSettled, setFlipSettled] = useState(true);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const progress = useMotionValue(0);
  const elapsed = useRef(0);
  const frameRef = useRef<HTMLDivElement>(null);

  const slide = slides[index];
  const last = index === slides.length - 1;

  const go = useCallback(
    (next: number) => {
      if (next < 0) {
        elapsed.current = 0;
        progress.set(0);
        return;
      }
      if (next >= slides.length) {
        onFinish?.();
        return;
      }
      setDir(next > index ? 1 : -1);
      setIndex(next);
    },
    [index, slides.length, onFinish, progress],
  );

  useEffect(() => {
    elapsed.current = 0;
    progress.set(0);
    setFlipSettled(dir > 0 || !!reduce);
  }, [index, dir, reduce, progress]);

  // playback clock
  useEffect(() => {
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = now - prev;
      prev = now;
      const stopped = paused || held || document.hidden || !Number.isFinite(slide.duration);
      if (!stopped) {
        elapsed.current += dt;
        const p = Math.min(1, elapsed.current / slide.duration);
        progress.set(p);
        if (p >= 1 && !last) {
          go(index + 1);
          return;
        }
      } else if (!Number.isFinite(slide.duration)) {
        progress.set(1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, held, slide.duration, index, last, go, progress]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea")) return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        go(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(index - 1);
      } else if (e.key === "Escape") navigate({ to: "/" });
      else if (e.key.toLowerCase() === "p" || e.key.toLowerCase() === "k") setPaused((p) => !p);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index, navigate]);

  // tap left/right, hold to pause, swipe
  const press = useRef<{ x: number; y: number; t: number; timer: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-interactive], a, button")) return;
    const timer = window.setTimeout(() => setHeld(true), 220);
    press.current = { x: e.clientX, y: e.clientY, t: performance.now(), timer };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    const wasHeld = held;
    setHeld(false);
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) return go(index + (dx < 0 ? 1 : -1));
    if (dy > 120 && Math.abs(dy) > Math.abs(dx)) return navigate({ to: "/" });
    if (wasHeld || performance.now() - p.t > 350) return;
    const rect = frameRef.current!.getBoundingClientRect();
    go(index + (e.clientX - rect.left < rect.width * 0.3 ? -1 : 1));
  };

  const fullActions: SlideActions = { ...actions, restart: onRestart, openRecap: onFinish };

  return (
    <div
      {...moodProps(slide.mood)}
      className="fixed inset-0 flex items-center justify-center gap-6 overflow-hidden transition-colors duration-700"
      style={{ background: "color-mix(in oklab, var(--bg) 52%, #000)" }}
    >
      <SideButton label="previous" onClick={() => go(index - 1)} disabled={index === 0}>
        <ChevronLeft />
      </SideButton>

      <div
        ref={frameRef}
        className="relative h-dvh w-full touch-none select-none overflow-hidden sm:h-[min(calc(100dvh-2.5rem),940px)] sm:w-auto sm:aspect-[9/16] sm:rounded-[1.75rem] sm:border-2 sm:border-[var(--ink)]/30 sm:shadow-[0_40px_120px_-30px_rgba(0,0,0,.65)]"
        style={{ perspective: 1800 }}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          if (press.current) clearTimeout(press.current.timer);
          press.current = null;
          setHeld(false);
        }}
        onContextMenu={(e) => e.preventDefault()}
        role="region"
        aria-roledescription="story"
        aria-label={`${d.year} year in music for @${handle}`}
      >
        <AnimatePresence initial={false} custom={dir}>
          <motion.div
            key={slide.id}
            custom={dir}
            className="absolute inset-0"
            style={{ transformOrigin: "0% 50%", backfaceVisibility: "hidden", transformStyle: "preserve-3d" }}
            variants={{
              enter: (dr: number) =>
                reduce
                  ? { opacity: 0, zIndex: 2 }
                  : dr > 0
                    ? { rotateY: 0, scale: 0.985, opacity: 0.9, zIndex: 1 }
                    : { rotateY: -88, opacity: 0.25, zIndex: 3 },
              center: { rotateY: 0, scale: 1, opacity: 1, zIndex: 2, boxShadow: "0 0 0 rgba(0,0,0,0)" },
              exit: (dr: number) =>
                reduce
                  ? { opacity: 0, zIndex: 1 }
                  : dr > 0
                    ? { rotateY: -88, opacity: 0, zIndex: 3, boxShadow: "-24px 0 48px rgba(0,0,0,0.35)" }
                    : { rotateY: 0, scale: 0.985, opacity: 0.85, zIndex: 1 },
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: reduce ? 0.2 : 0.58, ease: [0.32, 0.72, 0, 1] }}
            onAnimationComplete={(def) => {
              if (def === "center") setFlipSettled(true);
            }}
            aria-live="polite"
          >
            <MotionSettledContext.Provider value={flipSettled}>
              <slide.Component d={d} x={x} handle={handle} active format={format} actions={fullActions} />
            </MotionSettledContext.Provider>
          </motion.div>
        </AnimatePresence>

        {/* left-edge spine crease */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-5 bg-gradient-to-r from-black/15 to-transparent" />

        {/* chrome */}
        <div
          {...moodProps(slide.mood)}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] transition-colors duration-500"
          style={{ background: "transparent" }}
        >
          <div className="flex gap-1" aria-hidden>
            {slides.map((s, i) => (
              <Segment key={s.id} state={i < index ? "done" : i > index ? "todo" : "now"} progress={progress} />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            {d.profile_picture && <img src={d.profile_picture} alt="" className="h-8 w-8 rounded-full object-cover ring-1 ring-current" />}
            <p className="meta min-w-0 flex-1 truncate text-xs font-medium">
              @{handle} <span className="opacity-65">· {d.year}</span>
            </p>
            <ThemeToggle />
            <IconBtn label={paused ? "play" : "pause"} onClick={() => setPaused((p) => !p)}>
              {paused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
            </IconBtn>
            <Link to="/" aria-label="close" data-interactive className="pointer-events-auto grid h-9 w-9 place-items-center rounded-full hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current">
              <X size={20} />
            </Link>
          </div>
        </div>

        <p className="sr-only" aria-live="polite">
          slide {index + 1} of {slides.length}: {slide.label}. use the arrow keys to move, p to pause.
        </p>
      </div>

      <SideButton label="next" onClick={() => go(index + 1)} disabled={last && !onFinish}>
        <ChevronRight />
      </SideButton>
    </div>
  );
}

function Segment({ state, progress }: { state: "done" | "now" | "todo"; progress: MotionValue<number> }) {
  const width = useTransform(progress, (p) => `${p * 100}%`);
  return (
    <div className="h-1 flex-1 overflow-hidden rounded-full bg-current/25">
      {state === "done" && <div className="h-full w-full bg-current" />}
      {state === "now" && <motion.div className="h-full bg-current" style={{ width }} />}
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} data-interactive className="pointer-events-auto grid h-9 w-9 place-items-center rounded-full hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current">
      {children}
    </button>
  );
}

function SideButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="hidden h-12 w-12 shrink-0 place-items-center rounded-full border-2 border-white/30 bg-black/30 text-white transition hover:bg-black/50 disabled:opacity-0 sm:grid"
    >
      {children}
    </button>
  );
}

/* ───────────────────────── scroll deck (global page) ───────────────────────── */

export interface DeckSection {
  id: string;
  label: string;
  mood: Mood;
  render: (active: boolean) => ReactNode;
}

/** Full-screen sections that snap, each revealing itself once as it scrolls into view. */
export function ScrollDeck({ sections, badge }: { sections: DeckSection[]; badge: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ container: ref });
  const [current, setCurrent] = useState(0);
  const activeMood = sections[current]?.mood ?? "paper";

  return (
    <div ref={ref} className="no-scrollbar h-dvh snap-y snap-proximity overflow-y-auto overflow-x-hidden">
      <div {...moodProps(activeMood)} style={{ background: "transparent" }}>
        <motion.div className="fixed inset-x-0 top-0 z-30 h-1 origin-left transition-colors duration-500" style={{ scaleX: scrollYProgress, background: "var(--ink)" }} />
        <div className="pointer-events-none fixed left-4 top-4 z-30 flex items-center gap-2 transition-colors duration-500 sm:left-6 sm:top-5">
          <Link to="/" className="meta pointer-events-auto rounded-full border-2 border-[var(--ink)] bg-[var(--card)]/90 px-3 py-1.5 text-xs font-semibold shadow-[2px_2px_0_var(--shadow)] backdrop-blur-sm hover:-translate-y-0.5 transition-transform">
            {badge}
          </Link>
          <ThemeToggle className="bg-[var(--card)]/90 backdrop-blur-sm" />
        </div>
        <nav className="fixed right-3 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2 md:flex" aria-label="sections">
          {sections.map((s, i) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              aria-label={s.label}
              aria-current={i === current}
              className="h-2.5 w-2.5 rounded-full transition-all duration-300 aria-[current=true]:h-6"
              style={{ background: "var(--ink)", opacity: i === current ? 1 : 0.3 }}
            />
          ))}
        </nav>
      </div>
      {sections.map((s, i) => (
        <ScrollSection key={s.id} id={s.id} label={s.label} onEnter={() => setCurrent(i)} root={ref}>
          {s.render}
        </ScrollSection>
      ))}
      <SiteFooter mood="paper" />
    </div>
  );
}

function ScrollSection({ id, label, onEnter, root, children }: { id: string; label: string; onEnter: () => void; root: React.RefObject<HTMLDivElement | null>; children: (active: boolean) => ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, { root, amount: 0.4, once: true });
  const here = useInView(ref, { root, amount: 0.5 });
  useEffect(() => {
    if (here) onEnter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here]);
  return (
    <section ref={ref} id={id} aria-label={label} className="relative min-h-dvh snap-start [&>div]:min-h-dvh">
      {children(seen)}
    </section>
  );
}

export function SiteFooter({ mood = "paper" }: { mood?: Mood }) {
  return (
    <footer className="meta border-t border-dashed border-[var(--rule)] px-6 py-8 text-center text-xs" {...moodProps(mood)}>
      plays from teal.fm on atproto · metadata from MusicBrainz · artwork from Cover Art Archive, Apple Music, Deezer and fanart.tv. images belong to their respective owners. ·{" "}
      <a href="https://teal.fm" className="underline underline-offset-2">
        teal.fm
      </a>
    </footer>
  );
}

/* ───────────────────────── recap (everything page) ───────────────────────── */

function Tile({
  mood,
  className = "",
  tape,
  tapeVariant = "yellow",
  tilt = "",
  children,
}: {
  mood: Mood;
  className?: string;
  tape?: string;
  tapeVariant?: TapeVariant;
  tilt?: string;
  children: ReactNode;
}) {
  return (
    <div className={`relative ${tilt} ${className}`}>
      <div aria-hidden className="hatched-shadow pointer-events-none absolute inset-0 translate-x-2 translate-y-2" />
      <div className="cutout grain @container relative h-full p-5 sm:p-7" {...moodProps(mood)}>
        {tape && <TapeStrip variant={tapeVariant} className={`absolute -top-2.5 z-20 ${tape}`} />}
        <div className="relative z-10 h-full">{children}</div>
      </div>
    </div>
  );
}

const tileLabel = "font-hand mb-2 text-[1.45rem] leading-none text-[var(--pop)]";

function Recap({ d, x, handle, actions, onReplay }: { d: WrappedData; x: Derived; handle: string; actions: Pick<SlideActions, "share" | "busy">; onReplay: () => void }) {
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  const h = Math.floor(d.longest_session_minutes / 60);
  const mm = Math.round(d.longest_session_minutes % 60);
  const cmp = compareYears(d);

  return (
    <div {...moodProps("paper")} className="ruled min-h-dvh">
      <header className="mx-auto max-w-6xl px-4 pb-8 pt-6 sm:px-6 sm:pt-10">
        <div className="mb-8 flex items-center justify-between gap-3 border-b border-dashed border-[var(--rule)] pb-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="meta rounded-full border-2 border-[var(--ink)] bg-[var(--card)] px-3 py-1 text-xs font-semibold shadow-[2px_2px_0_var(--shadow)] hover:-translate-y-0.5 transition-transform">
              teal.fm · {d.year}
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onReplay} className="meta rounded-full border-2 border-[var(--rule)] bg-[var(--card)] px-3 py-1 text-xs font-medium hover:border-[var(--ink)]">
              ↺ watch the story
            </button>
            <ThemeToggle />
          </div>
        </div>
        <div className="flex items-center gap-4">
          {d.profile_picture && <img src={d.profile_picture} alt="" className="h-14 w-14 rounded-full border-2 border-[var(--ink)] object-cover shadow-[2px_3px_0_var(--shadow)] sm:h-16 sm:w-16" />}
          <p className="meta text-sm font-medium sm:text-base">@{handle}</p>
        </div>
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <h1 className="display mt-4 text-[clamp(3.1rem,10.5vw,8rem)]">
            your{" "}
            <span className="relative inline-block text-[var(--pop)]">
              <SketchHighlight className="text-[var(--accent)]" />
              <span className="relative">{d.year}</span>
            </span>
            ,<br />
            all of it.
          </h1>
          <div aria-hidden className="hidden sm:flex items-center gap-3 pb-3">
            <Sticker tilt={-8}>
              <StickerVinyl className="h-16 w-16" />
            </Sticker>
            <Sticker tilt={6}>
              <StickerBoombox className="h-14 w-20" />
            </Sticker>
            <Sticker tilt={12}>
              <StickerStar className="h-14 w-14" />
            </Sticker>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-2 gap-5 px-4 pb-16 sm:grid-cols-6 sm:gap-6 sm:px-6">
        {/* headline numbers */}
        <Tile mood="teal" tape="left-8 -rotate-2" tapeVariant="striped" tilt="sm:-rotate-[0.6deg]" className="col-span-2 sm:col-span-4">
          <Sticker tilt={10} className="hidden sm:block absolute -right-5 -bottom-5 -z-10">
            <StickerBolt className="h-14 w-12" />
          </Sticker>
          <div className="mb-2 flex items-center justify-between">
            <p className={`${tileLabel} mb-0`}>
              <Handwritten>minutes listened</Handwritten>
            </p>
            <SketchHeadphones className="h-6 w-6 text-[var(--pop)]" />
          </div>
          <p className="display condensed text-[min(24cqw,9.5rem)] tnum">{Math.round(d.total_minutes).toLocaleString()}</p>
          <p className="meta mt-2 text-sm">
            {Math.round(x.hours).toLocaleString()} hours · {plural(d.total_plays, "play")}
          </p>
        </Tile>
        <Tile mood="yellow" tape="right-6 rotate-3" tapeVariant="dotted" tilt="sm:rotate-[0.6deg]" className="col-span-2 sm:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <p className={`${tileLabel} mb-0`}>artists</p>
            <SketchRainbow className="h-5 w-8 text-[var(--pop)]" />
          </div>
          <p className="display condensed text-[min(36cqw,7rem)] text-[var(--pop)] tnum">{d.new_artists_count.toLocaleString()}</p>
          <p className="mt-2 text-base font-medium">different artists</p>
        </Tile>

        {/* top artists */}
        <Tile mood="paper" tape="right-10 rotate-2" tapeVariant="coral" tilt="sm:rotate-[0.35deg]" className="col-span-2 sm:col-span-6">
          <Sticker tilt={-8} className="hidden sm:block absolute -top-9 left-48 -z-10">
            <StickerCrown className="h-12 w-16" />
          </Sticker>
          <div className="mb-2 flex items-center justify-between">
            <p className={`${tileLabel} mb-0`}>top artists</p>
            <SketchCrown className="h-6 w-7 text-[var(--pop)]" />
          </div>
          <ol className="grid grid-cols-2 gap-4 @xl:grid-cols-5">
            {d.top_artists.slice(0, 10).map((a, i) => (
              <li key={a.name} className={i === 0 ? "col-span-2 min-w-0 @xl:row-span-2" : "min-w-0"}>
                <TealLink href={tealArtistUrl(a.name)} className="block">
                <div className="relative">
                  <div className={i === 0 ? "taped" : "rounded-xl border-2 border-[var(--ink)] bg-[var(--mat)] p-1 shadow-[2px_3px_0_var(--shadow)]"}>
                    <ArtistPhoto name={a.name} src={artistImage(a)} className="aspect-square w-full rounded-lg" />
                  </div>
                  <span className={`meta absolute left-2.5 top-2.5 rounded-full border border-[var(--ink)] bg-[var(--card)] px-2 py-0.5 font-bold text-[var(--ink)] ${i === 0 ? "text-sm" : "text-xs"}`}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <p className={`mt-2 truncate leading-tight ${i === 0 ? "display text-2xl" : "text-base font-semibold tracking-[-0.01em]"}`}>{a.name}</p>
                <p className="meta text-xs opacity-70">{plural(a.plays, "play")}</p>
                </TealLink>
              </li>
            ))}
          </ol>
        </Tile>

        {/* top tracks */}
        <Tile mood="ink" className="col-span-2 sm:col-span-6">
          <Sticker tilt={8} className="hidden sm:block absolute -right-4 -top-5 -z-10">
            <StickerMixtape className="h-13 w-18" />
          </Sticker>
          <div className="mb-2 flex items-center justify-between">
            <p className={`${tileLabel} mb-0`}>top songs</p>
            <SketchNote className="h-6 w-6 text-[var(--pop)]" />
          </div>
          <ol className="grid grid-cols-1 gap-3 @2xl:grid-flow-col @2xl:grid-cols-2 @2xl:grid-rows-5 @2xl:gap-x-8">
            {d.top_tracks.slice(0, 10).map((t, i) => (
              <li key={`${t.title}-${t.artist}`} className="flex min-w-0 items-center gap-3 border-b border-dashed border-[var(--rule)] pb-2.5">
                <span className="meta w-[2.5ch] shrink-0 text-right text-sm font-bold text-[var(--pop)]">{String(i + 1).padStart(2, "0")}</span>
                <TealLink href={tealTrackUrl(t.artist, t.title)} className="flex min-w-0 flex-1 items-center gap-3">
                  <Cover title={t.title} artist={t.artist} releaseMbId={t.release_mb_id} releaseName={t.release_name} className="h-12 w-12 shrink-0 rounded-md border-2 border-[var(--ink)]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold leading-tight">{t.title}</p>
                    <p className="truncate text-xs opacity-70">{t.artist}</p>
                  </div>
                </TealLink>
                <span className="meta shrink-0 text-xs font-medium">{t.plays}×</span>
              </li>
            ))}
          </ol>
        </Tile>

        {/* habits */}
        <Tile mood={x.persona.night ? "ink" : "paper"} tilt="sm:-rotate-[0.5deg]" className="col-span-2 sm:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <p className={`${tileLabel} mb-0`}>listening clock</p>
            {x.persona.night ? <SketchMoon className="h-6 w-6 text-[var(--pop)]" /> : <SketchSun className="h-6 w-6 text-[var(--pop)]" />}
          </div>
          <SketchBarChart values={x.localHours} labels={x.localHours.map((v, h) => `${hourLabel(h)} · ${plural(v, "play")}`)} highlightIndex={x.peakHour} ariaLabel={`peak hour ${hourLabel(x.peakHour, true)}`} />
          <div className="meta mt-1 flex justify-between text-[11px] opacity-70">
            <span>12a</span>
            <span>6a</span>
            <span>12p</span>
            <span>6p</span>
            <span>11p</span>
          </div>
          <p className="display mt-4 text-[min(11cqw,3rem)]">{x.persona.name}</p>
          <p className="meta mt-1 text-xs">peak hour: {hourLabel(x.peakHour, true)}</p>
        </Tile>
        <Tile mood="teal" tape="left-10 -rotate-1" tapeVariant="yellow" tilt="sm:rotate-[0.5deg]" className="col-span-2 sm:col-span-3">
          <Sticker tilt={-9} className="hidden sm:block absolute -right-4 -bottom-5 -z-10">
            <StickerSmiley className="h-14 w-14" />
          </Sticker>
          <div className="mb-2 flex items-center justify-between">
            <p className={`${tileLabel} mb-0`}>month by month</p>
            <SketchFire className="h-6 w-5 text-[var(--pop)]" />
          </div>
          <SketchBarChart values={x.months} labels={x.months.map((v, m) => `${MONTHS[m]} · ${plural(v, "play")}`)} highlightIndex={x.peakMonth} ariaLabel={`peak month ${MONTHS[x.peakMonth]}`} />
          <div className="meta mt-1 flex justify-between text-[11px] uppercase opacity-70">
            {MONTHS.map((mo) => (
              <span key={mo} className="flex-1 text-center">
                {mo[0]}
              </span>
            ))}
          </div>
          <p className="display mt-4 text-[min(11cqw,3rem)]">{MONTHS[x.peakMonth]}</p>
          <p className="meta mt-1 text-xs">your loudest month</p>
        </Tile>

        {[
          { k: "day streak", v: d.longest_streak.toLocaleString(), s: `music on ${d.days_active} days`, accent: true, Icon: SketchFire, tilt: "sm:-rotate-[0.6deg]" },
          { k: "longest session", v: h > 0 ? `${h}h ${mm}m` : `${mm}m`, s: "in one sitting", accent: false, Icon: SketchClock, tilt: "sm:rotate-[0.4deg]" },
          { k: "weekday vs weekend", v: `${(d.weekday_avg_minutes / 60).toFixed(1)} / ${(d.weekend_avg_minutes / 60).toFixed(1)}`, s: "hours per day", accent: false, Icon: SketchSun, tilt: "sm:-rotate-[0.4deg]" },
          { k: "top three share", v: `${x.top3Share}%`, s: "went to your top three", accent: true, Icon: SketchCrown, tilt: "sm:rotate-[0.6deg]" },
          { k: "average song", v: fmtDuration(d.avg_track_length_ms), s: "minutes long", accent: false, Icon: SketchCassette, tilt: "sm:-rotate-[0.5deg]" },
          { k: "unique songs", v: `${Math.round(d.listening_diversity * 100)}%`, s: "of your plays", accent: false, Icon: SketchFlower, tilt: "sm:rotate-[0.5deg]" },
        ].map(({ k, v, s, accent, Icon, tilt }) => (
          <Tile key={k} mood="paper" tilt={tilt} className="col-span-1 sm:col-span-2">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className={`${tileLabel} mb-0`}>{k}</p>
              <Icon className="h-5 w-5 shrink-0 text-[var(--pop)] opacity-85" />
            </div>
            <p className={`display condensed text-[min(22cqw,4.5rem)] tnum ${accent ? "text-[var(--pop)]" : ""}`}>{v}</p>
            <p className="mt-1 text-xs font-medium opacity-80 sm:text-sm">{s}</p>
          </Tile>
        ))}

        {cmp && (
          <Tile mood="teal" tape="right-12 rotate-2" tapeVariant="yellow" tilt="sm:rotate-[0.3deg]" className="col-span-2 sm:col-span-6">
            <div className="mb-3 flex items-center justify-between">
              <p className={`${tileLabel} mb-0`}>{`${cmp.prev.year} → ${d.year}`}</p>
              <SketchArrow className="h-7 w-10 text-[var(--pop)]" />
            </div>
            <div className="grid gap-6 @3xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] @3xl:items-start">
              <div>
                <p className="display condensed text-[min(20cqw,6rem)] leading-none tnum">{cmp.change}</p>
                <p className="mt-2 text-lg font-medium leading-snug text-balance">{cmp.headline}</p>
                {cmp.notes.length > 0 && (
                  <ul className="mt-4 space-y-1.5 text-sm leading-snug opacity-85">
                    {cmp.notes.map((n) => (
                      <li key={n}>→ {n}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border-2 border-[var(--rule)] bg-[var(--card)] p-4">
                <div className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-4">
                  <span />
                  <span className="meta pb-1 text-[11px] uppercase tracking-[0.12em] opacity-70">{cmp.prev.year}</span>
                  <span className="meta pb-1 text-[11px] uppercase tracking-[0.12em] text-[var(--pop)]">{d.year}</span>
                  {cmp.rows.map((r) => (
                    <div key={r.label} className="contents [&>*]:border-t [&>*]:border-dashed [&>*]:border-[var(--rule)] [&>*]:py-2">
                      <span className="meta whitespace-nowrap text-xs opacity-75">{r.label}</span>
                      <span className="truncate opacity-75">{r.then}</span>
                      <span className="truncate font-semibold">{r.now}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Tile>
        )}

        {(d.similar_users ?? []).length > 0 && (
          <Tile mood="paper" className="col-span-2 sm:col-span-6">
            <Sticker tilt={-8} className="hidden sm:block absolute -left-11 -top-9 -z-10">
              <StickerFlower className="h-13 w-13" />
            </Sticker>
            <div className="mb-2 flex items-center justify-between">
              <p className={`${tileLabel} mb-0`}>music buddies</p>
              <SketchHeart className="h-6 w-6 text-[var(--pop)]" />
            </div>
            <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-3">
              {(d.similar_users ?? []).slice(0, 3).map((b, i) => (
                <li key={b.did} className="min-w-0">
                  <a href={buddyUrl(b)} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-3 rounded-xl border-2 border-[var(--rule)] bg-[var(--soft)] p-3 text-[var(--ink)] transition-colors hover:border-[var(--ink)]">
                    {b.profile_picture ? (
                      <img src={b.profile_picture} alt="" className="h-12 w-12 shrink-0 rounded-full border-2 border-[var(--ink)] object-cover" />
                    ) : (
                      <span className="meta grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--card)] text-xs font-bold">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{buddyName(b)}</span>
                      <span className="meta block truncate text-xs opacity-75">
                        {plural(b.shared_artist_count, "shared artist")}
                        {b.shared_artists[0] ? `, like ${b.shared_artists[0]}` : ""}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </Tile>
        )}

        <Tile mood="coral" tape="left-10 -rotate-2" tapeVariant="teal" tilt="sm:-rotate-[0.4deg]" className="col-span-2 sm:col-span-6">
          <Sticker tilt={10} className="hidden sm:block absolute -right-4 -top-5 -z-10">
            <StickerHeartBadge className="h-14 w-15" />
          </Sticker>
          <div className="grid gap-6 @3xl:grid-cols-[1.2fr_1fr] @3xl:items-end">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <p className={`${tileLabel} mb-0`}>
                  <Handwritten delay={0.2}>that's a wrap</Handwritten>
                </p>
                <SketchHeart className="h-5 w-5 text-[var(--pop)]" />
                <SketchSparkle className="h-5 w-5 text-[var(--pop)]" />
              </div>
              <p className="display text-[min(10cqw,4.5rem)]">thanks for listening with us.</p>
              <p className="mt-4 text-lg font-medium">
                —{" "}
                <a className="text-[1.45em] font-normal hover:underline" href="https://bsky.app/profile/did:plc:tas6hj2xjrqben5653v5kohk" target="_blank" rel="noopener noreferrer">
                  <Handwritten delay={0.4}>Matt</Handwritten>
                </a>{" "}
                &{" "}
                <a className="text-[1.45em] font-normal hover:underline" href="https://bsky.app/profile/did:plc:k644h4rq5bjfzcetgsa6tuby" target="_blank" rel="noopener noreferrer">
                  <Handwritten delay={0.6}>Natalie</Handwritten>
                </a>
              </p>
            </div>
            <div>
              <p className="font-hand mb-2 text-[1.35rem] leading-none text-[var(--pop)]">customize & save a card</p>
              <ShareRow actions={actions} />
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <a href={bskyIntent(handle)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-5 text-sm font-semibold text-[var(--bg)] shadow-[3px_3px_0_var(--shadow)]">
                  post on bluesky
                </a>
                <Link to="/global-wrapped/$year" params={{ year: String(YEAR) }} className="meta text-xs uppercase tracking-[0.12em] underline decoration-1 underline-offset-4">
                  global stats →
                </Link>
              </div>
            </div>
          </div>
        </Tile>
      </main>
      <SiteFooter />
    </div>
  );
}
