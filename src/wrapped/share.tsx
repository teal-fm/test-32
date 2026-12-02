import html2canvas from "html2canvas-pro";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { artistImage, bareMbid, derive, SITE, type WrappedData } from "./data";
import { DARK_MOODS, LIGHT_MOODS, useTheme, type Mood } from "./ui";

export type ShareKind = "summary" | "artist" | "song" | "stats";

const W = 1080;
const H = 1350;

const DISPLAY_FONT = '"Marauder Display", Georgia, serif';
const BODY_FONT = '"Uncut Sans", sans-serif';
const MONO_FONT = '"Uncut Plan8", monospace';

/** Plain-CSS card shell: html2canvas can't read container units or color-mix. */
function Card({
  mood,
  isDark,
  innerRef,
  children,
}: {
  mood: Mood;
  isDark: boolean;
  innerRef: (el: HTMLDivElement | null) => void;
  children: ReactNode;
}) {
  const palette = isDark ? DARK_MOODS : LIGHT_MOODS;
  const m = palette[mood];
  return (
    <div
      ref={innerRef}
      className="share-card relative flex flex-col overflow-hidden"
      style={{
        width: W,
        height: H,
        padding: 72,
        background: m.bg,
        color: m.ink,
        fontFamily: BODY_FONT,
      }}
    >
      {children}
    </div>
  );
}

const big = (size: number, extra?: CSSProperties): CSSProperties => ({
  fontFamily: DISPLAY_FONT,
  fontSize: size,
  fontWeight: 400,
  lineHeight: 1,
  letterSpacing: "-0.015em",
  ...extra,
});

const label: CSSProperties = {
  fontFamily: MONO_FONT,
  fontSize: 24,
  fontWeight: 600,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
};

function Footer({ handle, avatar, ink }: { handle: string; avatar?: string; ink: string }) {
  return (
    <div className="mt-auto flex items-center justify-between" style={{ borderTop: `3px solid ${ink}`, paddingTop: 28 }}>
      <div className="flex items-center" style={{ gap: 18 }}>
        {avatar && <img src={avatar} alt="" crossOrigin="anonymous" style={{ width: 64, height: 64, borderRadius: 999, objectFit: "cover" }} />}
        <span style={{ fontFamily: MONO_FONT, fontSize: 30, fontWeight: 600 }}>@{handle}</span>
      </div>
      <span style={{ fontFamily: MONO_FONT, fontSize: 28, fontWeight: 600 }}>{SITE}</span>
    </div>
  );
}

function coverUrl(id?: string) {
  const bare = bareMbid(id);
  return bare ? `https://coverartarchive.org/release/${bare}/front-500` : undefined;
}

