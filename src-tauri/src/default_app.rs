//! User-initiated choice of LiNote as the default text editor.
//!
//! Both Linux packages advertise `text/plain` and `text/markdown` without claiming
//! the default handler (D-061): installing LiNote never takes a file type away
//! from the user's current editor. This module lets the user make that choice from
//! Settings. It asks `xdg-mime` with fixed arguments, then reads both associations
//! back, so the UI reports what the desktop recorded rather than what was
//! requested. Nothing runs through a shell, and no path comes from the frontend.

use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde::Serialize;

/// The desktop entry both packages install. `xdg-mime` needs its file name, not a
/// path, so this cannot be influenced by the environment.
pub const DESKTOP_ENTRY: &str = "LiNote.desktop";
pub const PLAIN_TEXT: &str = "text/plain";
pub const MARKDOWN: &str = "text/markdown";

const NOT_INSTALLED: &str = "LiNote is not installed as a desktop application, so a file manager cannot hand it documents. Install the DEB or RPM package, or integrate the AppImage with your desktop.";
const NO_XDG_MIME: &str =
    "The xdg-mime utility is unavailable, so LiNote cannot change the default from here.";
const CHANGE_REJECTED: &str = "The desktop did not record the change. Set the default for text documents in your desktop's file associations instead.";
const PLAIN_ONLY: &str =
    "Plain text now opens in LiNote, but Markdown files still open in another application.";
const MARKDOWN_ONLY: &str =
    "Markdown files now open in LiNote, but plain text still opens in another application.";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefaultAppStatus {
    /// True when a plain-text document opens in LiNote.
    pub plain_text: bool,
    /// True when a Markdown document opens in LiNote.
    pub markdown: bool,
    /// False when LiNote cannot be chosen on this system at all.
    pub available: bool,
    /// Why the control is unavailable, phrased for the user; `None` when usable.
    pub unavailable_reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MakeDefaultOutcome {
    /// The associations as they stand after the attempt.
    pub status: DefaultAppStatus,
    /// `None` when both text types now open in LiNote; otherwise what is still
    /// handled by another application.
    pub problem: Option<String>,
}

/// The desktop operations this feature needs. A trait keeps the real `xdg-mime`
/// calls out of the unit tests, which must never touch the host associations.
pub trait Desktop {
    /// True when a `LiNote.desktop` entry is installed for this user.
    fn entry_installed(&self) -> bool;
    /// The current handler for `mime`; `Err` carries a user-facing reason the
    /// query could not run.
    fn query_default(&self, mime: &str) -> Result<Option<String>, String>;
    /// Asks the desktop to make [`DESKTOP_ENTRY`] the handler for both text types.
    fn set_default(&self) -> Result<(), String>;
}

/// Reads both associations without changing anything.
pub fn status(desktop: &dyn Desktop) -> DefaultAppStatus {
    if !desktop.entry_installed() {
        return unavailable(NOT_INSTALLED);
    }
    match query_both(desktop) {
        Ok((plain_text, markdown)) => DefaultAppStatus {
            plain_text,
            markdown,
            available: true,
            unavailable_reason: None,
        },
        Err(reason) => unavailable(&reason),
    }
}

/// Makes LiNote the handler for both text types, then proves the result.
pub fn make_default(desktop: &dyn Desktop) -> MakeDefaultOutcome {
    let before = status(desktop);
    if !before.available {
        return MakeDefaultOutcome {
            status: before,
            problem: None,
        };
    }

    // The exit status of `xdg-mime` is not trustworthy on every desktop: KDE can
    // print a warning and still write the association. The re-query below is the
    // only evidence that counts, so a failure here is not reported on its own.
    let _ = desktop.set_default();
    let after = status(desktop);
    // When the desktop itself became unavailable, its reason is the message; a
    // "nothing changed" line on top of it would only repeat the problem.
    let problem = if after.available {
        problem_for(&after)
    } else {
        None
    };
    MakeDefaultOutcome {
        status: after,
        problem,
    }
}

fn unavailable(reason: &str) -> DefaultAppStatus {
    DefaultAppStatus {
        plain_text: false,
        markdown: false,
        available: false,
        unavailable_reason: Some(reason.to_string()),
    }
}

fn query_both(desktop: &dyn Desktop) -> Result<(bool, bool), String> {
    let plain = opens_in_linote(desktop.query_default(PLAIN_TEXT)?);
    let markdown = opens_in_linote(desktop.query_default(MARKDOWN)?);
    Ok((plain, markdown))
}

fn opens_in_linote(handler: Option<String>) -> bool {
    handler.is_some_and(|name| name == DESKTOP_ENTRY)
}

fn problem_for(status: &DefaultAppStatus) -> Option<String> {
    match (status.plain_text, status.markdown) {
        (true, true) => None,
        (true, false) => Some(PLAIN_ONLY.to_string()),
        (false, true) => Some(MARKDOWN_ONLY.to_string()),
        (false, false) => Some(CHANGE_REJECTED.to_string()),
    }
}

/// The entry search path is the XDG data home followed by every XDG data
/// directory, exactly as the desktop itself looks for applications.
fn entry_candidates(data_home: Option<PathBuf>, data_dirs: &str) -> Vec<PathBuf> {
    let mut directories = Vec::new();
    if let Some(home) = data_home {
        directories.push(home);
    }
    directories.extend(
        data_dirs
            .split(':')
            .filter(|directory| !directory.is_empty())
            .map(PathBuf::from),
    );
    directories
        .into_iter()
        .map(|directory| directory.join("applications").join(DESKTOP_ENTRY))
        .collect()
}

fn desktop_entry_paths() -> Vec<PathBuf> {
    let data_home = match std::env::var_os("XDG_DATA_HOME").filter(|value| !value.is_empty()) {
        Some(value) => Some(PathBuf::from(value)),
        None => std::env::var_os("HOME")
            .filter(|value| !value.is_empty())
            .map(|home| PathBuf::from(home).join(".local").join("share")),
    };
    let data_dirs = std::env::var("XDG_DATA_DIRS")
        .ok()
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| String::from("/usr/local/share:/usr/share"));
    entry_candidates(data_home, &data_dirs)
}

