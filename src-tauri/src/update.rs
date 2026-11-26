//! Notify-only update checking.
//!
//! LiNote never downloads or installs anything from here. The module fetches one
//! small JSON manifest over HTTPS, validates it strictly, compares versions and
//! returns a value the UI can show. The manifest URL is supplied at build time (or,
//! for local verification, through `LINOTE_UPDATE_MANIFEST_URL`); with no URL the
//! feature reports itself as unconfigured instead of contacting anything.

use std::io::Read;
use std::time::Duration;

use semver::Version;
use serde::{Deserialize, Serialize};

/// Set by the release workflow from the real repository; never a hardcoded guess.
const COMPILED_MANIFEST_URL: Option<&str> = option_env!("LINOTE_UPDATE_MANIFEST_URL");

pub const MANIFEST_ENV: &str = "LINOTE_UPDATE_MANIFEST_URL";
/// A release is announced at most once per version; automatic checks run at most daily.
pub const MIN_CHECK_INTERVAL_MS: i64 = 24 * 60 * 60 * 1000;
const MAX_MANIFEST_BYTES: u64 = 64 * 1024;
const MAX_NOTES_CHARS: usize = 600;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UpdateState {
    /// A newer release exists.
    Available,
    /// The installed version is the latest known release.
    Current,
    /// Automatic checks are turned off in settings.
    Disabled,
    /// This build carries no manifest URL, so checking is impossible.
    Unconfigured,
    /// An automatic check ran recently; the next one is due later.
    Throttled,
    /// The manifest could not be fetched or failed validation.
    Unavailable,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub state: UpdateState,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub release_url: Option<String>,
    pub released_at: Option<String>,
    pub notes: Option<String>,
    pub message: Option<String>,
    /// True when this is the first time this release has been announced.
    pub newly_notified: bool,
}

impl UpdateStatus {
    fn new(state: UpdateState, current_version: &str) -> Self {
        Self {
            state,
            current_version: current_version.to_string(),
            latest_version: None,
            release_url: None,
            released_at: None,
            notes: None,
            message: None,
            newly_notified: false,
        }
    }

    fn unavailable(current_version: &str, message: impl Into<String>) -> Self {
        Self {
            message: Some(message.into()),
            ..Self::new(UpdateState::Unavailable, current_version)
        }
    }

    pub fn unconfigured(current_version: &str) -> Self {
        Self::new(UpdateState::Unconfigured, current_version)
    }

    pub fn disabled(current_version: &str) -> Self {
        Self::new(UpdateState::Disabled, current_version)
    }

    pub fn throttled(current_version: &str) -> Self {
        Self::new(UpdateState::Throttled, current_version)
    }

    pub fn unavailable_for(current_version: &str, message: impl Into<String>) -> Self {
        Self::unavailable(current_version, message)
    }
}

/// The manifest published as the `update.json` asset of the latest release.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    schema: u32,
    version: String,
    url: String,
    #[serde(default)]
    released_at: Option<String>,
    #[serde(default)]
    notes: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CheckedRelease {
    pub version: String,
    pub url: String,
    pub released_at: Option<String>,
    pub notes: Option<String>,
}

/// Resolves the manifest URL: an explicit runtime override for verification, else
/// the value compiled into the binary. Empty or non-HTTPS values disable checking.
pub fn manifest_url() -> Option<String> {
    let candidate = std::env::var(MANIFEST_ENV)
        .ok()
        .filter(|value| !value.trim().is_empty())
        .or_else(|| COMPILED_MANIFEST_URL.map(str::to_string))
        .unwrap_or_default();
    let candidate = candidate.trim();
    if is_https_url(candidate) {
        Some(candidate.to_string())
    } else {
        None
    }
}

fn is_https_url(value: &str) -> bool {
    url_host(value).is_some_and(|_| value.len() <= 2048)
}

fn url_host(value: &str) -> Option<String> {
    let url = reqwest::Url::parse(value).ok()?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    url.host_str().map(str::to_ascii_lowercase)
}

/// A release link may only point at the host that served the manifest.
pub fn release_url_allowed(release_url: &str, manifest_url: &str) -> bool {
    match (url_host(release_url), url_host(manifest_url)) {
        (Some(release), Some(manifest)) => release == manifest,
        _ => false,
    }
}

/// Parses and validates a manifest body. Unknown fields are ignored so a newer
/// release can add metadata without breaking older clients.
pub fn parse_manifest(body: &str, manifest_url: &str) -> Result<CheckedRelease, String> {
    let manifest: Manifest = serde_json::from_str(body)
        .map_err(|_| "The update manifest is not valid JSON.".to_string())?;
    if manifest.schema != 1 {
        return Err("The update manifest uses an unsupported schema version.".to_string());
    }
    Version::parse(&manifest.version)
        .map_err(|_| "The update manifest has an invalid version.".to_string())?;
    if !release_url_allowed(&manifest.url, manifest_url) {
        return Err("The update manifest points to an untrusted release address.".to_string());
    }
    let notes = manifest
        .notes
        .map(|notes| notes.chars().take(MAX_NOTES_CHARS).collect());
    Ok(CheckedRelease {
        version: manifest.version,
        url: manifest.url,
        released_at: manifest.released_at.filter(|value| value.len() <= 64),
        notes,
    })
}

/// True when `latest` is a higher release than `current`. Invalid versions are
/// treated as not newer, so a malformed manifest can never claim an update.
pub fn is_newer(current: &str, latest: &str) -> bool {
    match (Version::parse(current), Version::parse(latest)) {
        (Ok(current), Ok(latest)) => latest > current,
        _ => false,
    }
}