function ShareCards({ d, handle, refs }: { d: WrappedData; handle: string; refs: React.MutableRefObject<Partial<Record<ShareKind, HTMLDivElement | null>>> }) {
  const { isDark } = useTheme();
  const palette = isDark ? DARK_MOODS : LIGHT_MOODS;
  const x = derive(d);
  const a = d.top_artists[0];
  const t = d.top_tracks[0];
  const set = (k: ShareKind) => (el: HTMLDivElement | null) => {
    refs.current[k] = el;
  };
  const h = Math.floor(d.longest_session_minutes / 60);
  const mm = Math.round(d.longest_session_minutes % 60);

  return (
    <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, pointerEvents: "none" }}>
      {/* top fives */}
      <Card mood="teal" isDark={isDark} innerRef={set("summary")}>
        <p style={label}>my {d.year} year in music</p>
        <p style={big(220, { marginTop: 28 })}>{Math.round(d.total_minutes).toLocaleString()}</p>
        <p style={big(80, { marginTop: 6 })}>minutes</p>
        <div className="grid grid-cols-2" style={{ gap: 48, marginTop: 72 }}>
          {[
            { title: "top artists", rows: d.top_artists.slice(0, 5).map((r) => r.name) },
            { title: "top songs", rows: d.top_tracks.slice(0, 5).map((r) => r.title) },
          ].map((c) => (
            <div key={c.title} style={{ minWidth: 0 }}>
              <p style={{ ...label, marginBottom: 22, background: palette.teal.ink, color: palette.teal.pop, display: "inline-block", padding: "6px 16px", borderRadius: 999 }}>{c.title}</p>
              {c.rows.map((r, i) => (
                <p key={r + i} style={{ fontFamily: DISPLAY_FONT, fontSize: 40, fontWeight: 500, lineHeight: 1.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", letterSpacing: "-0.015em" }}>
                  <span style={{ fontFamily: MONO_FONT, fontSize: 28, opacity: 0.65, marginRight: 14 }}>{String(i + 1).padStart(2, "0")}</span>
                  {r}
                </p>
              ))}
            </div>
          ))}
        </div>
        <Footer handle={handle} avatar={d.profile_picture} ink={palette.teal.ink} />
      </Card>

      {/* top artist */}
      {a && (
        <Card mood="coral" isDark={isDark} innerRef={set("artist")}>
          <p style={label}>my #1 artist of {d.year}</p>
          <div style={{ marginTop: 56, display: "flex", justifyContent: "center" }}>
            {artistImage(a) ? (
              <img src={artistImage(a)} alt="" crossOrigin="anonymous" style={{ width: 620, height: 620, objectFit: "cover", borderRadius: 32, border: `6px solid ${palette.coral.ink}`, transform: "rotate(-2deg)" }} />
            ) : (
              <div style={{ width: 620, height: 620, borderRadius: 32, border: `6px solid ${palette.coral.ink}`, background: palette.paper.bg, color: palette.paper.ink, display: "grid", placeItems: "center", transform: "rotate(-2deg)", ...big(220) }}>
                {a.name.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>
          <p style={big(a.name.length > 14 ? 96 : 136, { marginTop: 56, wordBreak: "break-word" })}>{a.name}</p>
          <p style={{ fontFamily: MONO_FONT, fontSize: 38, fontWeight: 600, marginTop: 22 }}>
            {Math.round(a.minutes / 60).toLocaleString()} hours · {a.plays.toLocaleString()} plays
          </p>
          <Footer handle={handle} avatar={d.profile_picture} ink={palette.coral.ink} />
        </Card>
      )}

      {/* song of the year */}
      {t && (
        <Card mood="ink" isDark={isDark} innerRef={set("song")}>
          <p style={label}>my song of {d.year}</p>
          <div style={{ position: "relative", marginTop: 56, width: 600, height: 600 }}>
            <div style={{ position: "absolute", left: 230, top: 0, width: 600, height: 600, borderRadius: 999, background: "#111", display: "grid", placeItems: "center" }}>
              <div style={{ width: 200, height: 200, borderRadius: 999, background: palette.ink.pop }} />
            </div>
            {coverUrl(t.release_mb_id) ? (
              <img src={coverUrl(t.release_mb_id)} alt="" crossOrigin="anonymous" style={{ position: "relative", width: 600, height: 600, objectFit: "cover", borderRadius: 20, border: `6px solid ${palette.ink.ink}` }} />
            ) : (
              <div style={{ position: "relative", width: 600, height: 600, borderRadius: 20, border: `6px solid ${palette.ink.ink}`, background: "#111", color: palette.ink.pop, display: "grid", placeItems: "center", ...big(200) }}>♪</div>
            )}
          </div>
          <p style={big(t.title.length > 18 ? 90 : 124, { marginTop: 60, wordBreak: "break-word" })}>{t.title}</p>
          <p style={{ fontSize: 44, fontWeight: 600, marginTop: 18 }}>{t.artist}</p>
          <p style={{ fontFamily: MONO_FONT, fontSize: 36, fontWeight: 600, marginTop: 12, color: palette.ink.pop }}>{t.plays.toLocaleString()} plays</p>
          <Footer handle={handle} avatar={d.profile_picture} ink={palette.ink.ink} />
        </Card>
      )}

      {/* stats */}
      <Card mood="yellow" isDark={isDark} innerRef={set("stats")}>
        <p style={label}>my {d.year} in numbers</p>
        <div className="grid grid-cols-2" style={{ gap: "56px 48px", marginTop: 64 }}>
          {[
            { v: Math.round(d.total_minutes).toLocaleString(), k: "minutes" },
            { v: d.total_plays.toLocaleString(), k: "plays" },
            { v: d.new_artists_count.toLocaleString(), k: "artists" },
            { v: `${d.longest_streak}`, k: "day streak" },
            { v: h > 0 ? `${h}h ${mm}m` : `${mm}m`, k: "longest session" },
            { v: `${Math.round(d.listening_diversity * 100)}%`, k: "unique songs" },
          ].map((s) => (
            <div key={s.k} style={{ borderTop: `3px solid ${palette.yellow.ink}`, paddingTop: 22 }}>
              <p style={big(s.v.length > 7 ? 98 : 122)}>{s.v}</p>
              <p style={{ ...label, marginTop: 14 }}>{s.k}</p>
            </div>
          ))}
        </div>
        <p style={{ ...big(72), marginTop: 64 }}>
          certified <span style={{ background: palette.yellow.ink, color: palette.yellow.bg, padding: "2px 16px", borderRadius: 12 }}>{x.persona.name}</span>
        </p>
        <Footer handle={handle} avatar={d.profile_picture} ink={palette.yellow.ink} />
      </Card>
    </div>
  );
}

export function useShare(d: WrappedData | null, handle: string) {
  const refs = useRef<Partial<Record<ShareKind, HTMLDivElement | null>>>({});
  const [busy, setBusy] = useState<ShareKind | null>(null);

  const share = async (kind: ShareKind) => {
    const el = refs.current[kind];
    if (!el || !d) return;
    setBusy(kind);
    try {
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
      const file = new File([blob], `teal-${d.year}-${kind}-${handle}.png`, { type: "image/png" });

      // phones: hand it to the share sheet; everywhere else: download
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
  };

  const cards = d ? <ShareCards d={d} handle={handle} refs={refs} /> : null;
  return { cards, share, busy };
}