/// The real desktop, driven by `xdg-mime` from xdg-utils.
pub struct SystemDesktop;

impl Desktop for SystemDesktop {
    fn entry_installed(&self) -> bool {
        desktop_entry_paths()
            .iter()
            .any(|candidate| candidate.is_file())
    }

    fn query_default(&self, mime: &str) -> Result<Option<String>, String> {
        let output = Command::new("xdg-mime")
            .args(["query", "default", mime])
            .stdin(Stdio::null())
            .output()
            .map_err(|_| NO_XDG_MIME.to_string())?;
        // An unset association makes `xdg-mime` exit non-zero on some desktops;
        // that is an empty answer, not a failure of the tool.
        if !output.status.success() {
            return Ok(None);
        }
        let handler = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Ok((!handler.is_empty()).then_some(handler))
    }

    fn set_default(&self) -> Result<(), String> {
        Command::new("xdg-mime")
            .args(["default", DESKTOP_ENTRY, PLAIN_TEXT, MARKDOWN])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|_| ())
            .map_err(|_| NO_XDG_MIME.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// A scripted desktop: records the set request and returns the handler map
    /// the test asks for, so no host association is read or written.
    struct FakeDesktop {
        installed: bool,
        handlers: RefCell<Vec<(String, Option<String>)>>,
        accepts_change: bool,
        query_error: Option<String>,
        set_calls: RefCell<u32>,
    }

    impl FakeDesktop {
        fn installed(plain: Option<&str>, markdown: Option<&str>) -> Self {
            Self {
                installed: true,
                handlers: RefCell::new(vec![
                    (PLAIN_TEXT.to_string(), plain.map(str::to_string)),
                    (MARKDOWN.to_string(), markdown.map(str::to_string)),
                ]),
                accepts_change: true,
                query_error: None,
                set_calls: RefCell::new(0),
            }
        }
    }

    impl Desktop for FakeDesktop {
        fn entry_installed(&self) -> bool {
            self.installed
        }

        fn query_default(&self, mime: &str) -> Result<Option<String>, String> {
            if let Some(reason) = &self.query_error {
                return Err(reason.clone());
            }
            Ok(self
                .handlers
                .borrow()
                .iter()
                .find(|(name, _)| name == mime)
                .and_then(|(_, handler)| handler.clone()))
        }

        fn set_default(&self) -> Result<(), String> {
            *self.set_calls.borrow_mut() += 1;
            if self.accepts_change {
                for (_, handler) in self.handlers.borrow_mut().iter_mut() {
                    *handler = Some(DESKTOP_ENTRY.to_string());
                }
            }
            Ok(())
        }
    }

    #[test]
    fn reports_each_text_type_separately() {
        // The owner's real state when the feature was built: LiNote for plain
        // text, KWrite for Markdown.
        let desktop = FakeDesktop::installed(Some(DESKTOP_ENTRY), Some("org.kde.kwrite.desktop"));
        let status = status(&desktop);
        assert!(status.available);
        assert!(status.plain_text);
        assert!(!status.markdown);
        assert_eq!(status.unavailable_reason, None);
    }

    #[test]
    fn unset_associations_are_not_defaults() {
        let desktop = FakeDesktop::installed(None, None);
        let status = status(&desktop);
        assert!(status.available);
        assert!(!status.plain_text);
        assert!(!status.markdown);
    }

    #[test]
    fn a_missing_desktop_entry_disables_the_control() {
        let desktop = FakeDesktop {
            installed: false,
            ..FakeDesktop::installed(None, None)
        };
        let status = status(&desktop);
        assert!(!status.available);
        assert!(status
            .unavailable_reason
            .as_deref()
            .is_some_and(|reason| reason.contains("not installed")));
        assert!(!status.plain_text);
    }

    #[test]
    fn a_missing_xdg_mime_disables_the_control() {
        let desktop = FakeDesktop {
            query_error: Some(NO_XDG_MIME.to_string()),
            ..FakeDesktop::installed(None, None)
        };
        let status = status(&desktop);
        assert!(!status.available);
        assert_eq!(status.unavailable_reason.as_deref(), Some(NO_XDG_MIME));
    }

    #[test]
    fn making_default_sets_both_types() {
        let desktop = FakeDesktop::installed(Some("org.kde.kwrite.desktop"), None);
        let outcome = make_default(&desktop);
        assert_eq!(*desktop.set_calls.borrow(), 1);
        assert_eq!(outcome.problem, None);
        assert!(outcome.status.plain_text);
        assert!(outcome.status.markdown);
        assert!(outcome.status.available);
    }

    #[test]
    fn a_rejected_change_reports_the_partial_state() {
        let desktop = FakeDesktop {
            accepts_change: false,
            ..FakeDesktop::installed(Some(DESKTOP_ENTRY), None)
        };
        let outcome = make_default(&desktop);
        assert!(outcome.status.plain_text);
        assert!(!outcome.status.markdown);
        assert_eq!(outcome.problem.as_deref(), Some(PLAIN_ONLY));
    }

    #[test]
    fn nothing_changed_at_all_is_reported_as_rejected() {
        let desktop = FakeDesktop {
            accepts_change: false,
            ..FakeDesktop::installed(None, None)
        };
        let outcome = make_default(&desktop);
        assert_eq!(outcome.problem.as_deref(), Some(CHANGE_REJECTED));
    }

    #[test]
    fn an_unavailable_control_never_runs_the_command() {
        let desktop = FakeDesktop {
            installed: false,
            ..FakeDesktop::installed(None, None)
        };
        let outcome = make_default(&desktop);
        assert_eq!(*desktop.set_calls.borrow(), 0);
        assert_eq!(outcome.problem, None);
        assert!(!outcome.status.available);
    }

    #[test]
    fn the_entry_search_follows_the_xdg_data_directories() {
        let candidates = entry_candidates(
            Some(PathBuf::from("/home/u/.local/share")),
            "/usr/local/share:/usr/share",
        );
        assert_eq!(
            candidates,
            vec![
                PathBuf::from("/home/u/.local/share/applications/LiNote.desktop"),
                PathBuf::from("/usr/local/share/applications/LiNote.desktop"),
                PathBuf::from("/usr/share/applications/LiNote.desktop"),
            ]
        );
    }

    #[test]
    fn empty_data_directories_are_skipped() {
        let candidates = entry_candidates(Some(PathBuf::from("/data")), "::/usr/share:");
        assert_eq!(
            candidates,
            vec![
                PathBuf::from("/data/applications/LiNote.desktop"),
                PathBuf::from("/usr/share/applications/LiNote.desktop"),
            ]
        );
    }
}
