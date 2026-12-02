import {
  animate,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
} from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { bareMbid } from "./data";

/* ───────────────────────── palette + theme ───────────────────────── */

export const LIGHT_MOODS = {
  paper: { bg: "#f3efe6", ink: "#0c2220", pop: "#0b8a7e" },
  teal: { bg: "#0f9b8e", ink: "#041d1a", pop: "#f2e54b" },
  ink: { bg: "#0e201e", ink: "#f3efe6", pop: "#2dd4bf" },
  yellow: { bg: "#f2e54b", ink: "#121c1a", pop: "#0a7a70" },
  coral: { bg: "#e0563b", ink: "#1a0905", pop: "#f3efe6" },
} as const;

export const DARK_MOODS = {
  paper: { bg: "#0c1716", ink: "#efeae0", pop: "#2dd4bf" },
  teal: { bg: "#0b3b36", ink: "#e8f7f5", pop: "#38e0ce" },
  ink: { bg: "#060e0d", ink: "#f3efe6", pop: "#2dd4bf" },
  yellow: { bg: "#1e1c0c", ink: "#f5e969", pop: "#2dd4bf" },
  coral: { bg: "#2a120d", ink: "#f8d8d0", pop: "#ff7b61" },
} as const;

export type Mood = keyof typeof LIGHT_MOODS;

export function moodProps(mood: Mood) {
  return { "data-mood": mood } as const;
}

const THEME_KEY = "teal-wrapped-theme";
const THEME_EVENT = "teal-theme-change";

function readSystemDark(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function readEffectiveTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  return readSystemDark() ? "dark" : "light";
}

// apply persisted theme immediately on client boot
if (typeof window !== "undefined") {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") {
      document.documentElement.dataset.theme = saved;
    }
  } catch {
    // ignore storage access errors
  }
}

export function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(readEffectiveTheme);

  useEffect(() => {
    const sync = () => setTheme(readEffectiveTheme());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", sync);
    window.addEventListener(THEME_EVENT, sync);
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener(THEME_EVENT, sync);
    };
  }, []);

  const toggle = () => {
    const next = readEffectiveTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore storage access errors
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  };

  return { theme, isDark: theme === "dark", toggle };
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { isDark, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? "switch to light mode" : "switch to dark mode"}
      title={isDark ? "light mode" : "dark mode"}
      data-interactive
      className={`pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-current/40 transition-colors hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current ${className}`}
    >
      {isDark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

/* ───────────────────────── motion ───────────────────────── */

export const EASE = [0.22, 1, 0.36, 1] as const;

/** Rises into place when `active` flips on. Content stays visible when motion is reduced. */
export function Rise({
  active,
  delay = 0,
  y = 28,
  rotate = 0,
  scale = 1,
  className,
  style,
  children,
  as = "div",
}: {
  active: boolean;
  delay?: number;
  y?: number;
  rotate?: number;
  scale?: number;
  className?: string;
  style?: CSSProperties;
  children?: React.ReactNode;
  as?: "div" | "span" | "p" | "h1" | "h2" | "li";
}) {
  const reduce = useReducedMotion();
  const Comp = motion[as] as React.ComponentType<HTMLMotionProps<"div">>;
  if (reduce)
    return (
      <Comp className={className} style={style}>
        {children}
      </Comp>
    );
  return (
    <Comp
      className={className}
      style={style}
      initial={{ opacity: 0, y, rotate, scale }}
      animate={
        active
          ? { opacity: 1, y: 0, rotate: 0, scale: 1 }
          : { opacity: 0, y, rotate, scale }
      }
      transition={{ duration: 0.7, delay: active ? delay : 0, ease: EASE }}
    >
      {children}
    </Comp>
  );
}

/** Springy entrance for sleeves/stamps: settles cleanly at a slight angle. */
export function Pop({
  active,
  delay = 0,
  tilt = 0,
  className,
  style,
  children,
}: {
  active: boolean;
  delay?: number;
  tilt?: number;
  className?: string;
  style?: CSSProperties;
  children?: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      style={style}
      initial={reduce ? { rotate: tilt } : { opacity: 0, scale: 0.9, rotate: tilt - 8 }}
      animate={
        active || reduce
          ? { opacity: 1, scale: 1, rotate: tilt }
          : { opacity: 0, scale: 0.9, rotate: tilt - 8 }
      }
      transition={{
        type: "spring",
        stiffness: 260,
        damping: 20,
        delay: active ? delay : 0,
      }}
    >
      {children}
    </motion.div>
  );
}

/** Counts from 0 to `value` once `active` is set. */
export function CountUp({
  value,
  active,
  duration = 1.8,
  delay = 0,
  decimals = 0,
  className,
}: {
  value: number;
  active: boolean;
  duration?: number;
  delay?: number;
  decimals?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = (n: number) =>
    n.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = fmt(value);
      return;
    }
    if (!active) {
      el.textContent = fmt(0);
      return;
    }
    const controls = animate(0, value, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = fmt(v);
      },
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, value, reduce]);

  return (
    <span ref={ref} className={`tnum ${className ?? ""}`}>
      {fmt(reduce ? value : 0)}
    </span>
  );
}

/* ───────────────────────── zine marks ───────────────────────── */

/** Marauder Display asterisk ornament used as the zine mark across slides. */
export function ZineAsterisk({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`display pointer-events-none select-none leading-none ${className}`}
    >
      *
    </span>
  );
}

