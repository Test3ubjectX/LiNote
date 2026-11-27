//! External TXT/Markdown file access.
//!
//! All filesystem work stays in Rust. Paths, extensions, symlinks, size limits,
//! UTF-8 validation, and overwrite expectations are checked here before the
//! frontend ever sees file contents. Writes are atomic: a temporary file in the
//! destination directory is renamed over the target only after a successful write.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};

/// Matches the frontend's documented limit; larger files are rejected before parsing.
pub const MAX_FILE_BYTES: usize = 10 * 1024 * 1024;
const MAX_PATH_BYTES: usize = 4096;
const LINUX_ENOSPC: i32 = 28;
const LINUX_EDQUOT: i32 = 122;

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileFormat {
    Txt,
    Md,
}

impl FileFormat {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "txt" => Some(Self::Txt),
            "md" => Some(Self::Md),
            _ => None,
        }
    }

    pub(crate) fn extension(self) -> &'static str {
        match self {
            Self::Txt => "txt",
            Self::Md => "md",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMetadata {
    pub size_bytes: u64,
    pub mtime_ms: i64,
    /// Size, modification time, and a non-cryptographic content hash.
    pub fingerprint: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadFileResult {
    pub path: String,
    pub format: FileFormat,
    pub text: String,
    pub metadata: FileMetadata,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum WriteExpectation {
    Any,
    Missing,
    Fingerprint { fingerprint: String },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileError {
    pub code: &'static str,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current: Option<FileMetadata>,
}

impl FileError {
    pub(crate) fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            current: None,
        }
    }

    fn conflict(message: impl Into<String>, current: Option<FileMetadata>) -> Self {
        Self {
            code: "conflict",
            message: message.into(),
            current,
        }
    }
}

impl std::fmt::Display for FileError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}", self.message)
    }
}

impl std::error::Error for FileError {}

fn invalid_path(message: impl Into<String>) -> FileError {
    FileError::new("invalid-path", message)
}

fn io_error(error: io::Error) -> FileError {
    if error.kind() == io::ErrorKind::PermissionDenied {
        return FileError::new(
            "permission-denied",
            "LiNote does not have permission to access this file.",
        );
    }
    if matches!(
        error.raw_os_error(),
        Some(LINUX_ENOSPC) | Some(LINUX_EDQUOT)
    ) {
        return FileError::new(
            "disk-full",
            "There is not enough free disk space to save the file.",
        );
    }
    if error.kind() == io::ErrorKind::NotFound {
        return FileError::new("not-found", "The file or folder no longer exists.");
    }
    FileError::new("write-failed", "The file could not be written.")
}

fn validate_path(path: &str) -> Result<PathBuf, FileError> {
    if path.is_empty() || path.len() > MAX_PATH_BYTES {
        return Err(invalid_path("The selected file path is not valid."));
    }
    if path.contains('\0') {
        return Err(invalid_path("The selected file path is not valid."));
    }
    let candidate = PathBuf::from(path);
    if !candidate.is_absolute() {
        return Err(invalid_path("Only absolute file paths are supported."));
    }
    // The path normally comes from a native dialog. Reject parent traversal even if
    // a caller bypasses the UI, so the command cannot be pointed outside the chosen
    // absolute location.
    if candidate
        .components()
        .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(invalid_path("Paths containing '..' are not supported."));
    }
    Ok(candidate)
}

fn format_for_path(path: &Path) -> Result<FileFormat, FileError> {
    // A launcher offers LiNote for text/plain, and a text file does not need an
    // extension to be a note (a desktop note called `Idiums`, a `Makefile`). Such
    // a file is plain text; only a real, different extension is refused.
    let extension = path
        .extension()
        .map(|value| value.to_string_lossy().to_ascii_lowercase());
    match extension.as_deref() {
        None | Some("txt") => Ok(FileFormat::Txt),
        Some("md") => Ok(FileFormat::Md),
        Some(_) => Err(FileError::new(
            "unsupported-format",
            "LiNote can open and save .txt and .md files, or text files without an extension.",
        )),
    }
}