/// Fetches the manifest with a fixed timeout and a hard size cap. The request
/// carries only a version user agent: no note text, filenames or identifiers.
pub fn fetch_manifest(manifest_url: &str) -> Result<String, String> {
    if !is_https_url(manifest_url) {
        return Err("Update checking requires an HTTPS address.".to_string());
    }
    let client = reqwest::blocking::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .connect_timeout(Duration::from_secs(5))
        .user_agent(format!("LiNote/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| "The update client could not start.".to_string())?;
    let response = client
        .get(manifest_url)
        .send()
        .map_err(|_| "The update service could not be reached.".to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "The update service answered with HTTP {}.",
            response.status().as_u16()
        ));
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_MANIFEST_BYTES)
    {
        return Err("The update manifest is unexpectedly large.".to_string());
    }
    let mut body = String::new();
    response
        .take(MAX_MANIFEST_BYTES)
        .read_to_string(&mut body)
        .map_err(|_| "The update manifest could not be read.".to_string())?;
    Ok(body)
}

/// Turns a successful fetch into a status for the given installed version.
pub fn status_for_body(current: &str, manifest_url: &str, body: &str) -> UpdateStatus {
    match parse_manifest(body, manifest_url) {
        Ok(release) if is_newer(current, &release.version) => UpdateStatus {
            latest_version: Some(release.version),
            release_url: Some(release.url),
            released_at: release.released_at,
            notes: release.notes,
            ..UpdateStatus::new(UpdateState::Available, current)
        },
        Ok(_) => UpdateStatus::new(UpdateState::Current, current),
        Err(message) => UpdateStatus::unavailable(current, message),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MANIFEST: &str = "https://example.org/linote/update.json";
    const RELEASE: &str = "https://example.org/linote/releases/tag/v0.2.0";

    fn body(version: &str) -> String {
        format!(
            r#"{{"schema":1,"version":"{version}","url":"{RELEASE}","releasedAt":"2026-01-02T03:04:05Z","notes":"Fixes."}}"#
        )
    }

    #[test]
    fn readable_release_is_reported_as_available() {
        let status = status_for_body("0.1.0", MANIFEST, &body("0.2.0"));
        assert_eq!(status.state, UpdateState::Available);
        assert_eq!(status.latest_version.as_deref(), Some("0.2.0"));
        assert_eq!(status.release_url.as_deref(), Some(RELEASE));
        assert_eq!(status.released_at.as_deref(), Some("2026-01-02T03:04:05Z"));
        assert_eq!(status.notes.as_deref(), Some("Fixes."));
    }

    #[test]
    fn equal_or_older_release_is_current() {
        assert_eq!(
            status_for_body("0.2.0", MANIFEST, &body("0.2.0")).state,
            UpdateState::Current
        );
        assert_eq!(
            status_for_body("0.3.0", MANIFEST, &body("0.2.9")).state,
            UpdateState::Current
        );
    }

    #[test]
    fn prerelease_ordering_matches_semver() {
        assert!(is_newer("0.2.0-beta.1", "0.2.0"));
        assert!(is_newer("0.2.0", "0.2.1"));
        assert!(!is_newer("0.2.0", "0.2.0-rc.1"));
        assert!(!is_newer("0.2.1", "0.2.0"));
    }

    #[test]
    fn manifest_requires_the_documented_schema() {
        let wrong_schema = body("0.2.0").replace("\"schema\":1", "\"schema\":2");
        assert!(parse_manifest(&wrong_schema, MANIFEST).is_err());
        assert!(parse_manifest("not json", MANIFEST).is_err());
        assert!(parse_manifest(r#"{"schema":1,"version":"0.2.0"}"#, MANIFEST).is_err());
    }

    #[test]
    fn manifest_version_must_be_semver() {
        assert!(parse_manifest(&body("latest"), MANIFEST).is_err());
        assert!(parse_manifest(&body("0.2"), MANIFEST).is_err());
    }

    #[test]
    fn release_link_must_share_the_manifest_host() {
        let foreign = body("0.2.0").replace(RELEASE, "https://evil.example/releases");
        assert!(parse_manifest(&foreign, MANIFEST).is_err());
        let plain = body("0.2.0").replace(RELEASE, "http://example.org/releases");
        assert!(parse_manifest(&plain, MANIFEST).is_err());
        let credentials = body("0.2.0").replace(RELEASE, "https://user@example.org/releases");
        assert!(parse_manifest(&credentials, MANIFEST).is_err());
    }

    #[test]
    fn unknown_fields_are_tolerated_for_forward_compatibility() {
        let extra = body("0.2.0").replace("\"notes\"", "\"futureField\":true,\"notes\"");
        assert_eq!(parse_manifest(&extra, MANIFEST).unwrap().version, "0.2.0");
    }

    #[test]
    fn notes_are_capped() {
        let long = body("0.2.0").replace("Fixes.", &"x".repeat(MAX_NOTES_CHARS + 100));
        let release = parse_manifest(&long, MANIFEST).unwrap();
        assert_eq!(release.notes.unwrap().chars().count(), MAX_NOTES_CHARS);
    }

    #[test]
    fn only_https_manifest_urls_are_accepted() {
        assert!(is_https_url("https://example.org/update.json"));
        assert!(!is_https_url("http://example.org/update.json"));
        assert!(!is_https_url("file:///etc/passwd"));
        assert!(!is_https_url("https://user:pass@example.org/update.json"));
        assert!(!is_https_url(""));
        assert!(!is_https_url(&format!(
            "https://example.org/{}",
            "a".repeat(2100)
        )));
    }
}
