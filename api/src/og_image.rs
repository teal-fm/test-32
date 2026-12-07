//! Link-preview image for a personal wrapped: a 1200×630 take on the site's
//! summary share card (minutes, top five artists and top five songs).

use ab_glyph::{point, Font, FontRef, GlyphId, PxScale, ScaleFont};
use anyhow::Result;
use futures::future::join_all;
use image::{DynamicImage, GenericImageView, Rgba, RgbaImage};
use std::io::Cursor;
use std::sync::OnceLock;
use std::time::Duration;

const WIDTH: u32 = 1200;
const HEIGHT: u32 = 630;

// Dark "paper" mood from src/wrapped/ui.tsx.
const BG: [u8; 3] = [0x11, 0x12, 0x14];
const CARD: [u8; 3] = [0x1a, 0x1c, 0x20];
const INK: [u8; 3] = [0xf5, 0xf1, 0xe6];
const POP: [u8; 3] = [0x3a, 0xd1, 0xbe];
const ACCENT: [u8; 3] = [0xf7, 0xc9, 0x5c];

/// What the card shows. Image fields are `/images/...` paths (read from disk)
/// or absolute URLs.
pub struct OgCard {
    pub handle: String,
    pub year: u32,
    pub total_minutes: f64,
    pub total_plays: u32,
    pub avatar: Option<String>,
    pub artists: Vec<OgArtist>,
    pub tracks: Vec<OgTrack>,
}

pub struct OgArtist {
    pub name: String,
    pub plays: u32,
    pub image: Option<String>,
}

pub struct OgTrack {
    pub title: String,
    pub artist: String,
    pub release_mb_id: Option<String>,
}

struct Fonts {
    hand: FontRef<'static>,
    sans: FontRef<'static>,
}

fn fonts() -> &'static Fonts {
    static FONTS: OnceLock<Fonts> = OnceLock::new();
    FONTS.get_or_init(|| Fonts {
        hand: FontRef::try_from_slice(include_bytes!("../../public/fonts/RujisHandwritingFontV20-vrqZ.ttf"))
            .expect("handwriting font"),
        sans: FontRef::try_from_slice(include_bytes!("../../public/fonts/DMSans-Bold.ttf")).expect("DM Sans font"),
    })
}

fn http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .user_agent("teal-wrapped-api")
            .build()
            .expect("og http client")
    })
}

pub async fn generate_og_image(card: &OgCard) -> Result<Vec<u8>> {
    let artists: Vec<&OgArtist> = card.artists.iter().take(5).collect();
    let tracks: Vec<&OgTrack> = card.tracks.iter().take(5).collect();

    // Fetch every picture at once; each gets a hard cap so a slow host can't
    // hold up the crawler waiting on this response.
    let budget = Duration::from_secs(7);
    let avatar = async {
        match &card.avatar {
            Some(src) => tokio::time::timeout(budget, load_image(src)).await.ok().flatten(),
            None => None,
        }
    };
    let artist_imgs = join_all(artists.iter().map(|a| async move {
        match &a.image {
            Some(src) => tokio::time::timeout(budget, load_image(src)).await.ok().flatten(),
            None => None,
        }
    }));
    let covers = join_all(
        tracks
            .iter()
            .map(|t| async move { tokio::time::timeout(budget, cover_for(t)).await.ok().flatten() }),
    );
    let (avatar, artist_imgs, covers) = tokio::join!(avatar, artist_imgs, covers);

    let img = render(card, &artists, &tracks, avatar, artist_imgs, covers);
    let mut buffer = Vec::new();
    img.write_to(&mut Cursor::new(&mut buffer), image::ImageFormat::Png)?;
    Ok(buffer)
}