fn mtime_ms(metadata: &fs::Metadata) -> i64 {
    metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

/// 64-bit FNV-1a. This detects accidental external edits, not deliberate forgery;
/// the fingerprint is combined with size and modification time.
fn content_hash(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    hash
}

fn fingerprint_for(metadata: &fs::Metadata, bytes: &[u8]) -> String {
    format!(
        "{}-{}-{:016x}",
        metadata.len(),
        mtime_ms(metadata),
        content_hash(bytes)
    )
}

fn inspect(path: &Path) -> Result<Option<(fs::Metadata, Vec<u8>)>, FileError> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(io_error(error)),
    };
    if metadata.file_type().is_symlink() {
        return Err(FileError::new(
            "symlink",
            "Symbolic links are not supported for external files.",
        ));
    }
    if !metadata.is_file() {
        return Err(FileError::new(
            "not-a-file",
            "The selected path is not a regular file.",
        ));
    }
    if metadata.len() > MAX_FILE_BYTES as u64 {
        return Err(FileError::new(
            "too-large",
            format!(
                "The file is larger than the {} MiB limit.",
                MAX_FILE_BYTES / (1024 * 1024)
            ),
        ));
    }
    let bytes = fs::read(path).map_err(io_error)?;
    Ok(Some((metadata, bytes)))
}

fn metadata_for(metadata: &fs::Metadata, bytes: &[u8]) -> FileMetadata {
    FileMetadata {
        size_bytes: metadata.len(),
        mtime_ms: mtime_ms(metadata),
        fingerprint: fingerprint_for(metadata, bytes),
    }
}

pub fn read_file(path: &str) -> Result<ReadFileResult, FileError> {
    let path = validate_path(path)?;
    let format = format_for_path(&path)?;
    let Some((metadata, bytes)) = inspect(&path)? else {
        return Err(FileError::new(
            "not-found",
            "The selected file no longer exists.",
        ));
    };

    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        return Err(FileError::new(
            "invalid-encoding",
            "UTF-16 files are not supported. Save the file as UTF-8 and try again.",
        ));
    }
    let text = String::from_utf8(bytes).map_err(|_| {
        FileError::new(
            "invalid-encoding",
            "The file is not valid UTF-8 text and was not opened.",
        )
    })?;
    let metadata = metadata_for(&metadata, text.as_bytes());

    Ok(ReadFileResult {
        path: path.to_string_lossy().into_owned(),
        format,
        text,
        metadata,
    })
}

pub fn stat_file(path: &str) -> Result<Option<FileMetadata>, FileError> {
    let path = validate_path(path)?;
    format_for_path(&path)?;
    match inspect(&path)? {
        Some((metadata, bytes)) => Ok(Some(metadata_for(&metadata, &bytes))),
        None => Ok(None),
    }
}

fn temporary_path(target: &Path) -> Result<PathBuf, FileError> {
    let parent = target
        .parent()
        .ok_or_else(|| invalid_path("The selected file path is not valid."))?;
    if !parent.is_dir() {
        return Err(FileError::new(
            "not-found",
            "The destination folder no longer exists.",
        ));
    }
    let name = target
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("document");
    let counter = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    Ok(parent.join(format!(".{name}.linote-{pid}-{counter}.tmp")))
}

