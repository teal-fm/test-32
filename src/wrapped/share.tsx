import html2canvas from "html2canvas-pro";
import { Check, Copy, Download, FileText, Grid, Minus, Moon, Plus, RotateCcw, RotateCw, Shuffle, Sun, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { artistImage, bskyIntent, derive, SITE, type TopArtist, type TopTrack, type WrappedData } from "./data";
import {
  DARK_MOODS,
  LIGHT_MOODS,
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
  useResolvedCover,
  useTheme,
  type Mood,
} from "./ui";

export type ShareKind = "summary" | "artist" | "song" | "stats";
export type CardFont = "hand" | "editorial" | "sans";

const W = 1080;
const H = 1350;

const FONT_MAP: Record<CardFont, { label: string; family: string; weight: number; tracking: string; leading: number }> = {
  hand: { label: "hand", family: '"Rujis Handwriting", cursive', weight: 400, tracking: "-0.015em", leading: 1 },
  editorial: { label: "serif", family: '"Marauder Display", Georgia, serif', weight: 700, tracking: "-0.025em", leading: 0.98 },
  sans: { label: "sans", family: '"Uncut Sans", sans-serif', weight: 800, tracking: "-0.03em", leading: 0.98 },
};

const BODY_FONT = '"Uncut Sans", sans-serif';
const MONO_FONT = '"Uncut Plan8", monospace';
const HAND_FONT = '"Rujis Handwriting", cursive';

const STICKER_LIST = [
  { id: "vinyl", label: "vinyl", Icon: StickerVinyl },
  { id: "star", label: "star", Icon: StickerStar },
  { id: "bolt", label: "bolt", Icon: StickerBolt },
  { id: "smiley", label: "smiley", Icon: StickerSmiley },
  { id: "mixtape", label: "mixtape", Icon: StickerMixtape },
  { id: "heart", label: "heart", Icon: StickerHeartBadge },
  { id: "headphones", label: "headphones", Icon: StickerHeadphones },
  { id: "boombox", label: "boombox", Icon: StickerBoombox },
  { id: "cd", label: "cd", Icon: StickerCD },
  { id: "rainbow", label: "rainbow", Icon: StickerRainbowCloud },
  { id: "flower", label: "flower", Icon: StickerFlower },
  { id: "moon", label: "moon", Icon: StickerMoonStars },
  { id: "flame", label: "flame", Icon: StickerFlame },
  { id: "notes", label: "notes", Icon: StickerNotes },
  { id: "crown", label: "crown", Icon: StickerCrown },
  { id: "planet", label: "planet", Icon: StickerPlanet },
] as const;

export type StickerId = (typeof STICKER_LIST)[number]["id"];

const STICKER_MAP = Object.fromEntries(STICKER_LIST.map((s) => [s.id, s.Icon])) as Record<
  StickerId,
  (typeof STICKER_LIST)[number]["Icon"]
>;

export interface PlacedSticker {
  uid: string;
  id: StickerId;
  x: number;
  y: number;
  size: number;
  tilt: number;
}

export interface ShareConfig {
  mood: Mood;
  isDark: boolean;
  dots: boolean;
  font: CardFont;
  showHandle: boolean;
  showPersona: boolean;
  caption: string;
  stickers: PlacedSticker[];
}

const DEFAULT_MOOD: Record<ShareKind, Mood> = {
  summary: "teal",
  artist: "coral",
  song: "ink",
  stats: "yellow",
};

const STARTER_STICKERS: Record<ShareKind, Array<{ id: StickerId; x: number; y: number; size: number; tilt: number }>> = {
  summary: [
    { id: "star", x: 925, y: 120, size: 170, tilt: 14 },
    { id: "vinyl", x: 935, y: 1030, size: 220, tilt: -12 },
  ],
  artist: [
    { id: "crown", x: 870, y: 155, size: 170, tilt: 16 },
    { id: "heart", x: 145, y: 845, size: 155, tilt: -14 },
  ],
  song: [
    { id: "mixtape", x: 905, y: 150, size: 190, tilt: 12 },
    { id: "notes", x: 920, y: 1020, size: 155, tilt: -10 },
  ],
  stats: [
    { id: "bolt", x: 935, y: 140, size: 165, tilt: 12 },
    { id: "smiley", x: 930, y: 1035, size: 160, tilt: -10 },
  ],
};

const SHUFFLE_SLOTS = [
  { x: 920, y: 140, size: 185, tilt: 14 },
  { x: 125, y: 1085, size: 195, tilt: -16 },
  { x: 930, y: 980, size: 210, tilt: -10 },
];

const MOOD_LIST: Mood[] = ["paper", "teal", "yellow", "coral", "ink"];

function nextUid() {
  return Math.random().toString(36).slice(2, 9);
}

function makeDefaultConfig(kind: ShareKind, isDark: boolean): ShareConfig {
  return {
    mood: DEFAULT_MOOD[kind],
    isDark,
    dots: true,
    font: "hand",
    showHandle: true,
    showPersona: true,
    caption: "",
    stickers: STARTER_STICKERS[kind].map((s) => ({ ...s, uid: nextUid() })),
  };
}

/* ───────────────────────── html2canvas-safe sketch primitives ───────────────────────── */

function ShareFrameBorder({ color }: { color: string }) {
  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      fill="none"
      aria-hidden
      style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 5 }}
    >
      <path
        d="M22 26 C310 18, 740 24, 1058 20 C1062 420, 1054 910, 1060 1326 C720 1332, 340 1324, 20 1330 C16 920, 24 440, 22 26 Z"
        stroke={color}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 34 C330 28, 730 33, 1048 30 C1050 430, 1045 900, 1050 1316 C710 1322, 350 1316, 30 1320 C27 910, 34 450, 32 34 Z"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.38"
      />
    </svg>
  );
}