fn render(
    card: &OgCard,
    artists: &[&OgArtist],
    tracks: &[&OgTrack],
    avatar: Option<DynamicImage>,
    artist_imgs: Vec<Option<DynamicImage>>,
    covers: Vec<Option<DynamicImage>>,
) -> RgbaImage {
    let f = fonts();
    let mut img = RgbaImage::from_pixel(WIDTH, HEIGHT, rgba(BG, 255));

    // dot grid, like the site's ruled paper
    for y in (12..HEIGHT).step_by(24) {
        for x in (12..WIDTH).step_by(24) {
            blend_px(&mut img, x as i32, y as i32, INK, 0.07);
        }
    }

    // double-ruled frame
    stroke_round_rect(&mut img, 22.0, 22.0, WIDTH as f32 - 44.0, HEIGHT as f32 - 44.0, 26.0, 3.0, INK, 0.9);
    stroke_round_rect(&mut img, 32.0, 32.0, WIDTH as f32 - 64.0, HEIGHT as f32 - 64.0, 18.0, 1.2, INK, 0.25);

    // ── left: kicker, minutes, plays (block centered above the footer) ──
    let left_x = 66.0;
    let left_w = 330.0;
    let kicker = [format!("my {}", card.year), "year in music".to_string()];
    let minutes = group_thousands(card.total_minutes.round().max(0.0) as u64);
    let big = fit_size(&f.hand, &minutes, 150.0, left_w);
    let label_size = 56.0;
    let plays = format!("across {} plays", group_thousands(card.total_plays as u64));

    let block_h = 46.0 * 2.0 + 24.0 + big * 1.02 + label_size * 1.1 + 18.0 + 24.0;
    let mut y = 62.0 + ((510.0 - 62.0) - block_h).max(0.0) / 2.0;
    for line in &kicker {
        draw_text(&mut img, &[&f.hand], line, left_x, y, 40.0, POP);
        y += 46.0;
    }
    let num_y = y + 24.0;
    draw_text(&mut img, &[&f.hand], &minutes, left_x - 4.0, num_y, big, INK);

    let label_y = num_y + big * 1.02;
    let label_w = measure(&[&f.hand], "minutes", label_size);
    // highlighter swipe behind "minutes"
    fill_round_rect(&mut img, left_x - 8.0, label_y + label_size * 0.42, label_w + 18.0, label_size * 0.5, 6.0, ACCENT, 0.42);
    draw_text(&mut img, &[&f.hand], "minutes", left_x, label_y, label_size, INK);
    if card.total_plays > 0 {
        draw_text(&mut img, &[&f.sans], &plays, left_x, label_y + label_size * 1.1 + 18.0, 22.0, mix(INK, BG, 0.62));
    }

    // ── right: two lists ──
    let col_w = 338.0;
    let col_gap = 28.0;
    let col1 = 436.0;
    let col2 = col1 + col_w + col_gap;
    let title_y = 62.0;
    draw_text(&mut img, &[&f.hand], "top artists", col1, title_y, 36.0, POP);
    draw_text(&mut img, &[&f.hand], "top songs", col2, title_y, 36.0, POP);

    let row_y0 = 120.0;
    let row_h = 78.0;
    let thumb = 58.0;
    let muted = mix(INK, BG, 0.62);
    for (i, a) in artists.iter().enumerate() {
        let ry = row_y0 + row_h * i as f32;
        let x = rank_pill(&mut img, i + 1, col1, ry + thumb / 2.0);
        place_thumb(&mut img, artist_imgs.get(i).and_then(|o| o.as_ref()), &a.name, x, ry, thumb, true);
        let tx = x + thumb + 16.0;
        let tw = col1 + col_w - tx;
        draw_text(&mut img, &[&f.sans, &f.hand], &ellipsize(&[&f.sans, &f.hand], &a.name, 25.0, tw), tx, ry + 4.0, 25.0, INK);
        let sub = format!("{} plays", group_thousands(a.plays as u64));
        draw_text(&mut img, &[&f.sans], &sub, tx, ry + 35.0, 17.0, muted);
    }
    for (i, t) in tracks.iter().enumerate() {
        let ry = row_y0 + row_h * i as f32;
        let x = rank_pill(&mut img, i + 1, col2, ry + thumb / 2.0);
        place_thumb(&mut img, covers.get(i).and_then(|o| o.as_ref()), &t.title, x, ry, thumb, false);
        let tx = x + thumb + 16.0;
        let tw = col2 + col_w - tx;
        draw_text(&mut img, &[&f.sans, &f.hand], &ellipsize(&[&f.sans, &f.hand], &t.title, 25.0, tw), tx, ry + 4.0, 25.0, INK);
        draw_text(&mut img, &[&f.sans, &f.hand], &ellipsize(&[&f.sans, &f.hand], &t.artist, 17.0, tw), tx, ry + 35.0, 17.0, muted);
    }

    // ── footer ──
    let foot_y = 528.0;
    fill_rect(&mut img, 66.0, foot_y, WIDTH as f32 - 132.0, 2.0, INK, 0.28);
    let av = 50.0;
    let av_y = foot_y + 22.0;
    let mut hx = 66.0;
    if let Some(a) = &avatar {
        paste_masked(&mut img, a, hx, av_y, av, Shape::Circle);
        stroke_circle(&mut img, hx + av / 2.0, av_y + av / 2.0, av / 2.0, 3.0, INK);
        hx += av + 16.0;
    }
    let handle = format!("@{}", card.handle);
    let site = "yearinmusic.teal.fm";
    let site_w = measure(&[&f.sans], site, 22.0);
    let handle_max = WIDTH as f32 - 66.0 - site_w - 40.0 - hx;
    draw_text(&mut img, &[&f.sans, &f.hand], &ellipsize(&[&f.sans, &f.hand], &handle, 26.0, handle_max), hx, av_y + 9.0, 26.0, INK);
    draw_text(&mut img, &[&f.sans], site, WIDTH as f32 - 66.0 - site_w, av_y + 13.0, 22.0, mix(INK, BG, 0.7));

    img
}

