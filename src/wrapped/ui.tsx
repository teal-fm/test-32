import {
  animate,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
} from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import rujiFont from '../ruji-tegaki/bundle'
import { TegakiRenderer } from "tegaki/react";
import { bareMbid } from "./data";

/* ───────────────────────── palette + theme ───────────────────────── */

export const LIGHT_MOODS = {
  paper: { bg: "#fbf8f1", card: "#fffdf7", ink: "#221f1c", pop: "#149688", accent: "#f4b942" },
  teal: { bg: "#d9f2ee", card: "#d9f2ee", ink: "#112e2b", pop: "#0e8276", accent: "#f2a93b" },
  yellow: { bg: "#fdf0b5", card: "#fdf0b5", ink: "#261e0b", pop: "#c96b1f", accent: "#149688" },
  coral: { bg: "#fbdcd1", card: "#fbdcd1", ink: "#2d140c", pop: "#c84b2c", accent: "#e89b2d" },
  ink: { bg: "#16181c", card: "#16181c", ink: "#f5f1e6", pop: "#47decb", accent: "#f7c95c" },
} as const;

export const DARK_MOODS = {
  paper: { bg: "#111214", card: "#1a1c20", ink: "#f5f1e6", pop: "#3ad1be", accent: "#f7c95c" },
  teal: { bg: "#0f2422", card: "#122d2a", ink: "#eaf7f5", pop: "#47decb", accent: "#f7c95c" },
  yellow: { bg: "#201c0e", card: "#282311", ink: "#fcf2c5", pop: "#f7c95c", accent: "#47decb" },
  coral: { bg: "#261410", card: "#2f1813", ink: "#fce4dc", pop: "#ff8a6b", accent: "#f7c95c" },
  ink: { bg: "#0b0c0e", card: "#16191e", ink: "#f5f1e6", pop: "#47decb", accent: "#f7c95c" },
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
      className={`pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-current/45 transition-colors hover:border-current hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current ${className}`}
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
  y = 24,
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
      transition={{ duration: 0.65, delay: active ? delay : 0, ease: EASE }}
    >
      {children}
    </Comp>
  );
}

