//! Files named on the command line.
//!
//! A desktop entry or file manager starts the binary as `linote <path>`; a second
//! launch hands its arguments to the running instance instead. Paths arrive here
//! before any frontend code runs, so they are resolved once, restricted to the
//! formats LiNote can edit, and remembered for the session's file allowlist. The
//! frontend then opens them like files chosen in the Open dialog.

use std::collections::HashSet;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

/// Extensions LiNote can open, matching `file_io::FileFormat`.
const OPENABLE_EXTENSIONS: [&str; 2] = ["txt", "md"];

/// Collects the openable files from a command line. Arguments that are flags,
/// missing, directories, or not `.txt`/`.md` are ignored, and duplicate paths
/// collapse to one. Relative arguments resolve against `cwd`, and the result is
/// canonical, which also removes `..` components the file commands reject.
pub fn collect<I, S>(args: I, cwd: &Path) -> Vec<PathBuf>
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    let mut seen = HashSet::new();
    let mut paths = Vec::new();
    for arg in args {
        let candidate = PathBuf::from(arg.as_ref());
        if candidate.as_os_str().is_empty() {
            continue;
        }
        // Skip flags such as `--help`; a file whose name starts with a hyphen has
        // to be passed as an absolute path, which most launchers do anyway.
        if candidate.as_os_str().to_string_lossy().starts_with('-') {
            continue;
        }
        let absolute = if candidate.is_absolute() {
            candidate
        } else {
            cwd.join(candidate)
        };
        let Ok(path) = absolute.canonicalize() else {
            continue;
        };
        if !is_openable(&path) {
            continue;
        }
        if seen.insert(path.clone()) {
            paths.push(path);
        }
    }
    paths
}

/// True for an existing regular file LiNote can treat as plain text or Markdown.
/// A name without an extension is accepted as plain text: file managers offer
/// LiNote through `text/plain`, and that includes notes called `Idiums` or
/// `Makefile`. Size and encoding are left to `file_io::read_file`, which reports
/// those failures to the user instead of dropping the argument silently.
fn is_openable(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    match path.extension() {
        None => true,
        Some(extension) => extension
            .to_str()
            .map(str::to_ascii_lowercase)
            .is_some_and(|value| OPENABLE_EXTENSIONS.contains(&value.as_str())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{self, File};
    use std::io::Write;

    fn note(path: &Path) {
        let mut file = File::create(path).expect("create");
        file.write_all(b"note").expect("write");
    }

    #[test]
    fn collects_absolute_txt_and_md_files() {
        let directory = tempfile::tempdir().expect("temp dir");
        let txt = directory.path().join("note.txt");
        let md = directory.path().join("note.md");
        note(&txt);
        note(&md);

        let paths = collect([txt.clone(), md.clone()], Path::new("/"));
        assert_eq!(paths, vec![txt, md]);
    }

    #[test]
    fn resolves_relative_arguments_against_the_working_directory() {
        let directory = tempfile::tempdir().expect("temp dir");
        let file = directory.path().join("relative.md");
        note(&file);

        let paths = collect(["relative.md"], directory.path());
        assert_eq!(paths, vec![file.canonicalize().expect("canonical")]);
    }

    #[test]
    fn accepts_extensionless_text_files() {
        let directory = tempfile::tempdir().expect("temp dir");
        let file = directory.path().join("Idiums");
        note(&file);
        let hidden = directory.path().join(".bashrc");
        note(&hidden);

        let paths = collect([file.clone(), hidden.clone()], Path::new("/"));
        assert_eq!(paths, vec![file, hidden]);
    }

    #[test]
    fn ignores_flags_directories_missing_files_and_other_extensions() {
        let directory = tempfile::tempdir().expect("temp dir");
        let html = directory.path().join("page.html");
        note(&html);
        let folder = directory.path().join("notes.txt");
        fs::create_dir(&folder).expect("dir");

        let paths = collect(
            [
                "--help".to_string(),
                "-v".to_string(),
                directory.path().join("missing.txt").display().to_string(),
                html.display().to_string(),
                folder.display().to_string(),
            ],
            directory.path(),
        );
        assert!(paths.is_empty(), "unexpected paths: {paths:?}");
    }

    #[test]
    fn collapses_duplicates_and_trailing_variants() {
        let directory = tempfile::tempdir().expect("temp dir");
        let file = directory.path().join("twice.txt");
        note(&file);
        let spelling = directory.path().join(".").join("twice.txt");

        let paths = collect(
            [file.display().to_string(), spelling.display().to_string()],
            directory.path(),
        );
        assert_eq!(paths.len(), 1);
    }

    #[test]
    fn accepts_uppercase_extensions_and_names_with_spaces() {
        let directory = tempfile::tempdir().expect("temp dir");
        let file = directory.path().join("My Note.TXT");
        note(&file);

        let paths = collect([file.clone()], Path::new("/"));
        assert_eq!(paths, vec![file]);
    }

    #[cfg(unix)]
    #[test]
    fn resolves_symbolic_links_to_their_target() {
        let directory = tempfile::tempdir().expect("temp dir");
        let target = directory.path().join("target.md");
        note(&target);
        let link = directory.path().join("link.md");
        std::os::unix::fs::symlink(&target, &link).expect("symlink");

        let paths = collect([link], Path::new("/"));
        assert_eq!(paths, vec![target]);
    }
}