/// Rank pill like the share card's "01" badges; returns the x where the thumbnail starts.
fn rank_pill(img: &mut RgbaImage, rank: usize, x: f32, cy: f32) -> f32 {
    let f = fonts();
    let label = format!("{rank:02}");
    let size = 17.0;
    // fixed width so every row's thumbnail lines up
    let w = measure(&[&f.sans], "00", size) + 18.0;
    let lw = measure(&[&f.sans], &label, size);
    let h = 28.0;
    stroke_round_rect(img, x, cy - h / 2.0, w, h, h / 2.0, 2.0, INK, 0.9);
    draw_text(img, &[&f.sans], &label, x + (w - lw) / 2.0, cy - size * 0.62, size, POP);
    x + w + 12.0
}

fn place_thumb(img: &mut RgbaImage, src: Option<&DynamicImage>, label: &str, x: f32, y: f32, size: f32, round: bool) {
    let shape = if round { Shape::Circle } else { Shape::Rounded(10.0) };
    match src {
        Some(pic) => paste_masked(img, pic, x, y, size, shape),
        None => {
            match shape {
                Shape::Circle => fill_circle(img, x + size / 2.0, y + size / 2.0, size / 2.0, CARD, 1.0),
                Shape::Rounded(r) => fill_round_rect(img, x, y, size, size, r, CARD, 1.0),
            }
            let f = fonts();
            let text = initials(label);
            let ts = 22.0;
            let tw = measure(&[&f.hand, &f.sans], &text, ts);
            draw_text(img, &[&f.hand, &f.sans], &text, x + (size - tw) / 2.0, y + size / 2.0 - ts * 0.6, ts, POP);
        }
    }
    match shape {
        Shape::Circle => stroke_circle(img, x + size / 2.0, y + size / 2.0, size / 2.0, 3.0, INK),
        Shape::Rounded(r) => stroke_round_rect(img, x, y, size, size, r, 3.0, INK, 1.0),
    }
}

fn initials(name: &str) -> String {
    let s: String = name
        .split_whitespace()
        .filter_map(|w| w.chars().find(|c| c.is_alphanumeric()))
        .take(2)
        .flat_map(|c| c.to_uppercase())
        .collect();
    if s.is_empty() { "♪".into() } else { s }
}

fn group_thousands(n: u64) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

/* ───────────── images ───────────── */