function ShareDivider({ color, style }: { color: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="0 0 936 16"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden
      style={{ display: "block", width: "100%", height: 14, pointerEvents: "none", ...style }}
    >
      <path
        d="M2 8 C220 3, 460 13, 710 6 C810 4, 885 10, 934 7"
        stroke={color}
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.72"
      />
      <path
        d="M14 11 C250 7, 510 14, 922 10"
        stroke={color}
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.35"
      />
    </svg>
  );
}

function ShareUnderline({ color }: { color: string }) {
  return (
    <svg
      viewBox="0 0 240 20"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden
      style={{ display: "block", width: "100%", height: "0.2em", marginTop: "0.02em", pointerEvents: "none" }}
    >
      <path
        d="M4 12 C58 5, 118 15, 178 8 C202 5, 222 11, 236 9"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 16 C74 11, 142 18, 228 13"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
}

function ShareHighlight({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      style={{
        position: "relative",
        display: "inline-block",
        padding: "0.06em 0.22em 0.1em 0.18em",
        margin: "0 -0.1em",
      }}
    >
      <svg
        viewBox="0 0 220 56"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
        }}
      >
        <path
          d="M22 14 C72 9, 152 15, 214 9 L198 46 C144 50, 66 44, 6 50 Z"
          fill={color}
          fillOpacity="0.28"
        />
        <path
          d="M14 21 C68 17, 150 22, 206 16 L194 42 C138 45, 70 40, 12 44 Z"
          fill={color}
          fillOpacity="0.18"
        />
        <path d="M22 14 L6 50" stroke={color} strokeOpacity="0.28" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M214 9 L198 46" stroke={color} strokeOpacity="0.28" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
      <span style={{ position: "relative" }}>{children}</span>
    </span>
  );
}

function ShareTape({
  color,
  ink,
  tilt = -3,
  style,
}: {
  color: string;
  ink: string;
  tilt?: number;
  style?: CSSProperties;
}) {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        width: 170,
        height: 44,
        backgroundColor: color,
        opacity: 0.9,
        borderLeft: `3px dashed ${ink}`,
        borderRight: `3px dashed ${ink}`,
        transform: `rotate(${tilt}deg)`,
        zIndex: 15,
        pointerEvents: "none",
        ...style,
      }}
    />
  );
}

/** Plain-CSS sketchbook card shell: html2canvas can't read container units or color-mix. */
function Card({
  config,
  innerRef,
  onBackgroundClick,
  children,
}: {
  config: ShareConfig;
  innerRef?: (el: HTMLDivElement | null) => void;
  onBackgroundClick?: () => void;
  children: ReactNode;
}) {
  const palette = config.isDark ? DARK_MOODS : LIGHT_MOODS;
  const m = palette[config.mood];
  const dotColor = config.isDark || config.mood === "ink" ? "rgba(245, 241, 230, 0.08)" : "rgba(34, 31, 28, 0.1)";

  return (
    <div
      ref={innerRef}
      className="share-card relative flex flex-col overflow-hidden"
      onClick={onBackgroundClick}
      style={{
        width: W,
        height: H,
        padding: 76,
        backgroundColor: m.bg,
        backgroundImage: config.dots ? `radial-gradient(${dotColor} 2px, transparent 2px)` : undefined,
        backgroundSize: config.dots ? "36px 36px" : undefined,
        color: m.ink,
        fontFamily: BODY_FONT,
      }}
    >
      <ShareFrameBorder color={m.ink} />
      {children}
    </div>
  );
}

const kicker = (color: string): CSSProperties => ({
  fontFamily: HAND_FONT,
  fontSize: 48,
  fontWeight: 400,
  lineHeight: 1,
  color,
});

const labelStyle: CSSProperties = {
  fontFamily: MONO_FONT,
  fontSize: 24,
  fontWeight: 600,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
};

/** Square thumbnail for a summary-card row; falls back to initials on a tinted tile. */
function RowThumb({ src, label, ink, tint, round = false }: { src?: string | null; label: string; ink: string; tint: string; round?: boolean }) {
  const [broken, setBroken] = useState(false);
  const style: CSSProperties = {
    width: 60,
    height: 60,
    flexShrink: 0,
    borderRadius: round ? "50%" : 10,
    border: `3px solid ${ink}`,
    boxShadow: "3px 4px 0 rgba(0, 0, 0, 0.2)",
    objectFit: "cover",
    marginRight: 18,
  };
  if (src && !broken) {
    return <img src={src} alt="" crossOrigin="anonymous" onError={() => setBroken(true)} style={style} />;
  }
  const initials =
    label
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "♪";
  return (
    <div
      style={{
        ...style,
        background: tint,
        display: "grid",
        placeItems: "center",
        fontFamily: MONO_FONT,
        fontSize: 22,
        fontWeight: 700,
        color: ink,
      }}
    >
      {initials}
    </div>
  );
}

function ArtistThumb({ artist, ink, tint }: { artist: TopArtist; ink: string; tint: string }) {
  return <RowThumb src={artistImage(artist)} label={artist.name} ink={ink} tint={tint} round />;
}

function TrackThumb({ track, ink, tint }: { track: TopTrack; ink: string; tint: string }) {
  const { src } = useResolvedCover(track.title, track.artist, track.release_mb_id, track.release_name);
  return <RowThumb src={src} label={track.title} ink={ink} tint={tint} />;
}

