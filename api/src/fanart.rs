use reqwest::Client;
use serde::Deserialize;
use sqlx::PgPool;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::fs;
use tokio::io::AsyncWriteExt;

#[derive(Debug, Deserialize)]
struct FanartResponse {
    #[serde(default)]
    artistthumb: Vec<ArtistThumb>,
}

#[derive(Debug, Deserialize)]
struct ArtistThumb {
    url: String,
}

#[derive(Debug, Deserialize)]
struct SpotifySearchResponse {
    artists: SpotifyArtists,
}

#[derive(Debug, Deserialize)]
struct SpotifyArtists {
    items: Vec<SpotifyArtist>,
}

#[derive(Debug, Deserialize)]
struct SpotifyArtist {
    images: Vec<SpotifyImage>,
}

#[derive(Debug, Deserialize)]
struct SpotifyImage {
    url: String,
    height: u32,
    width: u32,
}

#[derive(Debug, Deserialize)]
struct SpotifyTokenResponse {
    access_token: String,
}

/// Bumped when lookup sources change. Hits and misses recorded under another
/// version are looked up again, and new files get new names so browsers and
/// CDNs don't keep serving the old photo.
const SOURCE_VERSION: &str = "v3";
/// How long a miss under the current sources is trusted before trying again.
const MISS_TTL_SECS: i64 = 24 * 60 * 60;
/// How long a found image is kept before refreshing.
const HIT_TTL_SECS: i64 = 30 * 24 * 60 * 60;

/// Cache key for an artist: the bare MusicBrainz ID when there is one,
/// otherwise `name:<normalized name>`.
fn cache_key(mb_id: Option<&str>, artist_name: &str) -> String {
    match mb_id
        .map(|id| id.trim())
        .map(|id| id.strip_prefix("mbid:").unwrap_or(id).trim())
        .filter(|id| !id.is_empty())
    {
        Some(id) => id.to_string(),
        None => format!("name:{}", normalize_name(artist_name)),
    }
}

/// Lowercased letters and digits only, so "Underscores" matches "underscores"
/// and "Charli XCX" matches "Charli xcx".
fn normalize_name(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(|c| c.to_lowercase())
        .collect()
}

/// A filesystem-safe file stem for a cache key (MBIDs are already safe).
fn file_stem(key: &str) -> String {
    if key.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return key.to_string();
    }
    // FNV-1a: stable across builds, unlike std's DefaultHasher.
    let mut h: u64 = 0xcbf29ce484222325;
    for b in key.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("n-{h:016x}")
}

/// Finds a photo for an artist, preferring the sources with the most current
/// press photos: Apple Music, then Deezer, then fanart.tv (by MusicBrainz ID),
/// then Spotify. Found images are stored under ./images.
pub async fn get_artist_image(
    pool: &PgPool,
    mb_id: Option<&str>,
    artist_name: &str,
    spotify_client_id: &str,
    spotify_client_secret: &str,
    fanart_api_key: &str,
) -> Result<Option<String>, anyhow::Error> {
    let key = cache_key(mb_id, artist_name);
    if key == "name:" {
        return Ok(None);
    }
    let mbid = (!key.starts_with("name:")).then_some(key.as_str());

    match check_cache(pool, &key).await? {
        Cached::Hit(path) => {
            tracing::debug!("using cached image for {}: {}", artist_name, path);
            return Ok(Some(path));
        }
        Cached::Miss => return Ok(None),
        Cached::Unknown => {}
    }

    let client = Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent("Mozilla/5.0 (compatible; teal-wrapped-api)")
        .build()?;
    let mut found: Option<(String, &str)> = None;

    match fetch_apple_image(&client, artist_name).await {
        Ok(Some(url)) => found = Some((url, "apple")),
        Ok(None) => tracing::debug!("no apple music image found for {}", artist_name),
        Err(e) => tracing::warn!("apple music fetch error for {}: {}", artist_name, e),
    }

    if found.is_none() {
        match fetch_deezer_image(&client, artist_name).await {
            Ok(Some(url)) => found = Some((url, "deezer")),
            Ok(None) => tracing::debug!("no deezer image found for {}", artist_name),
            Err(e) => tracing::warn!("deezer fetch error for {}: {}", artist_name, e),
        }
    }

    if found.is_none() {
        if let Some(id) = mbid {
            if !fanart_api_key.is_empty() {
                match fetch_fanart_image(&client, id, fanart_api_key).await {
                    Ok(Some(url)) => found = Some((url, "fanart")),
                    Ok(None) => {}
                    Err(e) => tracing::warn!("fanart fetch error for {}: {}", artist_name, e),
                }
            }
        }
    }

    // Spotify's search has returned 403 for this app since 2026-04; kept last
    // in case access comes back.
    if found.is_none() && !spotify_client_id.is_empty() && !spotify_client_secret.is_empty() {
        match fetch_spotify_image(&client, artist_name, spotify_client_id, spotify_client_secret).await {
            Ok(Some(url)) => found = Some((url, "spotify")),
            Ok(None) => tracing::debug!("no spotify image found for {}", artist_name),
            Err(e) => tracing::warn!("spotify fetch error for {}: {}", artist_name, e),
        }
    }

    if let Some((url, source)) = found {
        let stem = format!("{}-{SOURCE_VERSION}", file_stem(&key));
        match download_and_store_image(&client, &stem, &url).await {
            Ok(local_path) => {
                tracing::info!("found {} image for {}", source, artist_name);
                cache_image(pool, &key, Some(&local_path), &format!("{source}:{SOURCE_VERSION}")).await?;
                return Ok(Some(local_path));
            }
            Err(e) => tracing::warn!("failed to download image for {}: {}", artist_name, e),
        }
    }

    cache_image(pool, &key, None, &format!("none:{SOURCE_VERSION}")).await?;
    Ok(None)
}