async fn load_image(src: &str) -> Option<DynamicImage> {
    let bytes = if let Some(file) = src.strip_prefix("/images/") {
        if file.contains("..") || file.contains('/') {
            return None;
        }
        tokio::fs::read(format!("./images/{file}")).await.ok()?
    } else {
        let res = http().get(src).send().await.ok()?.error_for_status().ok()?;
        res.bytes().await.ok()?.to_vec()
    };
    image::load_from_memory(&bytes).ok()
}

/// Album art: Cover Art Archive by release MBID, then the iTunes Search API.
async fn cover_for(t: &OgTrack) -> Option<DynamicImage> {
    if let Some(id) = t.release_mb_id.as_deref().map(bare_mbid).filter(|s| !s.is_empty()) {
        if let Some(img) = load_image(&format!("https://coverartarchive.org/release/{id}/front-250")).await {
            return Some(img);
        }
    }
    let url = itunes_cover_url(&t.title, &t.artist).await?;
    load_image(&url).await
}

fn bare_mbid(id: &str) -> &str {
    let id = id.trim();
    id.strip_prefix("mbid:").unwrap_or(id).trim()
}

fn norm(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).flat_map(|c| c.to_lowercase()).collect()
}

/// "EQ, umru & Milkfish" → "EQ" (matches `leadArtist` in src/wrapped/ui.tsx).
fn lead_artist(artist: &str) -> &str {
    let lower = artist.to_lowercase();
    let mut cut = artist.len();
    for sep in [",", "&", " feat.", " feat ", " ft.", " ft ", " x ", " with "] {
        if let Some(i) = lower.find(sep) {
            cut = cut.min(i);
        }
    }
    let lead = artist[..cut].trim();
    if lead.is_empty() { artist.trim() } else { lead }
}