/** Springy entrance for taped stickers and cutouts. */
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
      initial={reduce ? { rotate: tilt } : { opacity: 0, scale: 0.9, rotate: tilt - 6 }}
      animate={
        active || reduce
          ? { opacity: 1, scale: 1, rotate: tilt }
          : { opacity: 0, scale: 0.9, rotate: tilt - 6 }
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

/* ───────────────────────── animated handwriting (tegaki) ───────────────────────── */

// Swap this import for a custom Ruji bundle exported from https://tegaki.ink/studio
const HAND_FONT_BUNDLE = rujiFont;

/** Lets parent transitions (e.g., 3D page flips) defer Tegaki DOM measurement until flat. */
export const MotionSettledContext = createContext(true);

/** Animated stroke-by-stroke handwriting powered by Tegaki, with reduced-motion fallback. */
export function Handwritten({
  children,
  active = true,
  speed = 4.8,
  delay = 0,
  className = "",
  style,
}: {
  children: string;
  active?: boolean;
  speed?: number;
  delay?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const reduce = useReducedMotion();
  const settled = useContext(MotionSettledContext);
  const canPlay = active && settled;
  const [ready, setReady] = useState(() => canPlay && delay <= 0);

  useEffect(() => {
    if (!canPlay) {
      setReady(false);
      return;
    }
    if (delay <= 0) {
      setReady(true);
      return;
    }
    const t = window.setTimeout(() => setReady(true), Math.round(delay * 1000));
    return () => clearTimeout(t);
  }, [canPlay, delay]);

  const time = useMemo(
    () => ({ mode: "uncontrolled" as const, speed, delay: 0, playing: true, loop: false }),
    [speed],
  );
  // normalize middle-dot/arrow glyphs for stroke rendering
  const text = children.replace(/·/g, "/").replace(/→/g, "->");

  if (reduce) {
    return (
      <span className={`font-hand inline-block whitespace-nowrap leading-none ${className}`} style={style}>
        {children}
      </span>
    );
  }

  if (!ready) {
    return (
      <span
        aria-hidden
        className={`font-hand invisible inline-block whitespace-nowrap leading-none ${className}`}
        style={style}
      >
        {children}
      </span>
    );
  }

  return (
    <TegakiRenderer
      as="span"
      font={HAND_FONT_BUNDLE}
      direction="ltr"
      time={time}
      reducedMotion="user"
      className={`inline-block whitespace-nowrap align-baseline leading-none ${className}`}
      style={{ color: "currentColor", whiteSpace: "nowrap", ...style }}
    >
      {text}
    </TegakiRenderer>
  );
}

/* ───────────────────────── sketchbook doodles + charts ───────────────────────── */

/** Shared SVG displacement filters & crayon hatch pattern mounted once at app root. */
export function SketchDefs() {
  return (
    <svg aria-hidden style={{ position: "fixed", width: 0, height: 0, overflow: "hidden", pointerEvents: "none" }}>
      <defs>
        <filter id="sketch-wobble" x="-6%" y="-6%" width="112%" height="112%">
          <feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="sketch-subtle" x="-6%" y="-6%" width="112%" height="112%">
          <feTurbulence type="fractalNoise" baseFrequency="0.042" numOctaves="2" seed="11" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.25" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="sketch-ink" x="-4%" y="-4%" width="108%" height="108%">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="2" seed="19" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="0.85" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <pattern id="crayon-hatch" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <path d="M-1 3.5 C4 2.2, 11 4.8, 19 3.1" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M-1 8.2 C5 9.6, 12 7.1, 19 8.7" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M-1 13.4 C4 12.1, 13 14.9, 19 13.2" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M2 17.2 C7 16.3, 12 18.1, 17 16.9" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="1.0" strokeLinecap="round" />
        </pattern>
      </defs>
    </svg>
  );
}

export function SketchUnderline({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 20" fill="none" preserveAspectRatio="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <path
          d="M4 13 C58 5, 118 16, 178 8 C202 5, 222 11, 236 9"
          stroke="currentColor"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12 16 C74 11, 142 18, 228 13"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.55"
        />
      </g>
    </svg>
  );
}

export function SketchCircle({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <path
          d="M62 12 C94 11, 110 34, 108 62 C106 92, 82 108, 54 107 C24 106, 10 83, 13 55 C16 26, 40 12, 68 15 C86 17, 101 28, 104 42"
          stroke="currentColor"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M32 22 C54 10, 92 14, 104 48 C113 76, 94 103, 60 105"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.45"
        />
      </g>
    </svg>
  );
}

export function SketchSparkle({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <path
          d="M24 4 C25 16, 28 21, 43 24 C29 26, 25 30, 24 44 C22 31, 19 26, 5 24 C18 21, 22 17, 24 4 Z"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M24 11 C25 19, 27 22, 36 24 C27 25, 25 28, 24 37 C23 28, 21 25, 12 24 C21 22, 23 19, 24 11 Z"
          fill="currentColor"
          fillOpacity="0.16"
        />
      </g>
    </svg>
  );
}

export function SketchRays({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 36" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <path d="M18 30 L10 12" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M44 26 L40 6" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M72 25 L73 4" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M100 26 L105 7" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M124 31 L133 15" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function SketchDivider({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 12" fill="none" preserveAspectRatio="none" className={`pointer-events-none h-3 w-full ${className}`} aria-hidden>
      <path
        filter="url(#sketch-subtle)"
        d="M2 6 C72 2, 134 10, 204 5 C272 1, 336 9, 398 5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchFlower({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <path
          d="M28 19 C23 8, 33 7, 29 19 C40 12, 46 21, 34 25 C46 29, 41 40, 31 32 C34 45, 22 45, 25 32 C15 40, 9 30, 21 26 C9 21, 15 11, 28 19 Z"
          fill="currentColor"
          fillOpacity="0.18"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="28" cy="27" r="4.2" fill="currentColor" />
      </g>
    </svg>
  );
}

export function SketchNote({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 52 52" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <path d="M18 37 V13 L42 9 V33" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M18 19 L42 15" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="13.5" cy="38" rx="6" ry="4.5" transform="rotate(-18 13.5 38)" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="2.6" />
        <ellipse cx="37.5" cy="34" rx="6" ry="4.5" transform="rotate(-18 37.5 34)" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="2.6" />
      </g>
    </svg>
  );
}

export function SketchWave({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 24" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <path
        filter="url(#sketch-subtle)"
        d="M3 13 C15 4, 26 21, 39 12 C51 4, 62 20, 75 11 C88 3, 98 20, 111 11 C122 4, 130 16, 137 11"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchCassette({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 44" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="5" width="56" height="34" rx="5" fill="currentColor" fillOpacity="0.16" strokeWidth="2.6" />
        <rect x="11" y="11" width="42" height="15" rx="2.5" strokeWidth="2" />
        <circle cx="22" cy="18.5" r="3.5" strokeWidth="2.2" />
        <circle cx="42" cy="18.5" r="3.5" strokeWidth="2.2" />
        <path d="M26 18.5 H38" strokeWidth="1.8" />
        <path d="M15 39 L19 31 H45 L49 39" strokeWidth="2.2" />
      </g>
    </svg>
  );
}

export function SketchHeadphones({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 31 C10 17, 18 10, 28 10 C38 10, 46 17, 46 31" strokeWidth="3.2" />
        <rect x="7" y="29" width="8.5" height="16" rx="4" fill="currentColor" fillOpacity="0.18" strokeWidth="2.6" />
        <rect x="40.5" y="29" width="8.5" height="16" rx="4" fill="currentColor" fillOpacity="0.18" strokeWidth="2.6" />
      </g>
    </svg>
  );
}

export function SketchSun({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="28" cy="28" r="10.5" fill="currentColor" fillOpacity="0.18" strokeWidth="2.6" />
        <path d="M28 6 V12 M28 44 V50 M6 28 H12 M44 28 H50 M12.5 12.5 L17 17 M39 39 L43.5 43.5 M43.5 12.5 L39 17 M17 39 L12.5 43.5" strokeWidth="2.6" />
      </g>
    </svg>
  );
}

export function SketchMoon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M36 10 C23 11, 14 21, 15 33 C16 43, 25 48, 35 46 C27 42, 24 33, 27 24 C29 17, 33 13, 36 10 Z"
          fill="currentColor"
          fillOpacity="0.18"
          strokeWidth="2.6"
        />
        <path d="M42 15 V21 M39 18 H45" strokeWidth="2.2" />
        <circle cx="44" cy="31" r="1.6" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

export function SketchCrown({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 44" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M8 33 L6 13 L19 23 L28 9 L37 23 L50 13 L48 33 Z"
          fill="currentColor"
          fillOpacity="0.18"
          strokeWidth="2.6"
        />
        <path d="M9 38 H47" strokeWidth="2.8" />
        <circle cx="28" cy="7" r="2" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

export function SketchFire({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 56" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M25 6 C29 15, 38 20, 38 32 C38 42, 31 49, 23 49 C14 49, 9 41, 10 31 C11 23, 16 19, 17 13 C20 16, 22 19, 23 22 C24 16, 24 10, 25 6 Z"
          fill="currentColor"
          fillOpacity="0.18"
          strokeWidth="2.6"
        />
        <path d="M22 44 C18 43, 17 38, 19 34 C21 30, 25 29, 25 24 C28 28, 30 33, 29 38 C28 42, 25 44, 22 44 Z" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function SketchHeart({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 52 48" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <path
        filter="url(#sketch-subtle)"
        d="M26 42 C16 34, 6 26, 7 16 C8 9, 15 6, 21 9 C24 10.5, 25.5 13, 26 15 C26.5 13, 28 10.5, 31 9 C37 6, 44 9, 45 16 C46 26, 36 34, 26 42 Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchRainbow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 68 44" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 31 C12 16, 22 8, 34 8 C46 8, 56 16, 56 31" strokeWidth="2.8" />
        <path d="M18 31 C18 20, 25 14, 34 14 C43 14, 50 20, 50 31" strokeWidth="2.4" opacity="0.75" />
        <path d="M24 31 C24 24, 28 20, 34 20 C40 20, 44 24, 44 31" strokeWidth="2.2" opacity="0.55" />
        <path d="M6 34 C5 30, 9 28, 12 30 C14 27, 19 28, 20 31 C22 31, 23 34, 21 36 H8 C6 36, 6 35, 6 34 Z" fill="currentColor" fillOpacity="0.16" strokeWidth="2" />
        <path d="M46 34 C45 30, 49 28, 52 30 C54 27, 59 28, 60 31 C62 31, 63 34, 61 36 H48 C46 36, 46 35, 46 34 Z" fill="currentColor" fillOpacity="0.16" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function SketchClock({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 54 56" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M23 6 H31 M27 6 V11 M41 13 L45 9" strokeWidth="2.6" />
        <circle cx="27" cy="31" r="19" fill="currentColor" fillOpacity="0.16" strokeWidth="2.6" />
        <path d="M27 20 V31 L35 35" strokeWidth="2.8" />
      </g>
    </svg>
  );
}

export function SketchGlobe({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 56 56" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="28" cy="28" r="20" fill="currentColor" fillOpacity="0.16" strokeWidth="2.6" />
        <ellipse cx="28" cy="28" rx="9" ry="20" strokeWidth="2.2" />
        <path d="M9 23 H47 M9 33 H47" strokeWidth="2.2" />
      </g>
    </svg>
  );
}

export type TapeVariant = "yellow" | "teal" | "coral" | "striped" | "dotted";

const TAPE_FILL: Record<TapeVariant, string> = {
  yellow: "var(--accent)",
  teal: "var(--pop)",
  coral: "#ef8367",
  striped: "var(--accent)",
  dotted: "var(--pop)",
};

/** Torn-edge washi tape strip for polaroids and cutout cards. */
export function TapeStrip({ className = "", variant = "yellow" }: { className?: string; variant?: TapeVariant }) {
  return (
    <svg viewBox="0 0 88 26" fill="none" className={`pointer-events-none h-5 w-16 ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <path
          d="M5 3 L1 7 L4 12 L1 17 L5 22 L83 21 L87 16 L84 11 L87 6 L83 2 Z"
          fill={TAPE_FILL[variant]}
          fillOpacity={variant === "striped" || variant === "dotted" ? 0.48 : 0.65}
          stroke="var(--ink)"
          strokeOpacity="0.45"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {variant === "striped" && (
          <g stroke="var(--ink)" strokeOpacity="0.28" strokeWidth="2.1" strokeLinecap="round">
            <path d="M13 20 L21 4 M27 20 L35 4 M41 20 L49 4 M55 20 L63 4 M69 20 L77 4" />
          </g>
        )}
        {variant === "dotted" && (
          <g fill="var(--ink)" fillOpacity="0.28">
            <circle cx="16" cy="9" r="1.8" />
            <circle cx="29" cy="16" r="1.8" />
            <circle cx="42" cy="9" r="1.8" />
            <circle cx="55" cy="16" r="1.8" />
            <circle cx="68" cy="9" r="1.8" />
            <circle cx="77" cy="15" r="1.5" />
          </g>
        )}
        {variant !== "striped" && variant !== "dotted" && (
          <path d="M14 9 L36 8 M54 15 L74 14" stroke="var(--ink)" strokeOpacity="0.2" strokeWidth="1.2" strokeLinecap="round" />
        )}
      </g>
    </svg>
  );
}

/** Humanized chisel-tip highlighter swipe behind hero words. */
export function SketchHighlight({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 46"
      fill="none"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute -left-[0.12em] top-[0.04em] h-[0.98em] w-[calc(100%+0.24em)] ${className}`}
      aria-hidden
    >
      <g filter="url(#sketch-wobble)">
        <path
          d="M12 6 C64 3, 148 7, 214 4 L206 41 C146 43, 68 39, 5 43 Z"
          fill="currentColor"
          fillOpacity="0.34"
        />
        <path
          d="M16 11 C72 8, 152 12, 211 9 L205 36 C142 39, 70 35, 11 38 Z"
          fill="currentColor"
          fillOpacity="0.24"
        />
        {/* slight ink pooling at chisel entry & lift */}
        <path d="M12 6 L5 43" stroke="currentColor" strokeOpacity="0.35" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M214 4 L206 41" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Loopy hand-drawn margin arrow for pointing out notes and stats. */
export function SketchArrow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 72 48" fill="none" className={`pointer-events-none ${className}`} aria-hidden>
      <g filter="url(#sketch-subtle)" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 10 C18 6, 33 13, 30 22 C28 28, 20 26, 23 19 C26 12, 46 21, 62 34" strokeWidth="2.4" />
        <path d="M53 36 L64 36 L60 25" strokeWidth="2.4" />
      </g>
    </svg>
  );
}

/** Imperfect rubber-stamp badge for zine issue/edition marks. */
export function SketchStamp({ children, className = "" }: { children: string; className?: string }) {
  return (
    <span
      className={`meta inline-block -rotate-2 rounded-md border-2 border-dashed border-current/55 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.16em] opacity-80 ${className}`}
    >
      {children}
    </span>
  );
}

/** Small ink label that floats over a chart; x/y are percentages of the chart box. */
function ChartTip({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  return (
    <span
      role="status"
      className="meta pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[calc(100%+6px)] whitespace-nowrap rounded-md border-2 border-[var(--ink)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink)] shadow-[2px_2px_0_var(--shadow)]"
      style={{ left: `clamp(2.5rem, ${x}%, calc(100% - 2.5rem))`, top: `${y}%` }}
    >
      {children}
    </span>
  );
}

/** Hand-drawn bar chart with sketchy outlines, crayon hatch on peak bar, and wobbly baseline. Pass `labels` for a hover/tap readout per bar. */
export function SketchBarChart({
  values,
  labels,
  highlightIndex,
  active = true,
  ariaLabel,
  className = "h-28 w-full",
  barColor = "currentColor",
  highlightColor = "var(--pop)",
  delay = 0,
}: {
  values: number[];
  labels?: string[];
  highlightIndex?: number;
  active?: boolean;
  ariaLabel: string;
  className?: string;
  barColor?: string;
  highlightColor?: string;
  delay?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  const n = Math.max(1, values.length);
  const W = 280;
  const H = 100;
  const gap = Math.min(4, W / (n * 5));
  const bw = (W - gap * (n - 1) - 8) / n;
  const baseY = 93;
  const maxH = 84;
  const bars = values.map((v, i) => {
    const h = Math.max(0.04, v / max) * maxH;
    return { x: 4 + i * (bw + gap), y: baseY - h, h };
  });
  const tip = hover !== null && labels?.[hover] ? { ...bars[hover], label: labels[hover] } : null;

  return (
    <div className={`relative ${className}`} onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-full w-full overflow-visible" role="img" aria-label={ariaLabel}>
        <g filter="url(#sketch-subtle)">
          {bars.map(({ x, y, h }, i) => {
            const isPeak = i === highlightIndex;
            const fill = isPeak ? highlightColor : barColor;
            const lit = hover === i;
            return (
              <g key={i}>
                <motion.rect
                  x={x}
                  width={Math.max(2, bw)}
                  rx={Math.min(3, bw / 3)}
                  fill={fill}
                  fillOpacity={lit ? 1 : isPeak ? 0.92 : hover !== null ? 0.45 : 0.72}
                  stroke="var(--ink)"
                  strokeOpacity={0.6}
                  strokeWidth="1.15"
                  initial={{ y: baseY, height: 0 }}
                  animate={active ? { y, height: h } : { y: baseY, height: 0 }}
                  transition={{ duration: 0.65, delay: delay + i * 0.022, ease: EASE }}
                  style={{ transition: "fill-opacity 120ms" }}
                />
                <motion.rect
                  x={x}
                  width={Math.max(2, bw)}
                  rx={Math.min(3, bw / 3)}
                  fill="url(#crayon-hatch)"
                  opacity={isPeak ? 1 : 0.55}
                  initial={{ y: baseY, height: 0 }}
                  animate={active ? { y, height: h } : { y: baseY, height: 0 }}
                  transition={{ duration: 0.65, delay: delay + i * 0.022, ease: EASE }}
                />
              </g>
            );
          })}
          <path
            d={`M2 ${baseY + 2} C75 ${baseY + 0.5}, 185 ${baseY + 3.5}, ${W - 2} ${baseY + 1.5}`}
            stroke="var(--ink)"
            strokeOpacity="0.6"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
        {labels &&
          bars.map(({ x }, i) => (
            <rect
              key={i}
              x={x - gap / 2}
              y={0}
              width={bw + gap}
              height={H}
              fill="transparent"
              onPointerEnter={() => setHover(i)}
              onPointerDown={() => setHover(i)}
            />
          ))}
      </svg>
      {tip && (
        <ChartTip x={((tip.x + bw / 2) / W) * 100} y={(tip.y / H) * 100}>
          {tip.label}
        </ChartTip>
      )}
    </div>
  );
}

/** Hand-drawn horizontal segmented bar with sketchy ink border and crayon hatch. Segments with a `label` get a hover/tap readout. */
export function SketchMeter({
  segments,
  active = true,
  ariaLabel,
  className = "h-7 w-full",
}: {
  segments: Array<{ pct: number; color: string; label?: string }>;
  active?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 400;
  const H = 28;
  const innerW = W - 6;
  let cursor = 3;
  const spans = segments.map((seg) => {
    const w = Math.max(0, (seg.pct / 100) * innerW);
    const x = cursor;
    cursor += w;
    return { ...seg, x, w };
  });
  const tip = hover !== null && spans[hover]?.label ? spans[hover] : null;

  return (
    <div className={`relative ${className}`} onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-full w-full" role={ariaLabel ? "img" : undefined} aria-label={ariaLabel} aria-hidden={!ariaLabel}>
        <g filter="url(#sketch-subtle)">
          <rect x="3" y="3" width={innerW} height={H - 6} rx="8" fill="var(--soft)" />
          {spans.map(({ x, w, color }, i) => (
            <g key={i} opacity={hover !== null && hover !== i ? 0.6 : 1} style={{ transition: "opacity 120ms" }}>
              <motion.rect
                x={x}
                y="3"
                height={H - 6}
                fill={color}
                initial={{ width: 0 }}
                animate={{ width: active ? w : 0 }}
                transition={{ duration: 0.9, delay: 0.55 + i * 0.2, ease: EASE }}
              />
              <motion.rect
                x={x}
                y="3"
                height={H - 6}
                fill="url(#crayon-hatch)"
                initial={{ width: 0 }}
                animate={{ width: active ? w : 0 }}
                transition={{ duration: 0.9, delay: 0.55 + i * 0.2, ease: EASE }}
              />
            </g>
          ))}
          <rect x="3" y="3" width={innerW} height={H - 6} rx="8" fill="none" stroke="var(--ink)" strokeWidth="2.2" />
        </g>
        {spans.map(({ x, w, label }, i) =>
          label ? <rect key={i} x={x} y={0} width={w} height={H} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} /> : null,
        )}
      </svg>
      {tip && (
        <ChartTip x={((tip.x + tip.w / 2) / W) * 100} y={0}>
          {tip.label}
        </ChartTip>
      )}
    </div>
  );
}

export function Disc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g filter="url(#sketch-subtle)">
        <circle cx="50" cy="50" r="48" fill="#18181b" stroke="var(--ink)" strokeWidth="2" />
        <path d="M12 46 A39 39 0 0 1 54 11" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M18 52 A32 32 0 0 1 48 18" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M84 55 A35 35 0 0 1 52 85" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="50" cy="50" r="17" fill="currentColor" stroke="#18181b" strokeWidth="1.5" />
        <circle cx="50" cy="50" r="3" fill="#18181b" />
      </g>
    </svg>
  );
}

/* ───────────────────────── images ───────────────────────── */

// v2: iTunes fallback added, so misses cached by v1 get another try.
const COVER_CACHE_KEY = "teal-cover-cache-v2";
const COVER_HIT_TTL = 30 * 24 * 60 * 60 * 1000;
const COVER_MISS_TTL = 24 * 60 * 60 * 1000;
const COVER_CACHE_MAX = 300;

interface StoredCoverEntry {
  url: string | null;
  ts: number;
}

const mbCache = new Map<string, Promise<string[]>>();
const rgCache = new Map<string, Promise<string | null>>();
const itunesCache = new Map<string, Promise<string[]>>();
const probeCache = new Map<string, Promise<boolean>>();
const resolvedCoverSync = new Map<string, string | null>();
const resolvedCoverPromises = new Map<string, Promise<string | null>>();
const storedCoverEntries = new Map<string, StoredCoverEntry>();

if (typeof window !== "undefined") {
  try {
    const raw = localStorage.getItem(COVER_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, StoredCoverEntry>;
      const now = Date.now();
      for (const [k, entry] of Object.entries(parsed)) {
        if (!entry || typeof entry.ts !== "number") continue;
        const ttl = entry.url ? COVER_HIT_TTL : COVER_MISS_TTL;
        if (now - entry.ts < ttl) {
          storedCoverEntries.set(k, entry);
          resolvedCoverSync.set(k, entry.url ?? null);
        }
      }
    }
  } catch {
    // ignore storage read errors
  }
}

function saveCoverCache(key: string, url: string | null) {
  resolvedCoverSync.set(key, url);
  if (typeof window === "undefined") return;
  try {
    storedCoverEntries.delete(key);
    storedCoverEntries.set(key, { url, ts: Date.now() });
    while (storedCoverEntries.size > COVER_CACHE_MAX) {
      const oldest = storedCoverEntries.keys().next().value;
      if (oldest === undefined) break;
      storedCoverEntries.delete(oldest);
    }
    localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(Object.fromEntries(storedCoverEntries)));
  } catch {
    // ignore quota or privacy mode errors
  }
}

let mbChain: Promise<unknown> = Promise.resolve();
let lastMbAt = 0;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function mbFetch(url: string): Promise<Response> {
  const run = async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastMbAt));
    if (wait > 0) await sleep(wait);
    lastMbAt = Date.now();
    let res = await fetch(url);
    if (res.status === 503 || res.status === 429) {
      await sleep(1500);
      lastMbAt = Date.now();
      res = await fetch(url);
    }
    return res;
  };
  const next = mbChain.then(run, run);
  mbChain = next.catch(() => undefined);
  return next;
}

function probeImage(url: string): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  let hit = probeCache.get(url);
  if (!hit) {
    hit = new Promise<boolean>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
    probeCache.set(url, hit);
  }
  return hit;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const escMb = (s: string) => s.replace(/[\\"]/g, "\\$&");

interface MbRelease {
  id?: string;
  title?: string;
  status?: string;
  "artist-credit"?: Array<{ name?: string }>;
  "release-group"?: {
    id?: string;
    "primary-type"?: string;
    "secondary-types"?: string[];
  };
}

function scoreRelease(r: MbRelease, releaseName?: string): number {
  let score = 0;
  const rn = releaseName ? norm(releaseName) : "";
  const rt = r.title ? norm(r.title) : "";
  if (rn && rt) {
    if (rt === rn) score += 100;
    else if (rt.includes(rn) || rn.includes(rt)) score += 40;
  }
  if (r.status === "Official") score += 30;
  const primary = r["release-group"]?.["primary-type"];
  if (primary === "Album") score += 25;
  else if (primary === "EP") score += 15;
  else if (primary === "Single") score += 10;

  const secondary = r["release-group"]?.["secondary-types"] ?? [];
  const lowerName = releaseName?.toLowerCase() ?? "";
  if (secondary.some((t) => ["Compilation", "Live", "Remix", "DJ-mix"].includes(t) && !lowerName.includes(t.toLowerCase()))) {
    score -= 60;
  }
  if ((r["artist-credit"] ?? []).some((c) => c.name?.toLowerCase() === "various artists")) {
    score -= 50;
  }
  return score;
}

const caa = (id: string) => `https://coverartarchive.org/release/${id}/front-500`;
const caaRg = (id: string) => `https://coverartarchive.org/release-group/${id}/front-500`;

function lookupReleaseGroupUrl(releaseMbId: string): Promise<string | null> {
  const id = bareMbid(releaseMbId);
  if (!id) return Promise.resolve(null);
  let hit = rgCache.get(id);
  if (!hit) {
    hit = mbFetch(`https://musicbrainz.org/ws/2/release/${encodeURIComponent(id)}?inc=release-groups&fmt=json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((j) => {
        const rgId = (j as { "release-group"?: { id?: string } } | null)?.["release-group"]?.id;
        return rgId ? caaRg(rgId) : null;
      })
      .catch(() => null);
    rgCache.set(id, hit);
  }
  return hit;
}

function collectCoverUrls(releases: MbRelease[], releaseName?: string): string[] {
  const sorted = [...releases].sort((a, b) => scoreRelease(b, releaseName) - scoreRelease(a, releaseName));
  const seen = new Set<string>();
  const urls: string[] = [];
  const add = (u: string) => {
    if (!seen.has(u)) {
      seen.add(u);
      urls.push(u);
    }
  };
  for (const r of sorted) {
    if (r.id) add(caa(r.id));
    if (r["release-group"]?.id) add(caaRg(r["release-group"].id));
  }
  return urls;
}

export function lookupCoverUrls(title: string, artist: string, releaseName?: string): Promise<string[]> {
  const key = `${artist}::${title}::${releaseName ?? ""}`;
  let hit = mbCache.get(key);
  if (!hit) {
    hit = (async () => {
      try {
        if (releaseName?.trim()) {
          const rq = encodeURIComponent(`release:"${escMb(releaseName)}" AND artist:"${escMb(artist)}"`);
          const res = await mbFetch(`https://musicbrainz.org/ws/2/release?query=${rq}&fmt=json&limit=8`);
          if (res.ok) {
            const j = (await res.json()) as { releases?: MbRelease[] };
            const urls = collectCoverUrls(j.releases ?? [], releaseName);
            if (urls.length > 0) return urls;
          }
        }
        const tq = encodeURIComponent(`recording:"${escMb(title)}" AND artist:"${escMb(artist)}"`);
        const res = await mbFetch(`https://musicbrainz.org/ws/2/recording?query=${tq}&fmt=json&limit=5`);
        if (!res.ok) return [];
        const j = (await res.json()) as { recordings?: Array<{ releases?: MbRelease[] }> };
        const releases = (j.recordings ?? []).flatMap((rec) => rec.releases ?? []);
        return collectCoverUrls(releases, releaseName);
      } catch {
        return [];
      }
    })();
    mbCache.set(key, hit);
  }
  return hit;
}

interface ItunesResult {
  artistName?: string;
  trackName?: string;
  collectionName?: string;
  artworkUrl100?: string;
}

/** "EQ, umru & Milkfish" → "EQ": iTunes lists collaborators differently, so match on the lead artist. */
const leadArtist = (artist: string) => artist.split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\bwith\b)\s*/i)[0] || artist;
/** Drops "(feat. …)", "[Remix]" and " - Single"-style suffixes for looser title matching. */
const bareTitle = (s: string) => norm(s.replace(/\s*[([].*?[)\]]/g, "").replace(/\s+-\s+(single|ep)$/i, ""));

function itunesSearch(term: string, entity: "song" | "album"): Promise<ItunesResult[]> {
  const url = `https://itunes.apple.com/search?media=music&entity=${entity}&limit=10&term=${encodeURIComponent(term)}`;
  return fetch(url)
    .then((res) => (res.ok ? res.json() : { results: [] }))
    .then((j: { results?: ItunesResult[] }) => j.results ?? [])
    .catch(() => []);
}

/** Album art from the iTunes Search API (CORS-enabled, no key), best match first. */
function lookupItunesCovers(title: string, artist: string, releaseName?: string): Promise<string[]> {
  const key = `${artist}::${title}::${releaseName ?? ""}`;
  let hit = itunesCache.get(key);
  if (!hit) {
    hit = (async () => {
      const lead = norm(leadArtist(artist));
      if (!lead) return [];
      const t = norm(title);
      const tb = bareTitle(title);
      const rn = releaseName ? norm(releaseName) : "";
      const rb = releaseName ? bareTitle(releaseName) : "";

      const score = (r: ItunesResult, byAlbum: boolean) => {
        const a = norm(r.artistName ?? "");
        if (!r.artworkUrl100 || !a || (a !== lead && norm(leadArtist(r.artistName ?? "")) !== lead)) return -1;
        const c = norm(r.collectionName ?? "");
        const cb = bareTitle(r.collectionName ?? "");
        let s = 0;
        if (byAlbum) {
          if (rn && c === rn) s += 100;
          else if (rb && cb === rb) s += 70;
          else return -1;
        } else {
          const n = norm(r.trackName ?? "");
          if (n === t) s += 100;
          else if (bareTitle(r.trackName ?? "") === tb && tb) s += 60;
          else return -1;
          if (rn && c === rn) s += 40;
          else if (rb && cb === rb) s += 25;
        }
        return s;
      };

      const ranked: Array<[number, string]> = [];
      const collect = (results: ItunesResult[], byAlbum: boolean) => {
        for (const r of results) {
          const s = score(r, byAlbum);
          if (s >= 0) ranked.push([s, r.artworkUrl100!.replace(/\/\d+x\d+bb\./, "/600x600bb.")]);
        }
      };

      collect(await itunesSearch(`${leadArtist(artist)} ${title}`, "song"), false);
      // iTunes search chokes on long remix/feature titles; retry without the bracketed part.
      const shortTitle = title.replace(/\s*[([].*?[)\]]/g, "").trim();
      if (ranked.length === 0 && shortTitle && shortTitle !== title.trim()) {
        collect(await itunesSearch(`${leadArtist(artist)} ${shortTitle}`, "song"), false);
      }
      if (ranked.length === 0 && releaseName?.trim()) {
        collect(await itunesSearch(`${leadArtist(artist)} ${releaseName}`, "album"), true);
      }
      ranked.sort((x, y) => y[0] - x[0]);
      return [...new Set(ranked.map(([, u]) => u))];
    })();
    itunesCache.set(key, hit);
  }
  return hit;
}

function coverKey(title: string, artist: string, releaseMbId?: string, releaseName?: string) {
  return `${artist}::${title}::${bareMbid(releaseMbId) ?? ""}::${releaseName ?? ""}`;
}

export function resolveCover(track: {
  title: string;
  artist: string;
  releaseMbId?: string;
  releaseName?: string;
}): Promise<string | null> {
  const key = coverKey(track.title, track.artist, track.releaseMbId, track.releaseName);
  if (resolvedCoverSync.has(key)) return Promise.resolve(resolvedCoverSync.get(key) ?? null);
  let hit = resolvedCoverPromises.get(key);
  if (!hit) {
    hit = (async () => {
      const tried = new Set<string>();
      const tryUrl = async (url: string | null) => {
        if (!url || tried.has(url)) return null;
        tried.add(url);
        return (await probeImage(url)) ? url : null;
      };

      const id = bareMbid(track.releaseMbId);
      if (id) {
        const direct = await tryUrl(caa(id));
        if (direct) {
          saveCoverCache(key, direct);
          return direct;
        }
        const rg = await tryUrl(await lookupReleaseGroupUrl(id));
        if (rg) {
          saveCoverCache(key, rg);
          return rg;
        }
      }

      // iTunes matches on artist + title in one request; MusicBrainz search is
      // slower (rate limited to 1/s) and fuzzier, so it goes last.
      for (const u of await lookupItunesCovers(track.title, track.artist, track.releaseName)) {
        const ok = await tryUrl(u);
        if (ok) {
          saveCoverCache(key, ok);
          return ok;
        }
      }

      const candidates = await lookupCoverUrls(track.title, track.artist, track.releaseName);
      for (const u of candidates) {
        const ok = await tryUrl(u);
        if (ok) {
          saveCoverCache(key, ok);
          return ok;
        }
      }

      saveCoverCache(key, null);
      return null;
    })();
    resolvedCoverPromises.set(key, hit);
  }
  return hit;
}

export function prefetchCovers(
  tracks: Array<{ title: string; artist: string; release_mb_id?: string; release_name?: string }>,
): void {
  if (typeof window === "undefined") return;
  for (const t of tracks) {
    void resolveCover({
      title: t.title,
      artist: t.artist,
      releaseMbId: t.release_mb_id,
      releaseName: t.release_name,
    });
  }
}

export function useResolvedCover(
  title?: string,
  artist?: string,
  releaseMbId?: string,
  releaseName?: string,
): { src: string | null; loading: boolean } {
  const key = title && artist ? coverKey(title, artist, releaseMbId, releaseName) : "";
  const optimistic = bareMbid(releaseMbId) ? caa(bareMbid(releaseMbId)!) : null;
  const [state, setState] = useState<{ key: string; src: string | null; loading: boolean }>(() => {
    if (!key) return { key: "", src: null, loading: false };
    if (resolvedCoverSync.has(key)) return { key, src: resolvedCoverSync.get(key) ?? null, loading: false };
    return { key, src: optimistic, loading: true };
  });

  useEffect(() => {
    if (!title || !artist || !key) {
      setState({ key: "", src: null, loading: false });
      return;
    }
    if (resolvedCoverSync.has(key)) {
      setState({ key, src: resolvedCoverSync.get(key) ?? null, loading: false });
      return;
    }
    let cancelled = false;
    setState({ key, src: optimistic, loading: true });
    resolveCover({ title, artist, releaseMbId, releaseName }).then((url) => {
      if (!cancelled) setState({ key, src: url, loading: false });
    });
    return () => {
      cancelled = true;
    };
  }, [key, title, artist, releaseMbId, releaseName, optimistic]);

  return state.key === key ? { src: state.src, loading: state.loading } : { src: optimistic, loading: !!key };
}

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

/** Album art from Cover Art Archive, falling back to release-group, iTunes, MusicBrainz search, and a printed placeholder. */
export function Cover({
  title,
  artist,
  releaseMbId,
  releaseName,
  className = "",
  style,
}: {
  title: string;
  artist: string;
  releaseMbId?: string;
  releaseName?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const { src, loading } = useResolvedCover(title, artist, releaseMbId, releaseName);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const unusable = !src || src === brokenSrc;

  if (unusable && loading) {
    return (
      <div
        className={`bg-[var(--soft)] ${className}`}
        style={style}
        aria-label={`${title} by ${artist}`}
      />
    );
  }

  if (unusable) {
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
      onError={() => setBrokenSrc(src)}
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
  "pulling up your year",
  "counting all your plays",
  "lining up your top artists",
  "almost there",
];

export function LoadingScreen({ label }: { label?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % LOADING_LINES.length), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <div
      className="ruled grain relative min-h-dvh grid place-items-center px-6 overflow-hidden"
      {...moodProps("paper")}
      role="status"
      aria-live="polite"
    >
      <div className="cutout relative flex flex-col items-center gap-6 px-8 py-8">
        <TapeStrip className="absolute -top-2.5 left-1/2 -translate-x-1/2 -rotate-2" />
        <div className="flex items-end gap-2 h-16" aria-hidden>
          {[0, 1, 2, 3, 4].map((b) => (
            <motion.span
              key={b}
              className="w-3 rounded-sm bg-[var(--pop)] border border-[var(--ink)]/40"
              animate={{ height: ["20%", "100%", "35%", "80%", "20%"] }}
              transition={{ duration: 1.1, repeat: Infinity, delay: b * 0.12, ease: "easeInOut" }}
            />
          ))}
        </div>
        <p className="font-hand text-2xl leading-none text-center">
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
    <div className="ruled grain relative isolate min-h-dvh grid place-items-center px-6 overflow-hidden" {...moodProps("coral")}>
      <div className="cutout relative max-w-md p-7 sm:p-8">
        <TapeStrip className="absolute -top-2.5 right-8 rotate-3" />
        <div className="mb-3 flex items-center justify-between">
          <span className="font-hand text-2xl leading-none text-[var(--pop)]">→ couldn't load</span>
          <SketchSparkle className="h-6 w-6 text-[var(--pop)]" />
        </div>
        <p className="display text-5xl mb-4">{title}</p>
        <p className="text-base font-medium mb-7 opacity-90">{message}</p>
        {children}
      </div>
    </div>
  );
}

/* ───────────────────────── die-cut stickers ───────────────────────── */

/**
 * An artist, track or album linking to its teal.fm page in a new tab.
 * `data-interactive` keeps story taps on it from flipping the page.
 */
export function TealLink({ href, className = "", style, children }: { href: string; className?: string; style?: CSSProperties; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-interactive
      style={style}
      className={`pointer-events-auto cursor-pointer decoration-1 underline-offset-[0.18em] hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${className}`}
    >
      {children}
    </a>
  );
}

export function Sticker({
  children,
  tilt = -4,
  active = true,
  delay = 0.25,
  className = "",
}: {
  children: React.ReactNode;
  tilt?: number;
  active?: boolean;
  delay?: number;
  className?: string;
}) {
  return (
    <Pop active={active} delay={delay} tilt={tilt} className={`pointer-events-none select-none ${className}`}>
      <div data-sticker className="drop-shadow-[2px_3px_0_var(--shadow)]">{children}</div>
    </Pop>
  );
}

export function StickerVinyl({ className = "h-16 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <circle cx="36" cy="36" r="32" fill="#fbf8f1" />
        <circle cx="36" cy="36" r="28" fill="#1c1b18" stroke="#1c1b18" strokeWidth="2.5" />
        <path d="M16 26 A22 22 0 0 1 30 14" stroke="#fbf8f1" strokeWidth="1.5" strokeLinecap="round" opacity="0.45" />
        <path d="M56 46 A22 22 0 0 1 42 58" stroke="#fbf8f1" strokeWidth="1.5" strokeLinecap="round" opacity="0.35" />
        <circle cx="36" cy="36" r="11" fill="#47decb" stroke="#1c1b18" strokeWidth="2" />
        <circle cx="36" cy="36" r="3.2" fill="#fbf8f1" stroke="#1c1b18" strokeWidth="1.6" />
      </g>
    </svg>
  );
}

export function StickerStar({ className = "h-16 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <path
          d="M36 7 L43.5 23.5 L61.5 25.5 L48 37.8 L51.8 55.5 L36 46.5 L20.2 55.5 L24 37.8 L10.5 25.5 L28.5 23.5 Z"
          fill="#f7c95c"
          stroke="#fbf8f1"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <path
          d="M36 7 L43.5 23.5 L61.5 25.5 L48 37.8 L51.8 55.5 L36 46.5 L20.2 55.5 L24 37.8 L10.5 25.5 L28.5 23.5 Z"
          fill="#f7c95c"
          stroke="#1c1b18"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path d="M34 16 L31 25" stroke="#fbf8f1" strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
      </g>
    </svg>
  );
}

export function StickerBolt({ className = "h-16 w-14", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 64 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <path
          d="M39 7 L14 39 H32 L25 65 L50 32 H32 Z"
          fill="#ff8a6b"
          stroke="#fbf8f1"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <path
          d="M39 7 L14 39 H32 L25 65 L50 32 H32 Z"
          fill="#ff8a6b"
          stroke="#1c1b18"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path d="M35 16 L24 32" stroke="#fbf8f1" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      </g>
    </svg>
  );
}

export function StickerSmiley({ className = "h-15 w-15", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <circle cx="36" cy="36" r="30" fill="#fbf8f1" />
        <circle cx="36" cy="36" r="25" fill="#f7c95c" stroke="#1c1b18" strokeWidth="2.8" />
        <circle cx="27" cy="30" r="2.6" fill="#1c1b18" />
        <path d="M41 30 C43 27, 47 27, 49 30" stroke="#1c1b18" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M23 41 C27 49, 45 49, 49 41" stroke="#1c1b18" strokeWidth="2.8" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function StickerMixtape({ className = "h-14 w-20", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 88 64" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <rect x="6" y="8" width="76" height="48" rx="9" fill="#fbf8f1" stroke="#fbf8f1" strokeWidth="7" strokeLinejoin="round" />
        <rect x="8" y="10" width="72" height="44" rx="7" fill="#fbf8f1" stroke="#1c1b18" strokeWidth="2.8" />
        <rect x="14" y="15" width="60" height="22" rx="3" fill="#ff8a6b" stroke="#1c1b18" strokeWidth="2" />
        <circle cx="31" cy="26" r="5.5" fill="#fbf8f1" stroke="#1c1b18" strokeWidth="2" />
        <circle cx="57" cy="26" r="5.5" fill="#fbf8f1" stroke="#1c1b18" strokeWidth="2" />
        <line x1="36.5" y1="26" x2="51.5" y2="26" stroke="#1c1b18" strokeWidth="2" />
        <path d="M24 54 L28 43 H60 L64 54" stroke="#1c1b18" strokeWidth="2.2" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function StickerHeartBadge({ className = "h-15 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 76 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <path
          d="M38 58 C23 47, 13 38, 13 26 C13 17, 20 12, 27 12 C33 12, 36.5 16, 38 20 C39.5 16, 43 12, 49 12 C56 12, 63 17, 63 26 C63 38, 53 47, 38 58 Z"
          fill="#ff8a6b"
          stroke="#fbf8f1"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <path
          d="M38 58 C23 47, 13 38, 13 26 C13 17, 20 12, 27 12 C33 12, 36.5 16, 38 20 C39.5 16, 43 12, 49 12 C56 12, 63 17, 63 26 C63 38, 53 47, 38 58 Z"
          fill="#ff8a6b"
          stroke="#1c1b18"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path d="M18 10 L14 6 M58 10 L62 6 M38 4 V8" stroke="#1c1b18" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function StickerHeadphones({ className = "h-16 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 76 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <g stroke="#fbf8f1" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 42 C16 20, 60 20, 60 42" />
          <rect x="9" y="37" width="13" height="23" rx="6" fill="#fbf8f1" />
          <rect x="54" y="37" width="13" height="23" rx="6" fill="#fbf8f1" />
        </g>
        <path d="M16 41 C16 17, 60 17, 60 41" stroke="#47decb" strokeWidth="7" strokeLinecap="round" />
        <path d="M16 41 C16 17, 60 17, 60 41" stroke="#1c1b18" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="9" y="37" width="13" height="23" rx="6" fill="#ff8a6b" stroke="#1c1b18" strokeWidth="2.6" />
        <rect x="54" y="37" width="13" height="23" rx="6" fill="#f7c95c" stroke="#1c1b18" strokeWidth="2.6" />
        <path d="M32 10 L30 5 M44 10 L46 5 M38 9 V4" stroke="#1c1b18" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function StickerBoombox({ className = "h-15 w-22", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 96 68" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <g stroke="#fbf8f1" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round">
          <path d="M29 19 V10 H67 V19" />
          <rect x="8" y="19" width="80" height="40" rx="7" fill="#fbf8f1" />
        </g>
        <path d="M74 19 L84 6" stroke="#1c1b18" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="85" cy="5.5" r="2.2" fill="#f7c95c" stroke="#1c1b18" strokeWidth="1.6" />
        <path d="M29 20 V10 H67 V20" stroke="#1c1b18" strokeWidth="2.8" strokeLinejoin="round" />
        <rect x="8" y="19" width="80" height="40" rx="7" fill="#47decb" stroke="#1c1b18" strokeWidth="2.8" />
        <rect x="12" y="23" width="72" height="10" rx="3" fill="#ff8a6b" stroke="#1c1b18" strokeWidth="2" />
        <circle cx="24" cy="45" r="9.5" fill="#1c1b18" />
        <circle cx="24" cy="45" r="4.5" fill="#f7c95c" stroke="#fbf8f1" strokeWidth="1.4" />
        <circle cx="72" cy="45" r="9.5" fill="#1c1b18" />
        <circle cx="72" cy="45" r="4.5" fill="#f7c95c" stroke="#fbf8f1" strokeWidth="1.4" />
        <rect x="39" y="38" width="18" height="12" rx="2.5" fill="#fbf8f1" stroke="#1c1b18" strokeWidth="2" />
        <line x1="43" y1="44" x2="53" y2="44" stroke="#1c1b18" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function StickerCD({ className = "h-16 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <circle cx="36" cy="36" r="32" fill="#fbf8f1" />
        <circle cx="36" cy="36" r="27" fill="#ebe7dc" stroke="#1c1b18" strokeWidth="2.6" />
        <path d="M36 36 L14 19 A27 27 0 0 1 32 9 Z" fill="#47decb" opacity="0.85" />
        <path d="M36 36 L32 9 A27 27 0 0 1 51 14 Z" fill="#f7c95c" opacity="0.85" />
        <path d="M36 36 L58 53 A27 27 0 0 1 40 63 Z" fill="#ff8a6b" opacity="0.82" />
        <path d="M36 36 L40 63 A27 27 0 0 1 21 58 Z" fill="#47decb" opacity="0.65" />
        <circle cx="36" cy="36" r="27" stroke="#1c1b18" strokeWidth="2.6" />
        <circle cx="36" cy="36" r="9.5" fill="#fbf8f1" stroke="#1c1b18" strokeWidth="2" />
        <circle cx="36" cy="36" r="4" fill="#1c1b18" />
      </g>
    </svg>
  );
}

export function StickerRainbowCloud({ className = "h-16 w-20", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 88 68" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <path d="M16 43 C16 20, 68 20, 68 43" stroke="#fbf8f1" strokeWidth="22" strokeLinecap="round" />
        <path d="M16 43 C16 20, 68 20, 68 43" stroke="#ff8a6b" strokeWidth="14" strokeLinecap="round" />
        <path d="M22 43 C22 25, 62 25, 62 43" stroke="#f7c95c" strokeWidth="9" strokeLinecap="round" />
        <path d="M28 43 C28 31, 56 31, 56 43" stroke="#47decb" strokeWidth="5" strokeLinecap="round" />
        <path d="M16 43 C16 20, 68 20, 68 43" stroke="#1c1b18" strokeWidth="2.4" strokeLinecap="round" />
        <path
          d="M21 57 H67 C74 57, 78 52, 77 45 C76 40, 71 37, 65 38 C62 31, 51 30, 46 37 C40 34, 31 36, 29 42 C22 41, 15 45, 16 51 C16 55, 18 57, 21 57 Z"
          fill="#fbf8f1"
          stroke="#fbf8f1"
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          d="M21 57 H67 C74 57, 78 52, 77 45 C76 40, 71 37, 65 38 C62 31, 51 30, 46 37 C40 34, 31 36, 29 42 C22 41, 15 45, 16 51 C16 55, 18 57, 21 57 Z"
          fill="#fbf8f1"
          stroke="#1c1b18"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export function StickerFlower({ className = "h-16 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <g stroke="#fbf8f1" strokeWidth="8">
          <circle cx="36" cy="18" r="10" fill="#fbf8f1" />
          <circle cx="52" cy="27" r="10" fill="#fbf8f1" />
          <circle cx="52" cy="45" r="10" fill="#fbf8f1" />
          <circle cx="36" cy="54" r="10" fill="#fbf8f1" />
          <circle cx="20" cy="45" r="10" fill="#fbf8f1" />
          <circle cx="20" cy="27" r="10" fill="#fbf8f1" />
        </g>
        <g fill="#ff8a6b" stroke="#1c1b18" strokeWidth="2.5">
          <circle cx="36" cy="18" r="10" />
          <circle cx="52" cy="27" r="10" />
          <circle cx="52" cy="45" r="10" />
          <circle cx="36" cy="54" r="10" />
          <circle cx="20" cy="45" r="10" />
          <circle cx="20" cy="27" r="10" />
        </g>
        <circle cx="36" cy="36" r="12" fill="#f7c95c" stroke="#1c1b18" strokeWidth="2.6" />
        <circle cx="32" cy="34" r="1.6" fill="#1c1b18" />
        <circle cx="40" cy="34" r="1.6" fill="#1c1b18" />
        <path d="M32 39 C34 42, 38 42, 40 39" stroke="#1c1b18" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function StickerMoonStars({ className = "h-16 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <path
          d="M44 12 C27 12, 14 25, 14 41 C14 54, 25 62, 38 61 C47 60, 54 55, 57 48 C46 50, 35 42, 34 30 C33 22, 37 16, 44 12 Z"
          fill="#f7c95c"
          stroke="#fbf8f1"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <path
          d="M44 12 C27 12, 14 25, 14 41 C14 54, 25 62, 38 61 C47 60, 54 55, 57 48 C46 50, 35 42, 34 30 C33 22, 37 16, 44 12 Z"
          fill="#f7c95c"
          stroke="#1c1b18"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M52 14 L54.5 21 L61 23 L54.5 25 L52 32 L49.5 25 L43 23 L49.5 21 Z"
          fill="#47decb"
          stroke="#fbf8f1"
          strokeWidth="5"
          strokeLinejoin="round"
        />
        <path
          d="M52 14 L54.5 21 L61 23 L54.5 25 L52 32 L49.5 25 L43 23 L49.5 21 Z"
          fill="#47decb"
          stroke="#1c1b18"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export function StickerFlame({ className = "h-16 w-14", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 64 74" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <path
          d="M34 7 C40 20, 55 28, 54 45 C53 58, 43 66, 32 66 C19 66, 10 57, 11 44 C11 33, 18 26, 22 22 C22 29, 27 32, 27 32 C25 22, 29 13, 34 7 Z"
          fill="#ff8a6b"
          stroke="#fbf8f1"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <path
          d="M34 7 C40 20, 55 28, 54 45 C53 58, 43 66, 32 66 C19 66, 10 57, 11 44 C11 33, 18 26, 22 22 C22 29, 27 32, 27 32 C25 22, 29 13, 34 7 Z"
          fill="#ff8a6b"
          stroke="#1c1b18"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M33 34 C38 40, 43 45, 42 53 C41 59, 36 62, 31 62 C25 62, 21 57, 22 50 C22 44, 27 40, 33 34 Z"
          fill="#f7c95c"
          stroke="#1c1b18"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export function StickerNotes({ className = "h-16 w-16", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <g stroke="#fbf8f1" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round">
          <path d="M27 50 V19 L55 13 V44" />
          <ellipse cx="21" cy="51" rx="8.5" ry="6.5" transform="rotate(-18 21 51)" fill="#fbf8f1" />
          <ellipse cx="49" cy="45" rx="8.5" ry="6.5" transform="rotate(-18 49 45)" fill="#fbf8f1" />
        </g>
        <path d="M27 49 V19 L55 13 V43" stroke="#1c1b18" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M27 25 L55 19" stroke="#1c1b18" strokeWidth="4.2" strokeLinecap="round" />
        <ellipse cx="21" cy="51" rx="8.5" ry="6.5" transform="rotate(-18 21 51)" fill="#47decb" stroke="#1c1b18" strokeWidth="2.6" />
        <ellipse cx="49" cy="45" rx="8.5" ry="6.5" transform="rotate(-18 49 45)" fill="#f7c95c" stroke="#1c1b18" strokeWidth="2.6" />
      </g>
    </svg>
  );
}

export function StickerCrown({ className = "h-15 w-18", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 82 62" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <path
          d="M12 49 L9 20 L27 32 L41 12 L55 32 L73 20 L70 49 Z"
          fill="#f7c95c"
          stroke="#fbf8f1"
          strokeWidth="10"
          strokeLinejoin="round"
        />
        <path
          d="M12 49 L9 20 L27 32 L41 12 L55 32 L73 20 L70 49 Z"
          fill="#f7c95c"
          stroke="#1c1b18"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <circle cx="9" cy="18" r="3.5" fill="#ff8a6b" stroke="#1c1b18" strokeWidth="2" />
        <circle cx="41" cy="11" r="4" fill="#47decb" stroke="#1c1b18" strokeWidth="2" />
        <circle cx="73" cy="18" r="3.5" fill="#ff8a6b" stroke="#1c1b18" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function StickerPlanet({ className = "h-16 w-20", plain = false }: { className?: string; plain?: boolean }) {
  return (
    <svg viewBox="0 0 88 68" fill="none" className={className} aria-hidden>
      <g filter={plain ? undefined : "url(#sketch-subtle)"}>
        <ellipse cx="44" cy="35" rx="34" ry="11" transform="rotate(-18 44 35)" stroke="#fbf8f1" strokeWidth="11" />
        <circle cx="44" cy="35" r="20" fill="#fbf8f1" stroke="#fbf8f1" strokeWidth="8" />
        <path d="M13 46 C7 40, 14 29, 27 25" stroke="#ff8a6b" strokeWidth="5.5" strokeLinecap="round" />
        <circle cx="44" cy="35" r="19" fill="#47decb" stroke="#1c1b18" strokeWidth="2.8" />
        <path d="M29 29 C38 25, 50 25, 59 29" stroke="#f7c95c" strokeWidth="3.2" strokeLinecap="round" opacity="0.85" />
        <path d="M12 45 C18 52, 62 40, 76 24" stroke="#fbf8f1" strokeWidth="7.5" strokeLinecap="round" />
        <path d="M12 45 C18 52, 62 40, 76 24" stroke="#ff8a6b" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M12 45 C18 52, 62 40, 76 24" stroke="#1c1b18" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}