export function Disc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <circle cx="50" cy="50" r="50" fill="#111" />
      {[44, 38, 32, 26].map((r) => (
        <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#fff" strokeOpacity=".08" />
      ))}
      <circle cx="50" cy="50" r="17" fill="currentColor" />
      <circle cx="50" cy="50" r="2.5" fill="#111" />
    </svg>
  );
}

/* ───────────────────────── images ───────────────────────── */

const mbCache = new Map<string, Promise<string | null>>();

function lookupReleaseMbid(title: string, artist: string) {
  const key = `${artist}::${title}`;
  let hit = mbCache.get(key);
  if (!hit) {
    const q = encodeURIComponent(`recording:"${title}" AND artist:"${artist}"`);
    hit = fetch(`https://musicbrainz.org/ws/2/recording?query=${q}&fmt=json&limit=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j?.recordings?.[0]?.releases?.[0]?.id as string) ?? null)
      .catch(() => null);
    mbCache.set(key, hit);
  }
  return hit;
}

const caa = (id: string) => `https://coverartarchive.org/release/${id}/front-500`;

function initials(name: string) {
  return (
    name
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "♪"
  );
}

/** Album art from the Cover Art Archive, falling back to a MusicBrainz search, then to a printed placeholder. */
export function Cover({
  title,
  artist,
  releaseMbId,
  className = "",
  style,
}: {
  title: string;
  artist: string;
  releaseMbId?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [src, setSrc] = useState<string | null>(() => {
    const id = bareMbid(releaseMbId);
    return id ? caa(id) : null;
  });
  const [failed, setFailed] = useState(false);
  const [triedSearch, setTriedSearch] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const id = bareMbid(releaseMbId);
    setFailed(false);
    setTriedSearch(!id);
    if (id) {
      setSrc(caa(id));
    } else {
      setSrc(null);
      lookupReleaseMbid(title, artist).then((found) => {
        if (cancelled) return;
        if (found) setSrc(caa(found));
        else setFailed(true);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [releaseMbId, title, artist]);

  const onError = () => {
    if (!triedSearch) {
      setTriedSearch(true);
      lookupReleaseMbid(title, artist).then((found) => {
        if (found && caa(found) !== src) setSrc(caa(found));
        else setFailed(true);
      });
    } else setFailed(true);
  };

  if (failed || !src) {
    return (
      <div
        className={`@container relative grid place-items-center overflow-hidden bg-[var(--ink)] text-[var(--bg)] ${className}`}
        style={style}
        role="img"
        aria-label={`${title} by ${artist}`}
      >
        <Disc className="absolute w-[130%] -right-[45%] text-[var(--pop)] opacity-90" />
        <span className="display relative text-[30cqw] -translate-x-[18%] text-[var(--pop)]">
          {initials(title)}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${title} by ${artist}`}
      className={`object-cover bg-[var(--soft)] ${className}`}
      style={style}
      crossOrigin="anonymous"
      onError={onError}
      loading="eager"
      decoding="async"
    />
  );
}

export function ArtistPhoto({
  name,
  src,
  className = "",
  style,
}: {
  name: string;
  src?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div
        className={`@container grid place-items-center bg-[var(--soft)] text-[var(--ink)] border border-[var(--rule)] overflow-hidden ${className}`}
        style={style}
        role="img"
        aria-label={name}
      >
        <span className="display text-[34cqw]">{initials(name)}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={name}
      className={`object-cover bg-[var(--soft)] ${className}`}
      style={style}
      crossOrigin="anonymous"
      onError={() => setFailed(true)}
      decoding="async"
    />
  );
}

/* ───────────────────────── screens ───────────────────────── */

const LOADING_LINES = [
  "dusting off your records",
  "counting every single play",
  "rewinding the tape",
  "untangling the aux cord",
  "asking your repo nicely",
];

export function LoadingScreen({ label }: { label?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % LOADING_LINES.length), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <div
      className="grain relative min-h-dvh grid place-items-center px-6 overflow-hidden"
      {...moodProps("paper")}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-8">
        <div className="flex items-end gap-2 h-20" aria-hidden>
          {[0, 1, 2, 3, 4].map((b) => (
            <motion.span
              key={b}
              className="w-3 rounded-sm bg-[var(--pop)]"
              animate={{ height: ["20%", "100%", "35%", "80%", "20%"] }}
              transition={{ duration: 1.1, repeat: Infinity, delay: b * 0.12, ease: "easeInOut" }}
            />
          ))}
        </div>
        <p className="meta text-sm uppercase tracking-[0.12em] text-center">
          {label ?? LOADING_LINES[i]}…
        </p>
      </div>
    </div>
  );
}

export function ErrorScreen({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="grain relative isolate min-h-dvh grid place-items-center px-6 overflow-hidden" {...moodProps("coral")}>
      <div className="relative max-w-md border-t-2 border-[var(--ink)] pt-6">
        <div className="mb-4 flex items-center justify-between">
          <span className="meta text-xs uppercase tracking-[0.16em]">error log</span>
          <ZineAsterisk className="text-4xl" />
        </div>
        <p className="display text-6xl mb-5">{title}</p>
        <p className="text-lg font-medium mb-8">{message}</p>
        {children}
      </div>
    </div>
  );
}