/// Drops "(feat. …)" / "[Remix]" parts for looser title matching.
fn bare_title(s: &str) -> String {
    let mut out = String::new();
    let mut depth = 0i32;
    for c in s.chars() {
        match c {
            '(' | '[' => depth += 1,
            ')' | ']' => depth = (depth - 1).max(0),
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    norm(&out)
}

#[derive(serde::Deserialize)]
struct ItunesSearch {
    #[serde(default)]
    results: Vec<ItunesResult>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItunesResult {
    artist_name: Option<String>,
    track_name: Option<String>,
    artwork_url100: Option<String>,
}

async fn itunes_cover_url(title: &str, artist: &str) -> Option<String> {
    let lead = lead_artist(artist);
    let want_artist = norm(lead);
    if want_artist.is_empty() {
        return None;
    }
    let want_title = norm(title);
    let want_bare = bare_title(title);

    let search = |term: String| async move {
        let res = http()
            .get("https://itunes.apple.com/search")
            .query(&[("media", "music"), ("entity", "song"), ("limit", "10"), ("term", term.as_str())])
            .send()
            .await
            .ok()?;
        res.json::<ItunesSearch>().await.ok()
    };
    let pick = |found: ItunesSearch| {
        found
            .results
            .into_iter()
            .filter_map(|r| {
                let a = r.artist_name.as_deref().unwrap_or("");
                if norm(a) != want_artist && norm(lead_artist(a)) != want_artist {
                    return None;
                }
                let name = r.track_name.as_deref().unwrap_or("");
                let score = if norm(name) == want_title {
                    2
                } else if !want_bare.is_empty() && bare_title(name) == want_bare {
                    1
                } else {
                    return None;
                };
                Some((score, r.artwork_url100?))
            })
            .max_by_key(|(s, _)| *s)
            .map(|(_, u)| u.replace("/100x100bb.", "/300x300bb."))
    };

    if let Some(url) = search(format!("{lead} {title}")).await.and_then(pick) {
        return Some(url);
    }
    // iTunes search chokes on long remix/feature titles; retry without the bracketed part.
    let short: String = {
        let mut out = String::new();
        let mut depth = 0i32;
        for c in title.chars() {
            match c {
                '(' | '[' => depth += 1,
                ')' | ']' => depth = (depth - 1).max(0),
                _ if depth == 0 => out.push(c),
                _ => {}
            }
        }
        out.trim().to_string()
    };
    if !short.is_empty() && short != title.trim() {
        return search(format!("{lead} {short}")).await.and_then(pick);
    }
    None
}

/* ───────────── text ───────────── */

/// Picks the first font that has a glyph for `c`; characters no font covers are skipped.
fn glyph_for<'a>(fonts: &[&'a FontRef<'static>], c: char) -> Option<(&'a FontRef<'static>, GlyphId)> {
    fonts.iter().find_map(|f| {
        let id = f.glyph_id(c);
        (id.0 != 0).then_some((*f, id))
    })
}

fn measure(fonts: &[&FontRef<'static>], text: &str, size: f32) -> f32 {
    let scale = PxScale::from(size);
    let mut w = 0.0;
    let mut last: Option<(*const FontRef<'static>, GlyphId)> = None;
    for c in text.chars() {
        let Some((font, id)) = glyph_for(fonts, c) else { continue };
        let sf = font.as_scaled(scale);
        if let Some((lf, lid)) = last {
            if std::ptr::eq(lf, font) {
                w += sf.kern(lid, id);
            }
        }
        w += sf.h_advance(id);
        last = Some((font as *const _, id));
    }
    w
}

/// Draws one line of text with its top at `y`.
fn draw_text(img: &mut RgbaImage, fonts: &[&FontRef<'static>], text: &str, x: f32, y: f32, size: f32, color: [u8; 3]) {
    let scale = PxScale::from(size);
    // Share one baseline across fonts: use the primary font's ascent.
    let baseline = y + fonts[0].as_scaled(scale).ascent();
    let mut pen = x;
    let mut last: Option<(*const FontRef<'static>, GlyphId)> = None;
    for c in text.chars() {
        let Some((font, id)) = glyph_for(fonts, c) else { continue };
        let sf = font.as_scaled(scale);
        if let Some((lf, lid)) = last {
            if std::ptr::eq(lf, font) {
                pen += sf.kern(lid, id);
            }
        }
        let glyph = id.with_scale_and_position(scale, point(pen, baseline));
        if let Some(outline) = font.outline_glyph(glyph) {
            let bb = outline.px_bounds();
            outline.draw(|gx, gy, cov| {
                blend_px(img, bb.min.x as i32 + gx as i32, bb.min.y as i32 + gy as i32, color, cov.clamp(0.0, 1.0));
            });
        }
        pen += sf.h_advance(id);
        last = Some((font as *const _, id));
    }
}

fn ellipsize(fonts: &[&FontRef<'static>], text: &str, size: f32, max_w: f32) -> String {
    if measure(fonts, text, size) <= max_w {
        return text.to_string();
    }
    let chars: Vec<char> = text.chars().collect();
    let mut n = chars.len();
    while n > 0 {
        let s: String = chars[..n].iter().collect::<String>().trim_end().to_string() + "…";
        if measure(fonts, &s, size) <= max_w {
            return s;
        }
        n -= 1;
    }
    "…".into()
}

fn fit_size(font: &FontRef<'static>, text: &str, max_size: f32, max_w: f32) -> f32 {
    let w = measure(&[font], text, max_size);
    if w <= max_w { max_size } else { (max_size * max_w / w).floor() }
}

/* ───────────── shapes ───────────── */

#[derive(Clone, Copy)]
enum Shape {
    Circle,
    Rounded(f32),
}

fn rgba(c: [u8; 3], a: u8) -> Rgba<u8> {
    Rgba([c[0], c[1], c[2], a])
}

fn mix(a: [u8; 3], b: [u8; 3], t: f32) -> [u8; 3] {
    let m = |x: u8, y: u8| (x as f32 * t + y as f32 * (1.0 - t)).round() as u8;
    [m(a[0], b[0]), m(a[1], b[1]), m(a[2], b[2])]
}

fn blend_px(img: &mut RgbaImage, x: i32, y: i32, c: [u8; 3], alpha: f32) {
    if x < 0 || y < 0 || x >= img.width() as i32 || y >= img.height() as i32 || alpha <= 0.0 {
        return;
    }
    let p = img.get_pixel_mut(x as u32, y as u32);
    let a = alpha.min(1.0);
    for i in 0..3 {
        p[i] = (p[i] as f32 * (1.0 - a) + c[i] as f32 * a).round() as u8;
    }
}

/// Signed distance from (px, py) to a rounded rectangle (negative inside).
fn sd_round_rect(px: f32, py: f32, x: f32, y: f32, w: f32, h: f32, r: f32) -> f32 {
    let r = r.min(w / 2.0).min(h / 2.0);
    let cx = x + w / 2.0;
    let cy = y + h / 2.0;
    let qx = (px - cx).abs() - (w / 2.0 - r);
    let qy = (py - cy).abs() - (h / 2.0 - r);
    let outside = (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt();
    outside + qx.max(qy).min(0.0) - r
}

fn bounds(x: f32, y: f32, w: f32, h: f32, pad: f32) -> (i32, i32, i32, i32) {
    (
        (x - pad).floor() as i32,
        (y - pad).floor() as i32,
        (x + w + pad).ceil() as i32,
        (y + h + pad).ceil() as i32,
    )
}

fn fill_rect(img: &mut RgbaImage, x: f32, y: f32, w: f32, h: f32, c: [u8; 3], alpha: f32) {
    fill_round_rect(img, x, y, w, h, 0.0, c, alpha);
}

fn fill_round_rect(img: &mut RgbaImage, x: f32, y: f32, w: f32, h: f32, r: f32, c: [u8; 3], alpha: f32) {
    let (x0, y0, x1, y1) = bounds(x, y, w, h, 1.0);
    for py in y0..y1 {
        for px in x0..x1 {
            let d = sd_round_rect(px as f32 + 0.5, py as f32 + 0.5, x, y, w, h, r);
            blend_px(img, px, py, c, (0.5 - d).clamp(0.0, 1.0) * alpha);
        }
    }
}

fn stroke_round_rect(img: &mut RgbaImage, x: f32, y: f32, w: f32, h: f32, r: f32, width: f32, c: [u8; 3], alpha: f32) {
    let (x0, y0, x1, y1) = bounds(x, y, w, h, width + 1.0);
    for py in y0..y1 {
        for px in x0..x1 {
            let d = sd_round_rect(px as f32 + 0.5, py as f32 + 0.5, x, y, w, h, r).abs();
            blend_px(img, px, py, c, (width / 2.0 + 0.5 - d).clamp(0.0, 1.0) * alpha);
        }
    }
}

fn fill_circle(img: &mut RgbaImage, cx: f32, cy: f32, r: f32, c: [u8; 3], alpha: f32) {
    fill_round_rect(img, cx - r, cy - r, r * 2.0, r * 2.0, r, c, alpha);
}

fn stroke_circle(img: &mut RgbaImage, cx: f32, cy: f32, r: f32, width: f32, c: [u8; 3]) {
    stroke_round_rect(img, cx - r, cy - r, r * 2.0, r * 2.0, r, width, c, 1.0);
}

/// Draws `pic` center-cropped to a `size`×`size` square, clipped to `shape`.
fn paste_masked(img: &mut RgbaImage, pic: &DynamicImage, x: f32, y: f32, size: f32, shape: Shape) {
    let s = size.round() as u32;
    let square = cover_square(pic, s);
    let r = match shape {
        Shape::Circle => size / 2.0,
        Shape::Rounded(r) => r,
    };
    let ox = x.round() as i32;
    let oy = y.round() as i32;
    for (px, py, p) in square.enumerate_pixels() {
        let d = sd_round_rect(px as f32 + 0.5, py as f32 + 0.5, 0.0, 0.0, size, size, r);
        let cov = (0.5 - d).clamp(0.0, 1.0) * (p[3] as f32 / 255.0);
        blend_px(img, ox + px as i32, oy + py as i32, [p[0], p[1], p[2]], cov);
    }
}

fn cover_square(pic: &DynamicImage, s: u32) -> RgbaImage {
    let (w, h) = pic.dimensions();
    let side = w.min(h).max(1);
    let cropped = pic.crop_imm((w - side) / 2, (h - side) / 2, side, side);
    cropped.resize_exact(s, s, image::imageops::FilterType::Lanczos3).to_rgba8()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn helpers() {
        assert_eq!(group_thousands(55995), "55,995");
        assert_eq!(group_thousands(999), "999");
        assert_eq!(lead_artist("EQ, umru & Milkfish"), "EQ");
        assert_eq!(lead_artist("FKA twigs & Lil Yachty"), "FKA twigs");
        assert_eq!(bare_title("Perfect self (feat. Ninajirachi)"), "perfectself");
        assert_eq!(initials("Jane Remover"), "JR");
        assert_eq!(initials("…"), "♪");
        let f = fonts();
        let long = ellipsize(&[&f.sans], "7’Mix (umru & Milkfish “2’Mix” Remix)", 25.0, 200.0);
        assert!(long.ends_with('…') && measure(&[&f.sans], &long, 25.0) <= 200.0);
        // characters no font covers are skipped, not drawn as boxes or panics
        let mut img = RgbaImage::new(200, 50);
        draw_text(&mut img, &[&f.sans, &f.hand], "宇多田ヒカル", 0.0, 0.0, 20.0, INK);

        // an empty year (new user) still renders
        let empty = OgCard {
            handle: "a-very-long-handle-for-someone.example.bsky.social".into(),
            year: 2026,
            total_minutes: 3.0,
            total_plays: 1,
            avatar: None,
            artists: vec![],
            tracks: vec![],
        };
        let out = render(&empty, &[], &[], None, vec![], vec![]);
        assert_eq!(out.dimensions(), (WIDTH, HEIGHT));
    }

    /// Renders a sample card with real images: `cargo test --lib og_image -- --ignored`.
    #[tokio::test]
    #[ignore]
    async fn render_sample() {
        let dz = |id: &str| Some(format!("https://cdn-images.dzcdn.net/images/artist/{id}/500x500-000000-80-0-0.jpg"));
        let card = OgCard {
            handle: "mmatt.net".into(),
            year: 2026,
            total_minutes: 55995.0,
            total_plays: 17321,
            avatar: dz("ebd6b5e5a0b0f178163005de1869767b"),
            artists: vec![
                OgArtist { name: "Jane Remover".into(), plays: 866, image: dz("ebd6b5e5a0b0f178163005de1869767b") },
                OgArtist { name: "underscores".into(), plays: 702, image: dz("30a62c4adfc14aa4d8ddbc21c4690d27") },
                OgArtist { name: "Charli xcx".into(), plays: 535, image: None },
                OgArtist { name: "Bladee".into(), plays: 389, image: dz("d502fdda3c318e4955383c0ebfd86bad") },
                OgArtist { name: "Ninajirachi and a very long name indeed".into(), plays: 324, image: dz("c4dc2676b8b1aa0c679d614deb66bcdf") },
            ],
            tracks: vec![
                OgTrack { title: "Do It".into(), artist: "Jane Remover".into(), release_mb_id: None },
                OgTrack { title: "Creep".into(), artist: "Frost Children".into(), release_mb_id: None },
                OgTrack { title: "7’Mix (umru & Milkfish “2’Mix” Remix)".into(), artist: "EQ, umru & Milkfish".into(), release_mb_id: None },
                OgTrack { title: "Hollywood Forever".into(), artist: "underscores".into(), release_mb_id: None },
                OgTrack { title: "zzqx nothing matches".into(), artist: "nobody real".into(), release_mb_id: None },
            ],
        };
        let t = std::time::Instant::now();
        let png = generate_og_image(&card).await.unwrap();
        eprintln!("rendered in {:?}", t.elapsed());
        let out = std::env::var("OG_SAMPLE").unwrap_or_else(|_| "og-sample.png".into());
        std::fs::write(&out, png).unwrap();
    }
}
