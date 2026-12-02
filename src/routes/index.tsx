import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { YEAR } from "@/wrapped/data";
import { moodProps, Rise, SketchArrow, SketchHighlight, Sticker, StickerBolt, StickerBoombox, StickerCD, StickerCrown, StickerFlower, StickerHeadphones, StickerHeartBadge, StickerMixtape, StickerNotes, StickerPlanet, StickerRainbowCloud, StickerSmiley, StickerStar, StickerVinyl, TapeStrip } from "@/wrapped/ui";

export const Route = createFileRoute("/")({
  component: Home,
  head: () => ({
    meta: [
      { title: `teal.fm year in music ${YEAR}` },
      { name: "description", content: `your ${YEAR} in music, as tracked by teal.fm.` },
    ],
  }),
});

const FORMATS = [
  { id: "stories", label: "stories", hint: "like everyone else does" },
  { id: "scroll", label: "scroll", hint: "one long scroll" },
  { id: "recap", label: "stories + recap", hint: "then everything at once" },
] as const;
type FormatId = (typeof FORMATS)[number]["id"];

function Home() {
  const [handle, setHandle] = useState("");
  const [format, setFormat] = useState<FormatId>("stories");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const reduce = useReducedMotion();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const h = handle.trim().replace(/^@/, "").replace(/^https?:\/\/bsky\.app\/profile\//, "");
    if (!h) {
      setError("type your atmosphere handle first");
      return;
    }
    setError("");
    if (format === "stories") navigate({ to: "/wrapped/$handle", params: { handle: h } });
    else if (format === "scroll") navigate({ to: "/wrapped/$handle/scroll", params: { handle: h } });
    else navigate({ to: "/wrapped/$handle/recap", params: { handle: h } });
  };

  return (
    <div className="ruled grain @container relative isolate flex min-h-dvh flex-col overflow-hidden" {...moodProps("paper")}>
      {/* balanced vinyl sticker collage across the outer viewport */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none">
        {/* top-left */}
        <Sticker delay={0.35} tilt={-14} className="absolute left-[5%] top-[7%]">
          <StickerPlanet className="h-20 w-26 sm:h-26 sm:w-34" />
        </Sticker>
        <Sticker delay={0.48} tilt={20} className="hidden sm:block absolute left-[16%] top-[5%]">
          <StickerStar className="h-10 w-10" />
        </Sticker>

        {/* mid-left bleed */}
        <Sticker delay={0.62} tilt={22} className="hidden xl:block absolute -left-6 top-[48%]">
          <StickerMixtape className="h-20 w-28" />
        </Sticker>

        {/* bottom-left bleed */}
        <Sticker delay={0.55} tilt={-16} className="absolute -left-12 -bottom-12">
          <StickerVinyl className="h-36 w-36 sm:h-48 sm:w-48" />
        </Sticker>
        <Sticker delay={0.74} tilt={12} className="hidden md:block absolute left-[12%] bottom-[6%]">
          <StickerNotes className="h-16 w-16" />
        </Sticker>

        {/* top-right */}
        <Sticker delay={0.42} tilt={10} className="absolute right-[8%] top-[7%]">
          <StickerRainbowCloud className="h-20 w-26 sm:h-24 sm:w-32" />
        </Sticker>
        <Sticker delay={0.66} tilt={20} className="hidden md:block absolute right-[3%] top-[22%]">
          <StickerCrown className="h-16 w-22" />
        </Sticker>

        {/* mid-right open pocket */}
        <Sticker delay={0.52} tilt={-9} className="hidden lg:block absolute right-[7%] top-[42%]">
          <StickerBoombox className="h-24 w-36" />
        </Sticker>
        <Sticker delay={0.6} tilt={-18} className="hidden lg:block absolute right-[20%] top-[34%]">
          <StickerStar className="h-12 w-12" />
        </Sticker>
        <Sticker delay={0.72} tilt={14} className="hidden lg:block absolute right-[14%] top-[60%]">
          <StickerHeadphones className="h-24 w-24" />
        </Sticker>

        {/* bottom-right bleed */}
        <Sticker delay={0.58} tilt={-14} className="absolute -right-8 -bottom-8">
          <StickerCD className="h-32 w-32 sm:h-40 sm:w-40" />
        </Sticker>
        <Sticker delay={0.8} tilt={-16} className="hidden sm:block absolute right-[13%] bottom-[7%]">
          <StickerSmiley className="h-16 w-16" />
        </Sticker>
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-7 sm:px-8 sm:py-9">

        {/*<div className="mb-3 flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-[clamp(1.4rem,3vw,2rem)] leading-none text-[var(--pop)]">
            <span className="font-hand">→</span>
            <Handwritten>your year in sound, taped together</Handwritten>
          </span>
          <SketchRainbow className="h-6 w-9 text-[var(--accent)]" />
        </div>*/}

        <h1 className="display relative text-[clamp(3.1rem,10.5vw,8.25rem)]">
          <Rise active as="span" className="block">
            your{" "}
            <span className="relative inline-block">
              <SketchHighlight className="text-[var(--accent)]" />
              <span className="condensed relative text-[var(--pop)]">{YEAR}</span>
            </span>
          </Rise>
          <Rise active delay={0.1} as="span" className="mt-1 block">
            in music.
          </Rise>
        </h1>

        <Rise active delay={0.22} className="mt-5 flex items-end gap-4 max-w-xl">
          <p className="text-[clamp(2rem,1.9vw,1.25rem)] font-normal leading-snug opacity-85">
            everything you played for the year!
          </p>
          <SketchArrow className="hidden h-10 w-14 shrink-0 text-[var(--pop)] sm:block  -mb-2" />
        </Rise>

        <Rise active delay={0.32} className="mt-6 w-full max-w-2xl">
          <div className="relative">
            <div aria-hidden className="hatched-shadow pointer-events-none absolute inset-0 translate-x-2 translate-y-2" />
            <Sticker delay={0.6} tilt={12} className="hidden sm:block absolute -right-6 -top-7 z-20">
              <StickerBolt className="h-14 w-12" />
            </Sticker>
            <Sticker delay={0.72} tilt={-8} className="hidden sm:block absolute -bottom-6 right-5 z-20">
              <StickerFlower className="h-14 w-14" />
            </Sticker>
            <Sticker delay={0.8} tilt={-10} className="hidden sm:block absolute -bottom-6 -left-5 z-20">
              <StickerHeartBadge className="h-12 w-13" />
            </Sticker>
            <form onSubmit={submit} noValidate className="cutout relative p-4 sm:p-6">
              <TapeStrip variant="striped" className="absolute -top-2.5 left-8 -rotate-2" />
            <label htmlFor="handle" className="meta mb-2 block text-sm opacity-75 font-sans">
              your atmosphere (bluesky, tangled, etc.) handle
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex min-h-12 flex-1 items-center gap-1.5 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg)] px-4">
                <span className="meta text-lg font-medium opacity-55" aria-hidden>
                  @
                </span>
                <input
                  id="handle"
                  value={handle}
                  onChange={(e) => {
                    setHandle(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="you.bsky.social"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  inputMode="url"
                  aria-invalid={!!error}
                  aria-describedby={error ? "handle-error" : undefined}
                  className="min-w-0 flex-1 bg-transparent text-lg font-medium outline-none placeholder:text-[var(--ink)]/40"
                />
              </div>
              <motion.button
                type="submit"
                whileHover={reduce ? undefined : { scale: 1.02 }}
                whileTap={reduce ? undefined : { scale: 0.98 }}
                className="min-h-12 rounded-xl border-2 border-[var(--ink)] bg-[var(--accent)] px-6 text-base font-bold text-[#221f1c] shadow-[3px_3px_0_var(--shadow)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
              >
                play my year →
              </motion.button>
            </div>
            <p id="handle-error" role="alert" className="meta mt-2 min-h-5 pl-1 text-xs font-medium text-[var(--pop)]">
              {error}
            </p>

            <fieldset className="mt-2">
              <legend className="meta mb-2 text-xs opacity-75 font-sans">your viewing preference</legend>
              <div className="flex flex-wrap gap-2">
                {FORMATS.map((f) => (
                  <label
                    key={f.id}
                    className="cursor-pointer rounded-xl border-2 border-[var(--rule)] bg-[var(--bg)] px-3.5 py-2 transition-colors hover:border-[var(--ink)] has-[:checked]:border-[var(--ink)] has-[:checked]:bg-[var(--ink)] has-[:checked]:text-[var(--bg)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ink)]"
                  >
                    <input type="radio" name="format" value={f.id} checked={format === f.id} onChange={() => setFormat(f.id)} className="sr-only" />
                    <span className="block text-sm font-semibold leading-tight">{f.label}</span>
                    <span className="meta block text-[11px] opacity-75">{f.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </form>
          </div>
        </Rise>
      </main>
    </div>
  );
}