function Footer({
  handle,
  avatar,
  ink,
  showHandle,
}: {
  handle: string;
  avatar?: string;
  ink: string;
  showHandle: boolean;
}) {
  return (
    <div className="mt-auto">
      <ShareDivider color={ink} style={{ marginBottom: 24 }} />
      <div className="flex items-center justify-between">
        <div className="flex items-center" style={{ gap: 18 }}>
          {showHandle && avatar && (
            <img
              src={avatar}
              alt=""
              crossOrigin="anonymous"
              style={{
                width: 66,
                height: 66,
                borderRadius: "48% 52% 46% 54% / 52% 46% 54% 48%",
                objectFit: "cover",
                border: `3.5px solid ${ink}`,
                boxShadow: "4px 5px 0 rgba(0, 0, 0, 0.2)",
              }}
            />
          )}
          {showHandle && <span style={{ fontFamily: MONO_FONT, fontSize: 30, fontWeight: 600 }}>@{handle}</span>}
        </div>
        <span style={{ fontFamily: MONO_FONT, fontSize: 28, fontWeight: 600 }}>{SITE}</span>
      </div>
    </div>
  );
}

function DraggableStickerLayer({
  stickers,
  interactive,
  previewScale,
  selectedUid,
  onSelect,
  onMove,
}: {
  stickers: PlacedSticker[];
  interactive?: boolean;
  previewScale: number;
  selectedUid: string | null;
  onSelect?: (uid: string) => void;
  onMove?: (uid: string, x: number, y: number) => void;
}) {
  const dragRef = useRef<{ uid: string; startClientX: number; startClientY: number; startX: number; startY: number } | null>(null);

  return (
    <>
      {stickers.map((s) => {
        const Icon = STICKER_MAP[s.id];
        if (!Icon) return null;
        const selected = interactive && selectedUid === s.uid;
        return (
          <div
            key={s.uid}
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelect?.(s.uid);
            }}
            onPointerDown={(e) => {
              if (!interactive || !onMove) return;
              e.stopPropagation();
              e.preventDefault();
              onSelect?.(s.uid);
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current = {
                uid: s.uid,
                startClientX: e.clientX,
                startClientY: e.clientY,
                startX: s.x,
                startY: s.y,
              };
            }}
            onPointerMove={(e) => {
              const dr = dragRef.current;
              if (!dr || dr.uid !== s.uid || !onMove) return;
              const inv = 1 / Math.max(previewScale, 0.1);
              const nx = Math.round(Math.max(-40, Math.min(W + 40, dr.startX + (e.clientX - dr.startClientX) * inv)));
              const ny = Math.round(Math.max(-40, Math.min(H + 40, dr.startY + (e.clientY - dr.startClientY) * inv)));
              onMove(s.uid, nx, ny);
            }}
            onPointerUp={(e) => {
              if (dragRef.current?.uid === s.uid) {
                dragRef.current = null;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
            style={{
              position: "absolute",
              left: s.x,
              top: s.y,
              width: s.size,
              height: s.size,
              transform: `translate(-50%, -50%) rotate(${s.tilt}deg)`,
              cursor: interactive ? "grab" : undefined,
              touchAction: interactive ? "none" : undefined,
              zIndex: selected ? 30 : 20,
              outline: selected ? "5px dashed #3ad1be" : undefined,
              outlineOffset: selected ? 10 : undefined,
              borderRadius: selected ? 20 : undefined,
            }}
          >
            <Icon plain className="h-full w-full" />
          </div>
        );
      })}
    </>
  );
}

function ShareCardView({
  d,
  handle,
  kind,
  config,
  innerRef,
  interactive = false,
  previewScale = 1,
  selectedUid = null,
  onSelectSticker,
  onMoveSticker,
}: {
  d: WrappedData;
  handle: string;
  kind: ShareKind;
  config: ShareConfig;
  innerRef?: (el: HTMLDivElement | null) => void;
  interactive?: boolean;
  previewScale?: number;
  selectedUid?: string | null;
  onSelectSticker?: (uid: string | null) => void;
  onMoveSticker?: (uid: string, x: number, y: number) => void;
}) {
  const palette = config.isDark ? DARK_MOODS : LIGHT_MOODS;
  const m = palette[config.mood];
  const font = FONT_MAP[config.font];
  const x = useMemo(() => derive(d), [d]);
  const a = d.top_artists[0];
  const t = d.top_tracks[0];
  const { src: songCover } = useResolvedCover(t?.title, t?.artist, t?.release_mb_id, t?.release_name);
  const h = Math.floor(d.longest_session_minutes / 60);
  const mm = Math.round(d.longest_session_minutes % 60);

  const big = (size: number, extra?: CSSProperties): CSSProperties => ({
    fontFamily: font.family,
    fontSize: size,
    fontWeight: font.weight,
    lineHeight: font.leading,
    letterSpacing: font.tracking,
    ...extra,
  });

  const caption = config.caption.trim();

  return (
    <Card
      config={config}
      innerRef={innerRef}
      onBackgroundClick={interactive ? () => onSelectSticker?.(null) : undefined}
    >
      <div className="relative z-10 flex flex-1 flex-col">
        {kind === "summary" && (
          <>
            <p style={kicker(m.pop)}>{caption || `my ${d.year} year in music`}</p>
            <p style={big(210, { marginTop: 24 })}>{Math.round(d.total_minutes).toLocaleString()}</p>
            <p className="self-start" style={big(78, { marginTop: 8 })}>
              <ShareHighlight color={m.accent}>minutes</ShareHighlight>
            </p>
            <ShareDivider color={m.ink} style={{ marginTop: 44 }} />
            <div className="grid grid-cols-2" style={{ gap: 48, marginTop: 32 }}>
              {[
                {
                  title: "top artists",
                  rows: d.top_artists.slice(0, 5).map((r) => ({
                    key: `a:${r.name}`,
                    label: r.name,
                    thumb: <ArtistThumb artist={r} ink={m.ink} tint={m.accent} />,
                  })),
                },
                {
                  title: "top songs",
                  rows: d.top_tracks.slice(0, 5).map((r) => ({
                    key: `t:${r.artist}:${r.title}`,
                    label: r.title,
                    thumb: <TrackThumb track={r} ink={m.ink} tint={m.accent} />,
                  })),
                },
              ].map((c) => (
                <div key={c.title} style={{ minWidth: 0 }}>
                  <p style={{ ...kicker(m.pop), fontSize: 40, marginBottom: 20 }}>{c.title}</p>
                  {c.rows.map((r, i) => (
                    <div key={r.key + i} style={{ display: "flex", alignItems: "center", minWidth: 0, marginBottom: 16 }}>
                      <span
                        style={{
                          fontFamily: MONO_FONT,
                          fontSize: 22,
                          fontWeight: 700,
                          color: m.pop,
                          border: `2px solid ${m.ink}`,
                          borderRadius: "46% 54% 48% 52%",
                          padding: "2px 9px",
                          marginRight: 14,
                          display: "inline-block",
                          lineHeight: 1.1,
                          flexShrink: 0,
                        }}
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {r.thumb}
                      <p
                        style={{
                          fontFamily: BODY_FONT,
                          fontSize: 32,
                          fontWeight: 600,
                          lineHeight: 1.2,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          letterSpacing: "-0.015em",
                          minWidth: 0,
                        }}
                      >
                        {r.label}
                      </p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <Footer handle={handle} avatar={d.profile_picture} ink={m.ink} showHandle={config.showHandle} />
          </>
        )}

        {kind === "artist" && a && (
          <>
            <p style={kicker(m.pop)}>{caption || `my #1 artist of ${d.year}`}</p>
            <div style={{ marginTop: 54, display: "flex", justifyContent: "center" }}>
              <div
                style={{
                  position: "relative",
                  padding: 16,
                  background: config.isDark ? "#2f1813" : "#ffffff",
                  border: `4.5px solid ${m.ink}`,
                  borderRadius: "22px 28px 20px 26px / 26px 20px 28px 22px",
                  boxShadow: "10px 12px 0 rgba(0, 0, 0, 0.24)",
                  transform: "rotate(-2deg)",
                }}
              >
                <ShareTape color={m.accent} ink={m.ink} tilt={-3} style={{ top: -22, left: "50%", marginLeft: -85 }} />
                {artistImage(a) ? (
                  <img
                    src={artistImage(a)}
                    alt=""
                    crossOrigin="anonymous"
                    style={{ width: 576, height: 576, objectFit: "cover", borderRadius: 12 }}
                  />
                ) : (
                  <div
                    style={{
                      width: 576,
                      height: 576,
                      borderRadius: 12,
                      background: palette.paper.bg,
                      color: palette.paper.ink,
                      display: "grid",
                      placeItems: "center",
                      ...big(210),
                    }}
                  >
                    {a.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
            </div>
            <p style={big(a.name.length > 14 ? 92 : 128, { marginTop: 52, wordBreak: "break-word" })}>{a.name}</p>
            <p style={{ fontFamily: MONO_FONT, fontSize: 36, fontWeight: 600, marginTop: 20 }}>
              {Math.round(a.minutes / 60).toLocaleString()} hours · {a.plays.toLocaleString()} plays
            </p>
            <Footer handle={handle} avatar={d.profile_picture} ink={m.ink} showHandle={config.showHandle} />
          </>
        )}

        {kind === "song" && t && (
          <>
            <p style={kicker(m.pop)}>{caption || `my song of ${d.year}`}</p>
            <div style={{ position: "relative", marginTop: 54, width: 580, height: 580 }}>
              <svg
                width={580}
                height={580}
                viewBox="0 0 100 100"
                fill="none"
                aria-hidden
                style={{ position: "absolute", left: 220, top: 0 }}
              >
                <circle cx="50" cy="50" r="48" fill="#18181b" stroke={m.ink} strokeWidth="1.8" />
                <path d="M50 12 A38 38 0 0 1 86 38" stroke="#f5f1e6" strokeWidth="0.9" strokeLinecap="round" opacity="0.28" />
                <path d="M50 22 A28 28 0 0 1 77 42" stroke="#f5f1e6" strokeWidth="0.8" strokeLinecap="round" opacity="0.22" />
                <path d="M16 64 A36 36 0 0 0 52 86" stroke="#f5f1e6" strokeWidth="0.9" strokeLinecap="round" opacity="0.22" />
                <circle cx="50" cy="50" r="17" fill={m.pop} stroke={m.ink} strokeWidth="1.5" />
                <circle cx="50" cy="50" r="4" fill="#18181b" />
              </svg>
              <div
                style={{
                  position: "relative",
                  padding: 15,
                  background: config.isDark ? "#20232a" : "#f5f1e6",
                  border: `4.5px solid ${m.ink}`,
                  borderRadius: "18px 24px 16px 22px / 22px 16px 24px 18px",
                  boxShadow: "10px 12px 0 rgba(0, 0, 0, 0.28)",
                }}
              >
                <ShareTape color={m.pop} ink={m.ink} tilt={-2} style={{ top: -22, left: "50%", marginLeft: -85 }} />
                {songCover ? (
                  <img
                    src={songCover}
                    alt=""
                    crossOrigin="anonymous"
                    style={{ width: 550, height: 550, objectFit: "cover", borderRadius: 10 }}
                  />
                ) : (
                  <div
                    style={{
                      width: 550,
                      height: 550,
                      borderRadius: 10,
                      background: "#18181b",
                      color: m.pop,
                      display: "grid",
                      placeItems: "center",
                      ...big(190),
                    }}
                  >
                    ♪
                  </div>
                )}
              </div>
            </div>
            <p style={big(t.title.length > 18 ? 86 : 118, { marginTop: 56, wordBreak: "break-word" })}>{t.title}</p>
            <p style={{ fontSize: 42, fontWeight: 600, marginTop: 18 }}>{t.artist}</p>
            <p style={{ fontFamily: MONO_FONT, fontSize: 34, fontWeight: 600, marginTop: 12, color: m.pop }}>
              {t.plays.toLocaleString()} plays
            </p>
            <Footer handle={handle} avatar={d.profile_picture} ink={m.ink} showHandle={config.showHandle} />
          </>
        )}

        {kind === "stats" && (
          <>
            <p style={kicker(m.pop)}>
              {caption || (
                <>
                  my{" "}
                  <ShareHighlight color={m.accent}>{d.year}</ShareHighlight>{" "}
                  in numbers
                </>
              )}
            </p>
            <div className="grid grid-cols-2" style={{ gap: "44px 44px", marginTop: 52 }}>
              {[
                { v: Math.round(d.total_minutes).toLocaleString(), k: "minutes" },
                { v: d.total_plays.toLocaleString(), k: "plays" },
                { v: d.new_artists_count.toLocaleString(), k: "artists" },
                { v: `${d.longest_streak}`, k: "day streak" },
                { v: h > 0 ? `${h}h ${mm}m` : `${mm}m`, k: "longest session" },
                { v: `${Math.round(d.listening_diversity * 100)}%`, k: "unique songs" },
              ].map((s) => (
                <div key={s.k}>
                  <ShareDivider color={m.ink} style={{ marginBottom: 16 }} />
                  <p style={big(s.v.length > 7 ? 94 : 118)}>{s.v}</p>
                  <p style={{ ...labelStyle, marginTop: 12 }}>{s.k}</p>
                </div>
              ))}
            </div>
            {config.showPersona && (
              <p style={{ ...big(68, { lineHeight: 1.15 }), marginTop: 52 }}>
                i'm a{" "}
                <span className="relative inline-block">
                  <span className="relative">{x.persona.name}</span>
                  <ShareUnderline color={m.pop} />
                </span>
              </p>
            )}
            <Footer handle={handle} avatar={d.profile_picture} ink={m.ink} showHandle={config.showHandle} />
          </>
        )}
      </div>

      <DraggableStickerLayer
        stickers={config.stickers}
        interactive={interactive}
        previewScale={previewScale}
        selectedUid={selectedUid}
        onSelect={onSelectSticker}
        onMove={onMoveSticker}
      />
    </Card>
  );
}

function buildAltText(d: WrappedData, kind: ShareKind, config: ShareConfig): string {
  const caption = config.caption.trim();
  const footer = `recapped via ${SITE}`;
  const list = (title: string, rows: string[]) =>
    rows.length ? [`${title}:`, ...rows.map((r, i) => `${i + 1}. ${r}`)].join("\n") : null;
  const lines: Array<string | null> = [];

  if (kind === "summary") {
    lines.push(`${caption || `my ${d.year} year in music`}\n${Math.round(d.total_minutes).toLocaleString()} minutes`);
    lines.push(list("top artists", d.top_artists.slice(0, 5).map((r) => r.name)));
    lines.push(list("top songs", d.top_tracks.slice(0, 5).map((r) => `${r.title} - ${r.artist}`)));
  } else if (kind === "artist") {
    const a = d.top_artists[0];
    lines.push(caption || `my #1 artist of ${d.year}`);
    if (a) lines.push(`${a.name}\n${Math.round(a.minutes / 60).toLocaleString()} hours · ${a.plays.toLocaleString()} plays`);
  } else if (kind === "song") {
    const t = d.top_tracks[0];
    lines.push(caption || `my song of ${d.year}`);
    if (t) lines.push(`${t.title} - ${t.artist}\n${t.plays.toLocaleString()} plays`);
  } else {
    const h = Math.floor(d.longest_session_minutes / 60);
    const mm = Math.round(d.longest_session_minutes % 60);
    lines.push(caption || `my ${d.year} in numbers`);
    lines.push(
      [
        `${Math.round(d.total_minutes).toLocaleString()} minutes`,
        `${d.total_plays.toLocaleString()} plays`,
        `${d.new_artists_count.toLocaleString()} artists`,
        `${d.longest_streak} day streak`,
        `${h > 0 ? `${h}h ${mm}m` : `${mm}m`} longest session`,
        `${Math.round(d.listening_diversity * 100)}% unique songs`,
      ].join("\n"),
    );
    if (config.showPersona) lines.push(`i'm a ${derive(d).persona.name}`);
  }

  lines.push(footer);
  return lines.filter(Boolean).join("\n\n");
}

const CARD_TABS: Array<{ kind: ShareKind; label: string }> = [
  { kind: "summary", label: "top fives" },
  { kind: "artist", label: "top artist" },
  { kind: "song", label: "top song" },
  { kind: "stats", label: "my stats" },
];

function ShareStudioModal({
  d,
  handle,
  kind,
  config,
  busy,
  copyState,
  onSelectKind,
  onUpdateConfig,
  onDownload,
  onCopy,
  onClose,
}: {
  d: WrappedData;
  handle: string;
  kind: ShareKind;
  config: ShareConfig;
  busy: ShareKind | null;
  copyState: "idle" | "busy" | "copied" | "failed";
  onSelectKind: (k: ShareKind) => void;
  onUpdateConfig: (patch: Partial<ShareConfig>) => void;
  onDownload: () => void;
  onCopy: () => void;
  onClose: () => void;
}) {
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const [previewWidth, setPreviewWidth] = useState(400);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [altState, setAltState] = useState<"idle" | "copied" | "failed">("idle");

  const copyAltText = async () => {
    try {
      await navigator.clipboard.writeText(buildAltText(d, kind, config));
      setAltState("copied");
    } catch (err) {
      console.error("copy alt text failed", err);
      setAltState("failed");
    }
    setTimeout(() => setAltState("idle"), 2000);
  };

  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setPreviewWidth(w);
    });
    ro.observe(el);
    setPreviewWidth(el.clientWidth || 400);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setSelectedUid(null);
  }, [kind]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        return;
      }
      const inInput = e.target instanceof HTMLElement && e.target.closest("input, textarea");
      if (!inInput && (e.key === "Delete" || e.key === "Backspace") && selectedUid) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onUpdateConfig({ stickers: config.stickers.filter((s) => s.uid !== selectedUid) });
        setSelectedUid(null);
        return;
      }
      if (!inInput && ["ArrowLeft", "ArrowRight", " ", "p", "P", "k", "K"].includes(e.key)) {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, selectedUid, config.stickers, onUpdateConfig]);

  const previewScale = previewWidth / W;
  const availableTabs = CARD_TABS.filter((t) => {
    if (t.kind === "artist") return d.top_artists.length > 0;
    if (t.kind === "song") return d.top_tracks.length > 0;
    return true;
  });

  const selectedSticker = config.stickers.find((s) => s.uid === selectedUid) ?? null;

  const updateSelected = (fn: (s: PlacedSticker) => PlacedSticker) => {
    if (!selectedUid) return;
    onUpdateConfig({ stickers: config.stickers.map((s) => (s.uid === selectedUid ? fn(s) : s)) });
  };

  const addSticker = (id: StickerId) => {
    const idx = config.stickers.length % 4;
    const offsets = [
      { x: 540, y: 675, tilt: -8 },
      { x: 230, y: 240, tilt: 12 },
      { x: 850, y: 240, tilt: -14 },
      { x: 840, y: 1020, tilt: 10 },
    ][idx];
    const placed: PlacedSticker = {
      uid: nextUid(),
      id,
      x: offsets.x,
      y: offsets.y,
      size: 175,
      tilt: offsets.tilt,
    };
    onUpdateConfig({ stickers: [...config.stickers, placed] });
    setSelectedUid(placed.uid);
  };

  const shuffleStickers = () => {
    const picks: StickerId[] = [];
    const pool = [...STICKER_LIST];
    for (let i = 0; i < SHUFFLE_SLOTS.length && pool.length > 0; i++) {
      const r = Math.floor(Math.random() * pool.length);
      picks.push(pool.splice(r, 1)[0].id);
    }
    const next = picks.map((id, i) => ({
      uid: nextUid(),
      id,
      x: SHUFFLE_SLOTS[i].x,
      y: SHUFFLE_SLOTS[i].y,
      size: SHUFFLE_SLOTS[i].size,
      tilt: SHUFFLE_SLOTS[i].tilt,
    }));
    onUpdateConfig({ stickers: next });
    setSelectedUid(null);
  };

  const swatchPalette = config.isDark ? DARK_MOODS : LIGHT_MOODS;

  return (
    <div
      data-interactive
      role="dialog"
      aria-modal="true"
      aria-label="customize share card"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="cutout relative flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden bg-[var(--card)] text-[var(--ink)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-dashed border-[var(--rule)] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-hand text-2xl leading-none text-[var(--pop)]">card studio</span>
            <span className="meta hidden text-xs opacity-65 sm:inline">1080 × 1350 png</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="close studio"
            className="grid h-9 w-9 place-items-center rounded-full border-2 border-[var(--ink)] bg-[var(--bg)] text-[var(--ink)] hover:opacity-80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-5 overflow-y-auto p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* live scaled preview */}
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--rule)] bg-[var(--soft)] p-3 sm:p-5">
            <div
              ref={previewWrapRef}
              className="relative aspect-[4/5] w-full max-w-[440px] overflow-hidden rounded-xl shadow-[6px_8px_0_var(--shadow)]"
            >
              <div
                style={{
                  width: W,
                  height: H,
                  transform: `scale(${previewScale})`,
                  transformOrigin: "top left",
                }}
              >
                <ShareCardView
                  d={d}
                  handle={handle}
                  kind={kind}
                  config={config}
                  interactive
                  previewScale={previewScale}
                  selectedUid={selectedUid}
                  onSelectSticker={setSelectedUid}
                  onMoveSticker={(uid, x, y) =>
                    onUpdateConfig({ stickers: config.stickers.map((s) => (s.uid === uid ? { ...s, x, y } : s)) })
                  }
                />
              </div>
            </div>
            <p className="meta mt-2.5 text-[11px] opacity-65">drag stickers on the card · click one to resize or tilt</p>
          </div>

          {/* customization controls */}
          <div className="flex flex-col gap-4">
            {/* card picker */}
            <div>
              <p className="meta mb-1.5 text-[11px] uppercase tracking-[0.14em] opacity-70">card</p>
              <div className="grid grid-cols-2 gap-1.5">
                {availableTabs.map((t) => {
                  const active = t.kind === kind;
                  return (
                    <button
                      key={t.kind}
                      type="button"
                      onClick={() => onSelectKind(t.kind)}
                      className={`rounded-lg border-2 px-3 py-1.5 text-left text-xs font-semibold transition-colors ${
                        active
                          ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                          : "border-[var(--rule)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* paper + theme */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="meta mb-1.5 text-[11px] uppercase tracking-[0.14em] opacity-70">paper</p>
                <div className="flex items-center gap-2">
                  {MOOD_LIST.map((m) => {
                    const selected = config.mood === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onUpdateConfig({ mood: m })}
                        aria-label={`${m} paper`}
                        aria-pressed={selected}
                        className={`h-8 w-8 rounded-full border-2 transition-transform ${
                          selected ? "scale-110 border-[var(--ink)] ring-2 ring-[var(--pop)] ring-offset-2 ring-offset-[var(--card)]" : "border-[var(--ink)]/50 hover:scale-105"
                        }`}
                        style={{ backgroundColor: swatchPalette[m].bg }}
                      />
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="meta mb-1.5 text-[11px] uppercase tracking-[0.14em] opacity-70">mode</p>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ isDark: !config.isDark })}
                  className="meta inline-flex items-center gap-1.5 rounded-lg border-2 border-[var(--ink)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold"
                >
                  {config.isDark ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
                  {config.isDark ? "dark" : "light"}
                </button>
              </div>
            </div>

            {/* font + dots */}
            <div className="flex items-end justify-between gap-2">
              <div className="flex-1">
                <p className="meta mb-1.5 text-[11px] uppercase tracking-[0.14em] opacity-70">font</p>
                <div className="flex gap-1.5">
                  {(["hand", "editorial", "sans"] as CardFont[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => onUpdateConfig({ font: f })}
                      className={`meta flex-1 rounded-lg border-2 px-2 py-1.5 text-xs font-semibold ${
                        config.font === f
                          ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                          : "border-[var(--rule)] bg-[var(--bg)] hover:border-[var(--ink)]"
                      }`}
                    >
                      {FONT_MAP[f].label}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUpdateConfig({ dots: !config.dots })}
                aria-pressed={config.dots}
                className={`meta inline-flex items-center gap-1.5 rounded-lg border-2 px-3 py-1.5 text-xs font-semibold ${
                  config.dots
                    ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                    : "border-[var(--rule)] bg-[var(--bg)] hover:border-[var(--ink)]"
                }`}
              >
                <Grid className="h-3.5 w-3.5" />
                dots
              </button>
            </div>

            {/* stickers */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="meta text-[11px] uppercase tracking-[0.14em] opacity-70">stickers</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={shuffleStickers}
                    className="meta inline-flex items-center gap-1 rounded-md border border-[var(--rule)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium hover:border-[var(--ink)]"
                  >
                    <Shuffle className="h-3 w-3" />
                    shuffle
                  </button>
                  {config.stickers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateConfig({ stickers: [] });
                        setSelectedUid(null);
                      }}
                      className="meta rounded-md border border-[var(--rule)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium hover:border-[var(--ink)]"
                    >
                      clear
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-8 gap-1.5 rounded-xl border-2 border-[var(--rule)] bg-[var(--bg)] p-2">
                {STICKER_LIST.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => addSticker(id)}
                    aria-label={`add ${label} sticker`}
                    title={label}
                    className="grid aspect-square place-items-center rounded-md p-1 hover:bg-[var(--soft)]"
                  >
                    <Icon plain className="h-full w-full" />
                  </button>
                ))}
              </div>
              {selectedSticker && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg)] px-2.5 py-2">
                  <div className="flex items-center gap-1">
                    <span className="meta mr-1 text-[11px] opacity-70">size</span>
                    <button
                      type="button"
                      aria-label="smaller sticker"
                      onClick={() => updateSelected((s) => ({ ...s, size: Math.max(80, s.size - 24) }))}
                      className="grid h-7 w-7 place-items-center rounded border border-[var(--rule)] hover:border-[var(--ink)]"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="larger sticker"
                      onClick={() => updateSelected((s) => ({ ...s, size: Math.min(420, s.size + 24) }))}
                      className="grid h-7 w-7 place-items-center rounded border border-[var(--rule)] hover:border-[var(--ink)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="meta mr-1 text-[11px] opacity-70">tilt</span>
                    <button
                      type="button"
                      aria-label="rotate counter-clockwise"
                      onClick={() => updateSelected((s) => ({ ...s, tilt: s.tilt - 10 }))}
                      className="grid h-7 w-7 place-items-center rounded border border-[var(--rule)] hover:border-[var(--ink)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="rotate clockwise"
                      onClick={() => updateSelected((s) => ({ ...s, tilt: s.tilt + 10 }))}
                      className="grid h-7 w-7 place-items-center rounded border border-[var(--rule)] hover:border-[var(--ink)]"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="remove sticker"
                    onClick={() => {
                      onUpdateConfig({ stickers: config.stickers.filter((s) => s.uid !== selectedSticker.uid) });
                      setSelectedUid(null);
                    }}
                    className="grid h-7 w-7 place-items-center rounded border border-[var(--rule)] text-[var(--pop)] hover:border-[var(--ink)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* details */}
            <div className="space-y-2">
              <p className="meta text-[11px] uppercase tracking-[0.14em] opacity-70">details</p>
              <input
                type="text"
                value={config.caption}
                onChange={(e) => onUpdateConfig({ caption: e.target.value })}
                placeholder="custom top note (optional)"
                maxLength={48}
                className="w-full rounded-lg border-2 border-[var(--rule)] bg-[var(--bg)] px-3 py-1.5 text-sm outline-none placeholder:text-[var(--ink)]/45 focus:border-[var(--ink)]"
              />
              <div className="flex flex-wrap gap-2">
                <label className="meta inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--rule)] bg-[var(--bg)] px-2.5 py-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={config.showHandle}
                    onChange={(e) => onUpdateConfig({ showHandle: e.target.checked })}
                    className="accent-[var(--pop)]"
                  />
                  show @handle
                </label>
                {kind === "stats" && (
                  <label className="meta inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--rule)] bg-[var(--bg)] px-2.5 py-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={config.showPersona}
                      onChange={(e) => onUpdateConfig({ showPersona: e.target.checked })}
                      className="accent-[var(--pop)]"
                    />
                    show listener type
                  </label>
                )}
              </div>
            </div>

            {/* export actions */}
            <div className="mt-auto flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={onDownload}
                disabled={busy !== null}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ink)] bg-[var(--accent)] px-4 text-sm font-bold text-[#221f1c] shadow-[3px_3px_0_var(--shadow)] transition-transform hover:-translate-y-0.5 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {busy ? "rendering…" : "download png"}
              </button>
              <button
                type="button"
                onClick={onCopy}
                disabled={copyState === "busy" || busy !== null}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg)] px-4 text-sm font-semibold text-[var(--ink)] shadow-[2px_3px_0_var(--shadow)] hover:opacity-85 disabled:opacity-50"
              >
                {copyState === "copied" ? <Check className="h-4 w-4 text-[var(--pop)]" /> : <Copy className="h-4 w-4" />}
                {copyState === "busy" ? "copying…" : copyState === "copied" ? "copied!" : copyState === "failed" ? "unavailable" : "copy"}
              </button>
              <button
                type="button"
                onClick={copyAltText}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ink)] bg-[var(--bg)] px-4 text-sm font-semibold text-[var(--ink)] shadow-[2px_3px_0_var(--shadow)] hover:opacity-85"
              >
                {altState === "copied" ? <Check className="h-4 w-4 text-[var(--pop)]" /> : <FileText className="h-4 w-4" />}
                {altState === "copied" ? "copied!" : altState === "failed" ? "unavailable" : "copy alt text"}
              </button>
              <a
                href={bskyIntent(handle)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-4 text-sm font-semibold text-[var(--bg)] shadow-[2px_3px_0_var(--shadow)] hover:opacity-85"
              >
                post on bluesky
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function useShare(d: WrappedData | null, handle: string) {
  const { isDark } = useTheme();
  const exportRef = useRef<HTMLDivElement | null>(null);
  const [openKind, setOpenKind] = useState<ShareKind | null>(null);
  const [busy, setBusy] = useState<ShareKind | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "busy" | "copied" | "failed">("idle");
  const [configs, setConfigs] = useState<Record<ShareKind, ShareConfig>>(() => ({
    summary: makeDefaultConfig("summary", isDark),
    artist: makeDefaultConfig("artist", isDark),
    song: makeDefaultConfig("song", isDark),
    stats: makeDefaultConfig("stats", isDark),
  }));

  const share = useCallback(
    (kind: ShareKind) => {
      if (!d) return;
      setCopyState("idle");
      setConfigs((prev) => ({
        ...prev,
        [kind]: { ...prev[kind], isDark },
      }));
      setOpenKind(kind);
    },
    [d, isDark],
  );

  const renderPngBlob = useCallback(async (): Promise<Blob> => {
    const el = exportRef.current;
    if (!el || !d) throw new Error("card not mounted");
    await document.fonts.ready;
    await Promise.all(
      Array.from(el.querySelectorAll("img")).map((img) =>
        img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r))),
      ),
    );
    const canvas = await html2canvas(el, {
      backgroundColor: null,
      scale: 1,
      width: W,
      height: H,
      useCORS: true,
      logging: false,
    });
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("couldn't render image");
    return blob;
  }, [d]);

  const downloadActive = useCallback(async () => {
    if (!openKind || !d) return;
    setBusy(openKind);
    try {
      const blob = await renderPngBlob();
      const file = new File([blob], `teal-${d.year}-${openKind}-${handle}.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ files: [file] }).catch(() => {});
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (err) {
      console.error("share image failed", err);
    } finally {
      setBusy(null);
    }
  }, [openKind, d, handle, renderPngBlob]);

  const copyActive = useCallback(async () => {
    if (!openKind || !d) return;
    setCopyState("busy");
    try {
      const blob = await renderPngBlob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopyState("copied");
      setTimeout(() => setCopyState((s) => (s === "copied" ? "idle" : s)), 2000);
    } catch (err) {
      console.error("copy image failed", err);
      setCopyState("failed");
      setTimeout(() => setCopyState((s) => (s === "failed" ? "idle" : s)), 2000);
    }
  }, [openKind, d, renderPngBlob]);

  const updateActiveConfig = useCallback(
    (patch: Partial<ShareConfig>) => {
      if (!openKind) return;
      setConfigs((prev) => ({
        ...prev,
        [openKind]: { ...prev[openKind], ...patch },
      }));
    },
    [openKind],
  );

  const cards =
    d && openKind ? (
      <>
        <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
          <ShareCardView
            d={d}
            handle={handle}
            kind={openKind}
            config={configs[openKind]}
            innerRef={(el) => {
              exportRef.current = el;
            }}
          />
        </div>
        <ShareStudioModal
          d={d}
          handle={handle}
          kind={openKind}
          config={configs[openKind]}
          busy={busy}
          copyState={copyState}
          onSelectKind={(k) => {
            setCopyState("idle");
            setOpenKind(k);
          }}
          onUpdateConfig={updateActiveConfig}
          onDownload={downloadActive}
          onCopy={copyActive}
          onClose={() => setOpenKind(null)}
        />
      </>
    ) : null;

  return { cards, share, busy };
}