#[derive(Debug, Deserialize)]
struct ItunesArtistSearch {
    #[serde(default)]
    results: Vec<ItunesArtist>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItunesArtist {
    artist_name: String,
    artist_link_url: Option<String>,
}

/// Apple Music has the most current artist photos, but no public API for
/// them: find the artist with the iTunes Search API, then read the photo
/// from their Apple Music page's og:image. Only Apple's artist-photo assets
/// (AMCArtistImages, Features) are used; other og:images are album art.
async fn fetch_apple_image(client: &Client, artist_name: &str) -> Result<Option<String>, anyhow::Error> {
    let wanted = normalize_name(artist_name);
    if wanted.is_empty() {
        return Ok(None);
    }
    let response = client
        .get("https://itunes.apple.com/search")
        .query(&[("entity", "musicArtist"), ("limit", "5"), ("term", artist_name)])
        .send()
        .await?;
    if !response.status().is_success() {
        return Ok(None);
    }
    let search: ItunesArtistSearch = response.json().await?;
    let Some(link) = search
        .results
        .into_iter()
        .find(|a| normalize_name(&a.artist_name) == wanted)
        .and_then(|a| a.artist_link_url)
    else {
        return Ok(None);
    };
    let link = link.split('?').next().unwrap_or(&link);

    let page = client.get(link).send().await?;
    if !page.status().is_success() {
        return Ok(None);
    }
    let html = page.text().await?;
    Ok(apple_og_image(&html).and_then(|u| apple_square_photo(&u)))
}

fn apple_og_image(html: &str) -> Option<String> {
    let at = html.find(r#"property="og:image""#)?;
    let tag_start = html[..at].rfind('<')?;
    let tag = &html[tag_start..at + html[at..].find('>')?];
    let content = tag.split(r#"content=""#).nth(1)?;
    Some(content[..content.find('"')?].replace("&amp;", "&"))
}

/// `…/AMCArtistImages221/…/x.png/1200x630cw.png` → `…/x.png/1000x1000bb.jpg`
/// (the og:image is a circle-cropped social card; `bb` is the plain image).
fn apple_square_photo(url: &str) -> Option<String> {
    if !url.starts_with("https://") || !(url.contains("/AMCArtistImages") || url.contains("/Features")) {
        return None;
    }
    let (base, last) = url.rsplit_once('/')?;
    let dims = last.split(['.', 'c', 'b']).next()?;
    if !dims.contains('x') || !dims.chars().all(|c| c.is_ascii_digit() || c == 'x') {
        return None;
    }
    Some(format!("{base}/1000x1000bb.jpg"))
}

#[derive(Debug, Deserialize)]
struct DeezerSearch {
    #[serde(default)]
    data: Vec<DeezerArtist>,
}

#[derive(Debug, Deserialize)]
struct DeezerArtist {
    name: String,
    picture_xl: Option<String>,
    #[serde(default)]
    nb_fan: u64,
}

/// Deezer's public search needs no key. Only an exact (normalized) name match
/// is used, and Deezer's grey placeholder (an empty image hash) is skipped.
async fn fetch_deezer_image(client: &Client, artist_name: &str) -> Result<Option<String>, anyhow::Error> {
    let wanted = normalize_name(artist_name);
    if wanted.is_empty() {
        return Ok(None);
    }
    let response = client
        .get("https://api.deezer.com/search/artist")
        .query(&[("q", artist_name), ("limit", "10")])
        .send()
        .await?;
    if !response.status().is_success() {
        return Ok(None);
    }
    let search: DeezerSearch = response.json().await?;
    Ok(search
        .data
        .into_iter()
        .filter(|a| normalize_name(&a.name) == wanted)
        .filter_map(|a| {
            let url = a.picture_xl.filter(|u| !u.is_empty() && !u.contains("/artist//"))?;
            Some((a.nb_fan, url))
        })
        .max_by_key(|(fans, _)| *fans)
        .map(|(_, url)| url))
}

async fn download_and_store_image(
    client: &Client,
    stem: &str,
    image_url: &str,
) -> Result<String, anyhow::Error> {
    // Create images directory if it doesn't exist
    let images_dir = PathBuf::from("./images");
    fs::create_dir_all(&images_dir).await?;

    // Download the image
    let response = client.get(image_url).send().await?.error_for_status()?;
    let bytes = response.bytes().await?;
    if bytes.is_empty() {
        anyhow::bail!("empty image from {image_url}");
    }

    // Determine file extension from URL or content-type
    let extension = image_url
        .split('.')
        .last()
        .and_then(|ext| {
            let ext = ext.split('?').next()?;
            if matches!(ext, "jpg" | "jpeg" | "png" | "webp") {
                Some(ext)
            } else {
                None
            }
        })
        .unwrap_or("jpg");

    // Save to disk
    let filename = format!("{}.{}", stem, extension);
    let filepath = images_dir.join(&filename);

    let mut file = fs::File::create(&filepath).await?;
    file.write_all(&bytes).await?;

    Ok(format!("/images/{}", filename))
}

async fn fetch_spotify_image(
    client: &Client,
    artist_name: &str,
    client_id: &str,
    client_secret: &str,
) -> Result<Option<String>, anyhow::Error> {
    // override the 1975
    if (artist_name == "The 1975") {
        return Ok(None);
    }
    // Get access token
    let auth = format!("{}:{}", client_id, client_secret);
    let encoded =
        base64::Engine::encode(&base64::engine::general_purpose::STANDARD, auth.as_bytes());

    let token_response = client
        .post("https://accounts.spotify.com/api/token")
        .header("Authorization", format!("Basic {}", encoded))
        .form(&[("grant_type", "client_credentials")])
        .send()
        .await?;

    if !token_response.status().is_success() {
        return Ok(None);
    }

    let token: SpotifyTokenResponse = token_response.json().await?;

    // Search for artist
    let search_response = client
        .get("https://api.spotify.com/v1/search")
        .header("Authorization", format!("Bearer {}", token.access_token))
        .query(&[("q", artist_name), ("type", "artist"), ("limit", "1")])
        .send()
        .await?;

    if !search_response.status().is_success() {
        return Ok(None);
    }

    let search: SpotifySearchResponse = search_response.json().await?;

    // Get the largest image
    let image_url = search.artists.items.first().and_then(|artist| {
        artist
            .images
            .iter()
            .max_by_key(|img| img.width)
            .map(|img| img.url.clone())
    });

    Ok(image_url)
}

async fn fetch_fanart_image(
    client: &Client,
    mb_id: &str,
    api_key: &str,
) -> Result<Option<String>, anyhow::Error> {
    let url = format!(
        "https://webservice.fanart.tv/v3/music/{}?api_key={}",
        mb_id, api_key
    );

    let response = client.get(&url).send().await?;

    if !response.status().is_success() {
        return Ok(None);
    }

    let fanart: FanartResponse = response.json().await?;
    // Get the last (most recent, usually) artist thumb
    let image_url = fanart.artistthumb.last().map(|t| t.url.clone());

    Ok(image_url)
}

enum Cached {
    Hit(String),
    /// A recent miss under the current sources; don't ask the APIs again yet.
    Miss,
    Unknown,
}

async fn check_cache(pool: &PgPool, key: &str) -> Result<Cached, anyhow::Error> {
    let row = sqlx::query_as::<_, (Option<String>, Option<String>, i64)>(
        "SELECT image_url, image_source, cached_at FROM artist_images WHERE mb_id = $1",
    )
    .bind(key)
    .fetch_optional(pool)
    .await?;

    let Some((image_url, source, cached_at)) = row else {
        return Ok(Cached::Unknown);
    };
    let age = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() as i64 - cached_at;

    let current = source.as_deref().is_some_and(|s| s.ends_with(&format!(":{SOURCE_VERSION}")));
    Ok(match image_url {
        Some(path) if current && age < HIT_TTL_SECS && image_exists(&path).await => Cached::Hit(path),
        None if current && age < MISS_TTL_SECS => Cached::Miss,
        _ => Cached::Unknown,
    })
}

/// Cached paths look like `/images/<file>`; make sure the file is still there.
async fn image_exists(path: &str) -> bool {
    match path.strip_prefix("/images/") {
        Some(file) if !file.contains('/') && !file.contains("..") => {
            fs::metadata(PathBuf::from("./images").join(file)).await.is_ok()
        }
        _ => false,
    }
}

async fn cache_image(
    pool: &PgPool,
    mb_id: &str,
    image_url: Option<&str>,
    source: &str,
) -> Result<(), anyhow::Error> {
    let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() as i64;

    sqlx::query!(
        r#"
        INSERT INTO artist_images (mb_id, image_url, image_source, cached_at)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (mb_id)
        DO UPDATE SET image_url = $2, image_source = $3, cached_at = $4
        "#,
        mb_id,
        image_url,
        source,
        now
    )
    .execute(pool)
    .await?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_prefer_mbids() {
        assert_eq!(cache_key(Some("mbid:f4b6e451-5dce-4842-a555-f793892299b3"), "Jane Remover"), "f4b6e451-5dce-4842-a555-f793892299b3");
        assert_eq!(cache_key(Some("  "), "Charli XCX"), "name:charlixcx");
        assert_eq!(cache_key(None, "Charli xcx"), "name:charlixcx");
        assert_eq!(file_stem("f4b6e451-5dce-4842-a555-f793892299b3"), "f4b6e451-5dce-4842-a555-f793892299b3");
        let stem = file_stem("name:../../etc");
        assert!(stem.starts_with("n-") && stem.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'));
    }

    #[test]
    fn apple_photo_urls() {
        let html = r#"<meta name="x"><meta property="og:image" content="https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/e4/9b/ce/e49b/ami-identity-x_cropped.png/1200x630cw.png"><meta property="og:image:alt" content="y">"#;
        let og = apple_og_image(html).unwrap();
        assert_eq!(
            apple_square_photo(&og).as_deref(),
            Some("https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/e4/9b/ce/e49b/ami-identity-x_cropped.png/1000x1000bb.jpg")
        );
        // album art used as a stand-in isn't an artist photo
        assert!(apple_square_photo("https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/a2/pr_source.png/1200x630cw.png").is_none());
    }

    /// Hits the real Apple Music pages: `cargo test -- --ignored apple`.
    #[tokio::test]
    #[ignore]
    async fn apple_finds_current_photos() {
        let client = Client::builder().user_agent("Mozilla/5.0 (compatible; teal-wrapped-api)").build().unwrap();
        for name in ["Charli xcx", "Bladee", "Jane Remover", "Porter Robinson"] {
            let url = fetch_apple_image(&client, name).await.unwrap();
            assert!(url.as_deref().is_some_and(|u| u.ends_with("/1000x1000bb.jpg")), "{name}: {url:?}");
        }
    }

    /// Hits the real Deezer API: `cargo test -- --ignored deezer`.
    #[tokio::test]
    #[ignore]
    async fn deezer_finds_smaller_artists() {
        let client = Client::new();
        for name in ["Jane Remover", "underscores", "Bladee", "Ninajirachi", "Katy Perry"] {
            let url = fetch_deezer_image(&client, name).await.unwrap();
            assert!(url.is_some(), "no deezer image for {name}");
        }
        assert!(fetch_deezer_image(&client, "zzqx not a real artist 9183").await.unwrap().is_none());
    }
}
