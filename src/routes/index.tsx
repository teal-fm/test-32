import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { YEAR } from "@/wrapped/data";
import { moodProps, Pop, Rise, ThemeToggle, ZineAsterisk } from "@/wrapped/ui";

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
  { id: "stories", label: "stories", hint: "tap through, one at a time" },
  { id: "scroll", label: "scroll", hint: "one long zine" },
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
      setError("type your bluesky handle first");
      return;
    }
    setError("");
    if (format === "stories") navigate({ to: "/wrapped/$handle", params: { handle: h } });
    else if (format === "scroll") navigate({ to: "/wrapped/$handle/scroll", params: { handle: h } });
    else navigate({ to: "/wrapped/$handle/recap", params: { handle: h } });
  };

  return (
    <div className="grain @container relative isolate flex min-h-dvh flex-col overflow-hidden" {...moodProps("paper")}>
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between border-b border-[var(--rule)] px-5 py-4 sm:px-8 sm:py-5">
        <div className="flex items-center gap-3">
          <a href="https://teal.fm" className="rounded-full border border-[var(--ink)] px-3 py-1 text-sm font-bold transition-colors hover:bg-[var(--ink)] hover:text-[var(--bg)]">
            teal.fm
          </a>
          <span className="meta hidden text-xs uppercase tracking-[0.14em] opacity-65 sm:inline">
            issue {YEAR}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/global-wrapped/$year" params={{ year: String(YEAR) }} className="meta text-xs font-medium uppercase tracking-[0.1em] underline decoration-1 underline-offset-4 hover:opacity-70 sm:text-sm">
            global stats →
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-8 sm:px-8 sm:py-10">
        <div className="mb-4 flex items-center gap-3">
          <span className="meta text-xs uppercase tracking-[0.16em] text-[var(--pop)]">year in music</span>
          <span className="h-px flex-1 max-w-24 bg-[var(--rule)]" aria-hidden />
          <span className="font-hand text-[clamp(1.25rem,2.4vw,1.65rem)] leading-none text-[var(--ink)]/85">
            → tracked on atproto
          </span>
        </div>

        <h1 className="display text-[clamp(3.2rem,11.5vw,9rem)]">
          <Rise active as="span" className="block">
            your{" "}
            <span className="relative inline-block">
              <span className="condensed inline-block rounded-[0.08em] bg-[var(--pop)] px-[0.1em] text-[var(--bg)]">
                {YEAR}
              </span>
              <Pop active delay={0.45} tilt={-8} className="pointer-events-none absolute -right-[0.28em] -top-[0.22em]">
                <ZineAsterisk className="text-[0.55em] text-[var(--ink)]" />
              </Pop>
            </span>
          </Rise>
          <Rise active delay={0.1} as="span" className="block">
            in music.
          </Rise>
        </h1>

        <Rise active delay={0.22} className="mt-5 max-w-xl">
          <p className="text-[clamp(1.05rem,2vw,1.35rem)] font-normal leading-snug opacity-85">
            every play you logged to teal.fm, bound into liner notes for the year.
          </p>
        </Rise>

        <Rise active delay={0.32} className="mt-7 w-full max-w-2xl">
          <form onSubmit={submit} noValidate>
            <label htmlFor="handle" className="meta mb-2 block text-xs uppercase tracking-[0.14em] opacity-75">
              your bluesky handle
            </label>
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-[var(--ink)] bg-[var(--soft)] p-1.5 sm:flex-row sm:rounded-full">
              <div className="flex min-h-12 flex-1 items-center gap-1.5 rounded-xl bg-[var(--bg)] px-4 sm:rounded-full">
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
                className="min-h-12 rounded-xl bg-[var(--ink)] px-6 text-base font-semibold text-[var(--bg)] transition-colors hover:bg-[var(--pop)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:rounded-full"
              >
                play my year →
              </motion.button>
            </div>
            <p id="handle-error" role="alert" className="meta mt-2 min-h-5 pl-3 text-xs font-medium text-[var(--pop)]">
              {error}
            </p>

            <fieldset className="mt-2">
              <legend className="meta mb-2 text-xs uppercase tracking-[0.14em] opacity-75">format</legend>
              <div className="flex flex-wrap gap-2">
                {FORMATS.map((f) => (
                  <label
                    key={f.id}
                    className="cursor-pointer rounded-xl border border-[var(--rule)] bg-[var(--bg)] px-3.5 py-2 transition-colors hover:border-[var(--ink)] has-[:checked]:border-[var(--ink)] has-[:checked]:bg-[var(--ink)] has-[:checked]:text-[var(--bg)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ink)]"
                  >
                    <input type="radio" name="format" value={f.id} checked={format === f.id} onChange={() => setFormat(f.id)} className="sr-only" />
                    <span className="block text-sm font-semibold leading-tight">{f.label}</span>
                    <span className="meta block text-[11px] opacity-75">{f.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </form>
        </Rise>
      </main>

      <footer className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between border-t border-[var(--rule)] px-5 py-3.5 sm:px-8">
        <span className="meta text-xs opacity-65">fm.teal.feed.play · open scrobbling</span>
        <span className="meta text-xs opacity-65">01—{YEAR}</span>
      </footer>
    </div>
  );
}