pub fn write_file(
    path: &str,
    contents: &str,
    expectation: &WriteExpectation,
) -> Result<FileMetadata, FileError> {
    let path = validate_path(path)?;
    format_for_path(&path)?;
    if contents.len() > MAX_FILE_BYTES {
        return Err(FileError::new(
            "too-large",
            format!(
                "The document is larger than the {} MiB limit.",
                MAX_FILE_BYTES / (1024 * 1024)
            ),
        ));
    }

    let current = inspect(&path)?;
    match (expectation, &current) {
        (WriteExpectation::Missing, Some((metadata, bytes))) => {
            return Err(FileError::conflict(
                "The file already exists. Choose whether to replace it.",
                Some(metadata_for(metadata, bytes)),
            ));
        }
        (WriteExpectation::Fingerprint { fingerprint }, Some((metadata, bytes))) => {
            let actual = metadata_for(metadata, bytes);
            if &actual.fingerprint != fingerprint {
                return Err(FileError::conflict(
                    "The file changed outside LiNote since it was last opened or saved.",
                    Some(actual),
                ));
            }
        }
        (WriteExpectation::Fingerprint { .. }, None) => {
            return Err(FileError::conflict(
                "The file was deleted outside LiNote. Use Save As to choose a new location.",
                None,
            ));
        }
        _ => {}
    }

    if let Some((metadata, _)) = &current {
        if metadata.permissions().readonly() {
            return Err(FileError::new(
                "permission-denied",
                "The file is read-only. Change its permissions or use Save As.",
            ));
        }
    }

    let temporary = temporary_path(&path)?;
    let write_result = (|| -> Result<(), FileError> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(io_error)?;
        file.write_all(contents.as_bytes()).map_err(io_error)?;
        file.sync_all().map_err(io_error)?;
        drop(file);

        if let Some((metadata, _)) = &current {
            // Preserve the user's existing file mode when replacing content.
            fs::set_permissions(&temporary, metadata.permissions()).map_err(io_error)?;
        }

        fs::rename(&temporary, &path).map_err(io_error)?;
        Ok(())
    })();

    if write_result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    write_result?;

    let metadata = fs::metadata(&path).map_err(io_error)?;
    Ok(metadata_for(&metadata, contents.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use std::io::Write;

    fn temp_dir() -> tempfile::TempDir {
        tempfile::tempdir().expect("temporary directory")
    }

    fn write_raw(path: &Path, bytes: &[u8]) {
        let mut file = File::create(path).expect("create");
        file.write_all(bytes).expect("write");
    }

    #[test]
    fn reads_utf8_with_bom_and_crlf_without_loss() {
        let directory = temp_dir();
        let path = directory.path().join("note.txt");
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice("Line one\r\nLine two\r\n".as_bytes());
        write_raw(&path, &bytes);

        let result = read_file(path.to_str().expect("utf8 path")).expect("read");
        assert_eq!(result.format, FileFormat::Txt);
        assert_eq!(result.text, "\u{FEFF}Line one\r\nLine two\r\n");
        assert!(result.metadata.size_bytes > 0);
    }

    #[test]
    fn reads_and_writes_an_extensionless_text_file() {
        let directory = temp_dir();
        let path = directory.path().join("Idiums");
        write_raw(&path, b"first line\nsecond line\n");
        let path_text = path.to_str().expect("utf8 path");

        let result = read_file(path_text).expect("read");
        assert_eq!(result.format, FileFormat::Txt);
        assert_eq!(result.text, "first line\nsecond line\n");

        let written = write_file(
            path_text,
            "changed\n",
            &WriteExpectation::Fingerprint {
                fingerprint: result.metadata.fingerprint,
            },
        )
        .expect("write");
        assert_eq!(written.size_bytes, 8);
        assert_eq!(fs::read_to_string(&path).expect("content"), "changed\n");
        assert_eq!(
            path.file_name().and_then(|name| name.to_str()),
            Some("Idiums")
        );
    }

    #[test]
    fn rejects_invalid_utf8_and_utf16() {
        let directory = temp_dir();
        let invalid = directory.path().join("invalid.txt");
        write_raw(&invalid, &[0x61, 0xFF, 0x62]);
        assert_eq!(
            read_file(invalid.to_str().expect("path"))
                .expect_err("invalid")
                .code,
            "invalid-encoding"
        );

        let utf16 = directory.path().join("utf16.md");
        write_raw(&utf16, &[0xFF, 0xFE, 0x61, 0x00]);
        assert_eq!(
            read_file(utf16.to_str().expect("path"))
                .expect_err("utf16")
                .code,
            "invalid-encoding"
        );
    }

    #[test]
    fn rejects_relative_unsupported_and_oversized_paths() {
        assert_eq!(
            read_file("relative.txt").expect_err("relative").code,
            "invalid-path"
        );
        assert_eq!(
            read_file("/tmp/note.html").expect_err("extension").code,
            "unsupported-format"
        );
        assert_eq!(
            read_file("/tmp/../etc/passwd.txt")
                .expect_err("traversal")
                .code,
            "invalid-path"
        );

        let directory = temp_dir();
        let large = directory.path().join("large.txt");
        let file = File::create(&large).expect("create");
        file.set_len(MAX_FILE_BYTES as u64 + 1).expect("size");
        assert_eq!(
            read_file(large.to_str().expect("path"))
                .expect_err("large")
                .code,
            "too-large"
        );
    }

    #[test]
    fn writes_atomically_and_detects_external_changes() {
        let directory = temp_dir();
        let path = directory.path().join("note.md");
        let path_text = path.to_str().expect("path");

        let created =
            write_file(path_text, "# First\n", &WriteExpectation::Missing).expect("create");
        assert_eq!(fs::read_to_string(&path).expect("content"), "# First\n");
        assert_eq!(
            write_file(path_text, "again", &WriteExpectation::Missing)
                .expect_err("exists")
                .code,
            "conflict"
        );

        let saved = write_file(
            path_text,
            "# Second\n",
            &WriteExpectation::Fingerprint {
                fingerprint: created.fingerprint.clone(),
            },
        )
        .expect("update");
        assert_ne!(saved.fingerprint, created.fingerprint);

        assert_eq!(
            write_file(
                path_text,
                "# Stale\n",
                &WriteExpectation::Fingerprint {
                    fingerprint: created.fingerprint,
                },
            )
            .expect_err("stale")
            .code,
            "conflict"
        );
        assert_eq!(fs::read_to_string(&path).expect("content"), "# Second\n");
    }

    #[test]
    fn detects_a_deleted_file_for_fingerprint_writes() {
        let directory = temp_dir();
        let path = directory.path().join("gone.txt");
        let path_text = path.to_str().expect("path");
        let created = write_file(path_text, "text", &WriteExpectation::Missing).expect("create");
        fs::remove_file(&path).expect("remove");

        let error = write_file(
            path_text,
            "text",
            &WriteExpectation::Fingerprint {
                fingerprint: created.fingerprint,
            },
        )
        .expect_err("deleted");
        assert_eq!(error.code, "conflict");
        assert!(error.current.is_none());
    }

    #[test]
    fn rejects_read_only_files_and_cleans_up_temporary_files() {
        let directory = temp_dir();
        let path = directory.path().join("readonly.txt");
        write_raw(&path, b"content");
        let mut permissions = fs::metadata(&path).expect("metadata").permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&path, permissions).expect("readonly");

        assert_eq!(
            write_file(path.to_str().expect("path"), "new", &WriteExpectation::Any)
                .expect_err("readonly")
                .code,
            "permission-denied"
        );
        let leftovers: Vec<_> = fs::read_dir(directory.path())
            .expect("dir")
            .filter_map(Result::ok)
            .filter(|entry| entry.file_name().to_string_lossy().contains(".linote-"))
            .collect();
        assert!(leftovers.is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symbolic_links() {
        let directory = temp_dir();
        let target = directory.path().join("target.txt");
        write_raw(&target, b"target");
        let link = directory.path().join("link.txt");
        std::os::unix::fs::symlink(&target, &link).expect("symlink");

        assert_eq!(
            read_file(link.to_str().expect("path"))
                .expect_err("symlink")
                .code,
            "symlink"
        );
        assert_eq!(
            write_file(link.to_str().expect("path"), "text", &WriteExpectation::Any)
                .expect_err("symlink")
                .code,
            "symlink"
        );
    }

    #[test]
    fn missing_file_stats_return_none() {
        let directory = temp_dir();
        let path = directory.path().join("missing.txt");
        assert!(stat_file(path.to_str().expect("path"))
            .expect("stat")
            .is_none());
    }
}
