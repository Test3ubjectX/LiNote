//! Portable local backup and staged restore.
//!
//! A backup is a ZIP container holding `manifest.json` and a consistent SQLite
//! snapshot copied with SQLite's online backup API. The container is explicitly
//! a backup, not an editable LiNote document.

use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

use linote_store::{now_ms, Store, SCHEMA_VERSION};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tempfile::TempDir;

pub const BACKUP_FORMAT: &str = "linote-backup";
pub const BACKUP_FORMAT_VERSION: i32 = 1;
pub const BACKUP_EXTENSION: &str = "linote-backup";
pub const MAX_ARCHIVE_BYTES: u64 = 256 * 1024 * 1024;
pub const MAX_DATABASE_BYTES: u64 = 512 * 1024 * 1024;
const MANIFEST_NAME: &str = "manifest.json";
const DATABASE_NAME: &str = "linote.db";
const MAX_MANIFEST_BYTES: u64 = 64 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupError {
    pub code: &'static str,
    pub message: String,
}

impl BackupError {
    pub(crate) fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    fn io(message: impl Into<String>) -> Self {
        Self::new("io", message)
    }

    fn invalid(message: impl Into<String>) -> Self {
        Self::new("invalid-backup", message)
    }
}

impl std::fmt::Display for BackupError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}", self.message)
    }
}

impl std::error::Error for BackupError {}

impl From<linote_store::StoreError> for BackupError {
    fn from(error: linote_store::StoreError) -> Self {
        match error {
            linote_store::StoreError::UnsupportedSchema { found, supported } => Self::new(
                "unsupported-version",
                format!(
                    "The backup uses database schema {found}; this build supports {supported}."
                ),
            ),
            other => Self::new("database", other.to_string()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupManifest {
    pub format: String,
    pub format_version: i32,
    pub created_at_ms: i64,
    pub app_version: String,
    pub schema_version: i32,
    pub database_sha256: String,
    pub database_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub manifest: BackupManifest,
    pub validated: bool,
}

#[derive(Debug)]
pub struct ValidatedBackup {
    pub summary: BackupSummary,
    pub _staging: TempDir,
    pub database_path: PathBuf,
}

#[cfg(unix)]
fn restrict(path: &Path, mode: u32) -> Result<(), BackupError> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(mode))
        .map_err(|error| BackupError::io(format!("Could not restrict backup permissions: {error}")))
}

#[cfg(not(unix))]
fn restrict(_path: &Path, _mode: u32) -> Result<(), BackupError> {
    Ok(())
}

fn hash_file(path: &Path) -> Result<(u64, String), BackupError> {
    let mut file = File::open(path)
        .map_err(|error| BackupError::io(format!("Could not read the backup snapshot: {error}")))?;
    let mut hasher = Sha256::new();
    let mut bytes: u64 = 0;
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(|error| {
            BackupError::io(format!("Could not read the backup snapshot: {error}"))
        })?;
        if read == 0 {
            break;
        }
        bytes += read as u64;
        if bytes > MAX_DATABASE_BYTES {
            return Err(BackupError::new(
                "too-large",
                "The LiNote database is too large to back up.",
            ));
        }
        hasher.update(&buffer[..read]);
    }
    let digest: String = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Ok((bytes, digest))
}

pub fn validate_backup_path(path: &str) -> Result<PathBuf, BackupError> {
    if path.is_empty() || path.len() > 4096 || path.contains('\0') {
        return Err(BackupError::new(
            "invalid-path",
            "The backup file path is not valid.",
        ));
    }
    let candidate = PathBuf::from(path);
    if !candidate.is_absolute()
        || candidate
            .components()
            .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(BackupError::new(
            "invalid-path",
            "Choose an absolute backup path without '..'.",
        ));
    }
    if candidate.extension().and_then(|value| value.to_str()) != Some(BACKUP_EXTENSION) {
        return Err(BackupError::new(
            "invalid-path",
            "LiNote backups use the .linote-backup extension.",
        ));
    }
    if let Ok(metadata) = fs::symlink_metadata(&candidate) {
        if metadata.file_type().is_symlink() {
            return Err(BackupError::new(
                "invalid-path",
                "Symbolic links are not supported for backups.",
            ));
        }
        if metadata.is_dir() {
            return Err(BackupError::new(
                "invalid-path",
                "The backup path is a directory.",
            ));
        }
    }
    let parent = candidate
        .parent()
        .ok_or_else(|| BackupError::new("invalid-path", "The backup folder is not valid."))?;
    if !parent.is_dir() {
        return Err(BackupError::new(
            "invalid-path",
            "The backup folder does not exist.",
        ));
    }
    Ok(candidate)
}

/// Creates and fully validates a backup archive, then atomically renames it to
/// the chosen target. The caller supplies a staging directory in app data.
pub fn create_backup(
    store: &Store,
    target: &Path,
    app_version: &str,
    staging_root: &Path,
) -> Result<BackupSummary, BackupError> {
    if let Ok(metadata) = fs::symlink_metadata(target) {
        if metadata.permissions().readonly() {
            return Err(BackupError::new(
                "permission-denied",
                "The backup file is read-only. Choose another location.",
            ));
        }
    }
    let staging = tempfile::Builder::new()
        .prefix("linote-backup-")
        .tempdir_in(staging_root)
        .map_err(|error| BackupError::io(format!("Could not prepare a backup: {error}")))?;
    let database_path = staging.path().join(DATABASE_NAME);
    store.backup_to(&database_path)?;
    restrict(&database_path, 0o600)?;
    let (database_bytes, database_sha256) = hash_file(&database_path)?;

    let manifest = BackupManifest {
        format: BACKUP_FORMAT.to_string(),
        format_version: BACKUP_FORMAT_VERSION,
        created_at_ms: now_ms(),
        app_version: app_version.to_string(),
        schema_version: store.schema_version()?,
        database_sha256,
        database_bytes,
    };
    let manifest_json = serde_json::to_vec_pretty(&manifest)
        .map_err(|error| BackupError::io(format!("Could not encode the manifest: {error}")))?;

    let temporary = target.with_extension("linote-backup.tmp");
    let _ = fs::remove_file(&temporary);
    let archive_result = (|| -> Result<(), BackupError> {
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| BackupError::io(format!("Could not create the backup: {error}")))?;
        restrict(&temporary, 0o600)?;
        let mut zip = zip::ZipWriter::new(file);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated)
            .unix_permissions(0o600);
        zip.start_file(MANIFEST_NAME, options)
            .map_err(|error| BackupError::io(format!("Could not write the backup: {error}")))?;
        zip.write_all(&manifest_json)
            .map_err(|error| BackupError::io(format!("Could not write the backup: {error}")))?;
        zip.start_file(DATABASE_NAME, options)
            .map_err(|error| BackupError::io(format!("Could not write the backup: {error}")))?;
        let mut database = File::open(&database_path).map_err(|error| {
            BackupError::io(format!("Could not read the backup snapshot: {error}"))
        })?;
        std::io::copy(&mut database, &mut zip)
            .map_err(|error| BackupError::io(format!("Could not write the backup: {error}")))?;
        let file = zip
            .finish()
            .map_err(|error| BackupError::io(format!("Could not finish the backup: {error}")))?;
        file.sync_all()
            .map_err(|error| BackupError::io(format!("Could not flush the backup: {error}")))?;

        // Validate the archive exactly as restore will before replacing the target.
        let validated = validate_backup(&temporary, staging_root)?;
        if validated.summary.manifest.database_sha256 != manifest.database_sha256 {
            return Err(BackupError::new(
                "integrity",
                "The generated backup failed its integrity check.",
            ));
        }
        Ok(())
    })();
    if let Err(error) = archive_result {
        let _ = fs::remove_file(&temporary);
        return Err(error);
    }

    if let Err(error) = fs::rename(&temporary, target) {
        let _ = fs::remove_file(&temporary);
        return Err(BackupError::io(format!(
            "Could not save the backup: {error}"
        )));
    }
    restrict(target, 0o600)?;
    Ok(BackupSummary {
        manifest,
        validated: true,
    })
}

/// Reads the archive into an isolated staging directory, verifies every entry,
/// checks the checksum, opens the database, runs migrations for older schemas,
/// and performs SQLite's integrity check. No entry path is ever used verbatim.
pub fn validate_backup(path: &Path, staging_root: &Path) -> Result<ValidatedBackup, BackupError> {
    let metadata = fs::metadata(path)
        .map_err(|error| BackupError::io(format!("Could not read the backup: {error}")))?;
    if !metadata.is_file() {
        return Err(BackupError::invalid("The selected path is not a file."));
    }
    if metadata.len() > MAX_ARCHIVE_BYTES {
        return Err(BackupError::new(
            "too-large",
            "The backup archive is larger than the supported limit.",
        ));
    }

    let file = File::open(path)
        .map_err(|error| BackupError::io(format!("Could not open the backup: {error}")))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|_| BackupError::invalid("The selected file is not a valid ZIP backup."))?;

    if archive.len() != 2 {
        return Err(BackupError::invalid(
            "The backup archive must contain exactly a manifest and a database.",
        ));
    }
    let mut names = Vec::new();
    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|_| BackupError::invalid("The backup archive is malformed."))?;
        if !entry.is_file() {
            return Err(BackupError::invalid(
                "The backup archive contains an unsupported entry.",
            ));
        }
        if let Some(mode) = entry.unix_mode() {
            if mode & 0o170000 == 0o120000 {
                return Err(BackupError::invalid(
                    "The backup archive contains a symbolic link.",
                ));
            }
        }
        // zip 9 returns the name as a Result because a malformed entry may not be
        // valid Unicode; reject it rather than guessing.
        let name = entry
            .name()
            .map_err(|_| BackupError::invalid("A backup entry has an invalid name."))?
            .to_string();
        if name != MANIFEST_NAME && name != DATABASE_NAME {
            return Err(BackupError::invalid(
                "The backup archive contains an unexpected entry.",
            ));
        }
        if names.iter().any(|existing| existing == &name) {
            return Err(BackupError::invalid(
                "The backup archive contains duplicate entries.",
            ));
        }
        if entry.size() > MAX_DATABASE_BYTES {
            return Err(BackupError::new(
                "too-large",
                "A backup entry is larger than the supported limit.",
            ));
        }
        names.push(name);
    }
    if !names.iter().any(|name| name == MANIFEST_NAME)
        || !names.iter().any(|name| name == DATABASE_NAME)
    {
        return Err(BackupError::invalid(
            "The backup is missing its manifest or database.",
        ));
    }

    let manifest_bytes = {
        let mut entry = archive
            .by_name(MANIFEST_NAME)
            .map_err(|_| BackupError::invalid("The backup manifest is missing."))?;
        let mut bytes = Vec::new();
        entry
            .by_ref()
            .take(MAX_MANIFEST_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|error| BackupError::io(format!("Could not read the manifest: {error}")))?;
        if bytes.len() as u64 > MAX_MANIFEST_BYTES {
            return Err(BackupError::invalid("The backup manifest is too large."));
        }
        bytes
    };
    let manifest: BackupManifest = serde_json::from_slice(&manifest_bytes)
        .map_err(|_| BackupError::invalid("The backup manifest is malformed."))?;
    if manifest.format != BACKUP_FORMAT {
        return Err(BackupError::invalid(
            "The selected file is not a LiNote backup.",
        ));
    }
    if manifest.format_version != BACKUP_FORMAT_VERSION {
        return Err(BackupError::new(
            "unsupported-version",
            format!(
                "Unsupported backup format version {}. This build supports version {}.",
                manifest.format_version, BACKUP_FORMAT_VERSION
            ),
        ));
    }
    if manifest.schema_version > SCHEMA_VERSION {
        return Err(BackupError::new(
            "unsupported-version",
            format!(
                "The backup uses database schema {}; this build supports up to {}.",
                manifest.schema_version, SCHEMA_VERSION
            ),
        ));
    }
    if manifest.database_bytes == 0 || manifest.database_bytes > MAX_DATABASE_BYTES {
        return Err(BackupError::invalid("The backup database size is invalid."));
    }
    if manifest.database_sha256.len() != 64
        || !manifest
            .database_sha256
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit())
    {
        return Err(BackupError::invalid(
            "The backup integrity value is invalid.",
        ));
    }

    let staging = tempfile::Builder::new()
        .prefix("linote-restore-")
        .tempdir_in(staging_root)
        .map_err(|error| BackupError::io(format!("Could not stage the backup: {error}")))?;
    let database_path = staging.path().join(DATABASE_NAME);
    {
        let mut entry = archive
            .by_name(DATABASE_NAME)
            .map_err(|_| BackupError::invalid("The backup database is missing."))?;
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&database_path)
            .map_err(|error| BackupError::io(format!("Could not stage the database: {error}")))?;
        restrict(&database_path, 0o600)?;
        let mut writer = file;
        let mut hasher = Sha256::new();
        let mut copied: u64 = 0;
        let mut buffer = [0_u8; 64 * 1024];
        loop {
            let read = entry.read(&mut buffer).map_err(|error| {
                BackupError::io(format!("Could not read the database: {error}"))
            })?;
            if read == 0 {
                break;
            }
            copied += read as u64;
            if copied > MAX_DATABASE_BYTES {
                return Err(BackupError::new(
                    "too-large",
                    "The backup database is larger than the supported limit.",
                ));
            }
            hasher.update(&buffer[..read]);
            writer.write_all(&buffer[..read]).map_err(|error| {
                BackupError::io(format!("Could not stage the database: {error}"))
            })?;
        }
        writer
            .sync_all()
            .map_err(|error| BackupError::io(format!("Could not flush the database: {error}")))?;
        if copied != manifest.database_bytes {
            return Err(BackupError::invalid(
                "The backup database size does not match its manifest.",
            ));
        }
        let digest: String = hasher
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        if digest != manifest.database_sha256 {
            return Err(BackupError::new(
                "integrity",
                "The backup database failed its checksum.",
            ));
        }
    }

    let store = Store::open(&database_path)?;
    store.integrity_check()?;
    let schema = store.schema_version()?;
    drop(store);
    if schema != SCHEMA_VERSION {
        return Err(BackupError::new(
            "unsupported-version",
            "The backup database could not be upgraded to the current schema.",
        ));
    }
    for suffix in ["-wal", "-shm"] {
        let sidecar = PathBuf::from(format!("{}{suffix}", database_path.display()));
        let _ = fs::remove_file(sidecar);
    }

    Ok(ValidatedBackup {
        summary: BackupSummary {
            manifest,
            validated: true,
        },
        _staging: staging,
        database_path,
    })
}

/// Applies a validated database while keeping a safety snapshot. If the copy
/// fails or the restored database is invalid, the safety snapshot is copied back.
pub fn apply_restore(
    store: &mut Store,
    staged_database: &Path,
    safety_path: &Path,
) -> Result<(), BackupError> {
    store.backup_to(safety_path)?;
    restrict(safety_path, 0o600)?;
    match store.restore_from_database(staged_database) {
        Ok(()) => Ok(()),
        Err(error) => {
            let rollback = store.restore_from_database(safety_path);
            match rollback {
                Ok(()) => Err(BackupError::from(error)),
                Err(rollback_error) => Err(BackupError::new(
                    "restore-rollback-failed",
                    format!(
                        "The restore failed and the previous database could not be restored automatically: {rollback_error}. A recovery copy is available at {}.",
                        safety_path.display()
                    ),
                )),
            }
        }
    }
}

/// If LiNote was interrupted mid-restore, prefer the validated safety snapshot
/// unless the live database is already healthy.
pub fn recover_interrupted_restore(database_path: &Path) {
    let directory = match database_path.parent() {
        Some(directory) => directory,
        None => return,
    };
    let marker = directory.join("restore.pending");
    if !marker.exists() {
        return;
    }
    let safety = directory.join("linote.db.pre-restore");
    let live_healthy = database_path.exists()
        && Store::open(database_path)
            .and_then(|store| store.integrity_check().map(|_| store))
            .is_ok();
    if !live_healthy && safety.exists() {
        let _ = fs::remove_file(marker);
        for suffix in ["-wal", "-shm"] {
            let sidecar = PathBuf::from(format!("{}{suffix}", database_path.display()));
            let _ = fs::remove_file(sidecar);
        }
        let _ = fs::copy(&safety, database_path);
        let _ = restrict(database_path, 0o600);
        return;
    }
    if live_healthy {
        let _ = fs::remove_file(&marker);
    }
}

pub fn write_marker(database_path: &Path) -> Result<(), BackupError> {
    let directory = database_path
        .parent()
        .ok_or_else(|| BackupError::invalid("The database path is invalid."))?;
    let marker = directory.join("restore.pending");
    fs::write(&marker, b"restore in progress")
        .map_err(|error| BackupError::io(format!("Could not prepare the restore: {error}")))?;
    restrict(&marker, 0o600)
}

pub fn clear_marker(database_path: &Path) {
    if let Some(directory) = database_path.parent() {
        let _ = fs::remove_file(directory.join("restore.pending"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    fn store_with_data(path: &Path) -> Store {
        let mut store = Store::open(path).expect("store");
        store
            .create_note_tab(
                "Backup note",
                r#"{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"kept"}]}]}}"#,
                "rich",
            )
            .expect("note");
        store
            .save_setting("appearance", "{\"mode\":\"dark\"}")
            .expect("setting");
        store
    }

    #[test]
    fn creates_validates_and_restores_a_backup() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        let store = store_with_data(&source_path);
        let target = directory.path().join("workspace.linote-backup");
        let summary = create_backup(&store, &target, "0.1.0", directory.path()).expect("backup");
        assert_eq!(summary.manifest.format, BACKUP_FORMAT);
        assert!(summary.validated);
        assert_eq!(summary.manifest.schema_version, SCHEMA_VERSION);

        let validated = validate_backup(&target, directory.path()).expect("validate");
        assert_eq!(
            validated.summary.manifest.database_sha256,
            summary.manifest.database_sha256
        );
        let mut restored = Store::open_in_memory().expect("target store");
        apply_restore(
            &mut restored,
            &validated.database_path,
            &directory.path().join("safety.db"),
        )
        .expect("restore");
        let workspace = restored.load_workspace().expect("workspace");
        assert_eq!(workspace.tabs.len(), 1);
        assert_eq!(workspace.tabs[0].note.title, "Backup note");
        assert_eq!(
            restored
                .get_setting("appearance")
                .expect("setting")
                .as_deref(),
            Some("{\"mode\":\"dark\"}")
        );
    }

    #[test]
    fn rejects_traversal_entries_and_bad_manifests() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("bad.linote-backup");
        {
            let file = File::create(&path).expect("file");
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file("../escape.db", options).expect("entry");
            zip.write_all(b"not a database").expect("write");
            zip.finish().expect("finish");
        }
        assert_eq!(
            validate_backup(&path, directory.path())
                .expect_err("traversal")
                .code,
            "invalid-backup"
        );

        let path = directory.path().join("empty.linote-backup");
        {
            let file = File::create(&path).expect("file");
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file(MANIFEST_NAME, options).expect("entry");
            zip.write_all(b"{}").expect("write");
            zip.start_file(DATABASE_NAME, options).expect("entry");
            zip.write_all(b"not a database").expect("write");
            zip.finish().expect("finish");
        }
        assert_eq!(
            validate_backup(&path, directory.path())
                .expect_err("manifest")
                .code,
            "invalid-backup"
        );
    }

    #[test]
    fn backs_up_workspace_order_view_state_and_file_associations() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        let mut store = Store::open(&source_path).expect("store");
        let first = store
            .create_note_tab(
                "First",
                r#"{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"first"}]}]}}"#,
                "rich",
            )
            .expect("first");
        let second = store
            .create_file_note_tab(
                "assoc.md",
                r#"{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"second"}]}]}}"#,
                "plain",
                linote_store::ExternalFileRecord {
                    path: "/tmp/assoc.md".to_string(),
                    format: linote_store::ExternalFormat::Md,
                    fingerprint: "12-34-abc".to_string(),
                    mtime_ms: 34,
                    size_bytes: 12,
                },
            )
            .expect("second");
        store.set_active_tab(&first.note.id).expect("active");
        store
            .save_tab_view(
                &first.note.id,
                linote_store::ViewState {
                    cursor_anchor: 4,
                    cursor_head: 7,
                    scroll_top: 12.5,
                },
            )
            .expect("view");
        let target = directory.path().join("workspace.linote-backup");
        create_backup(&store, &target, "0.1.0", directory.path()).expect("backup");
        let validated = validate_backup(&target, directory.path()).expect("validate");

        let mut restored = Store::open_in_memory().expect("restore target");
        apply_restore(
            &mut restored,
            &validated.database_path,
            &directory.path().join("safety.db"),
        )
        .expect("restore");
        let workspace = restored.load_workspace().expect("workspace");
        assert_eq!(
            workspace.active_note_id.as_deref(),
            Some(first.note.id.as_str())
        );
        assert_eq!(workspace.tabs.len(), 2);
        assert_eq!(workspace.tabs[0].note_id, first.note.id);
        assert_eq!(workspace.tabs[1].note_id, second.note.id);
        assert_eq!(workspace.tabs[0].cursor_anchor, 4);
        assert_eq!(workspace.tabs[0].cursor_head, 7);
        assert!((workspace.tabs[0].scroll_top - 12.5).abs() < f64::EPSILON);
        assert_eq!(
            workspace.tabs[1].note.external_path.as_deref(),
            Some("/tmp/assoc.md")
        );
        assert_eq!(
            workspace.tabs[1].note.mode,
            linote_store::EditingMode::Plain
        );
    }

    fn healthy_store(path: &Path, title: &str) {
        let mut store = Store::open(path).expect("store");
        store
            .create_note_tab(
                title,
                r#"{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"kept"}]}]}}"#,
                "rich",
            )
            .expect("note");
    }

    fn titles(path: &Path) -> Vec<String> {
        Store::open(path)
            .expect("open")
            .load_workspace()
            .expect("workspace")
            .tabs
            .into_iter()
            .map(|tab| tab.note.title)
            .collect()
    }

    #[test]
    fn interrupted_restore_restores_the_safety_copy_when_the_live_database_is_missing() {
        let directory = tempfile::tempdir().expect("temp dir");
        let database = directory.path().join("linote.db");
        let safety = directory.path().join("linote.db.pre-restore");
        healthy_store(&safety, "Pre-restore");
        write_marker(&database).expect("marker");

        recover_interrupted_restore(&database);

        assert!(database.exists());
        assert_eq!(titles(&database), vec!["Pre-restore".to_string()]);
        assert!(!directory.path().join("restore.pending").exists());
    }

    #[test]
    fn interrupted_restore_replaces_a_corrupt_live_database() {
        let directory = tempfile::tempdir().expect("temp dir");
        let database = directory.path().join("linote.db");
        let safety = directory.path().join("linote.db.pre-restore");
        healthy_store(&safety, "Pre-restore");
        fs::write(&database, b"corrupt database bytes").expect("corrupt");
        write_marker(&database).expect("marker");

        recover_interrupted_restore(&database);

        assert_eq!(titles(&database), vec!["Pre-restore".to_string()]);
        assert!(!directory.path().join("restore.pending").exists());
    }

    #[test]
    fn interrupted_restore_keeps_a_healthy_live_database_and_clears_the_marker() {
        let directory = tempfile::tempdir().expect("temp dir");
        let database = directory.path().join("linote.db");
        let safety = directory.path().join("linote.db.pre-restore");
        healthy_store(&database, "Current");
        healthy_store(&safety, "Pre-restore");
        write_marker(&database).expect("marker");

        recover_interrupted_restore(&database);

        assert_eq!(titles(&database), vec!["Current".to_string()]);
        assert!(!directory.path().join("restore.pending").exists());
    }

    #[test]
    fn recovery_without_a_marker_does_nothing() {
        let directory = tempfile::tempdir().expect("temp dir");
        let database = directory.path().join("linote.db");
        healthy_store(&database, "Current");

        recover_interrupted_restore(&database);

        assert_eq!(titles(&database), vec!["Current".to_string()]);
        assert!(!directory.path().join("restore.pending").exists());
    }

    #[test]
    #[ignore = "performance baseline; run with --ignored --nocapture"]
    fn backup_performance_baseline() {
        use std::time::Instant;

        fn document(words: usize) -> String {
            let vocabulary = [
                "notepad",
                "document",
                "editor",
                "paragraph",
                "writing",
                "local",
            ];
            let mut text = Vec::with_capacity(words);
            for index in 0..words {
                text.push(format!(
                    "{}{}",
                    vocabulary[index % vocabulary.len()],
                    index % 97
                ));
            }
            format!(
                r#"{{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{{"type":"doc","content":[{{"type":"paragraph","attrs":{{"align":"left"}},"content":[{{"type":"text","text":"{}"}}]}}]}}}}"#,
                text.join(" ")
            )
        }

        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        let mut store = Store::open(&source_path).expect("store");
        let small = document(5_000);
        let large = document(50_000);
        for index in 0..20 {
            store
                .create_note_tab(&format!("Note {index}"), &small, "rich")
                .expect("create");
        }
        store
            .create_note_tab("Large", &large, "rich")
            .expect("create");

        let target = directory.path().join("workspace.linote-backup");
        let start = Instant::now();
        create_backup(&store, &target, "0.1.0", directory.path()).expect("create");
        let create_ms = start.elapsed().as_secs_f64() * 1000.0;

        let start = Instant::now();
        let validated = validate_backup(&target, directory.path()).expect("validate");
        let validate_ms = start.elapsed().as_secs_f64() * 1000.0;

        let mut restored = Store::open_in_memory().expect("target store");
        let start = Instant::now();
        apply_restore(
            &mut restored,
            &validated.database_path,
            &directory.path().join("safety.db"),
        )
        .expect("restore");
        let restore_ms = start.elapsed().as_secs_f64() * 1000.0;

        let archive_bytes = fs::metadata(&target)
            .map(|metadata| metadata.len())
            .unwrap_or(0);
        println!("\nLiNote backup baseline (21 notes, 20 x 5k + 1 x 50k words)");
        println!(
            "{:44}{:>10.3} ms",
            "create backup (snapshot + zip + validate)", create_ms
        );
        println!(
            "{:44}{:>10.3} ms",
            "validate backup (extract + migrate + integrity)", validate_ms
        );
        println!(
            "{:44}{:>10.3} ms",
            "apply restore (safety copy + replace + integrity)", restore_ms
        );
        println!("{:44}{:>10} bytes", "archive size", archive_bytes);
    }

    proptest! {
        #![proptest_config(proptest::prelude::ProptestConfig::with_cases(128))]

        /// Arbitrary path strings must never panic the validator, and anything it
        /// accepts must be an absolute `.linote-backup` path without traversal.
        #[test]
        fn backup_path_validation_is_total_and_strict(path in ".{0,4096}") {
            let directory = tempfile::tempdir().expect("temp dir");
            let _ = directory;
            match validate_backup_path(&path) {
                Ok(accepted) => {
                    prop_assert!(accepted.is_absolute());
                    prop_assert!(!accepted
                        .components()
                        .any(|component| matches!(component, Component::ParentDir)));
                    prop_assert_eq!(
                        accepted.extension().and_then(|value| value.to_str()),
                        Some(BACKUP_EXTENSION)
                    );
                    prop_assert!(accepted.parent().is_some_and(|parent| parent.is_dir()));
                }
                Err(error) => {
                    prop_assert!(!error.code.is_empty());
                    prop_assert!(!error.message.is_empty());
                }
            }
        }

        /// NUL bytes can never appear in a filesystem path.
        #[test]
        fn backup_paths_reject_nul_bytes(before in ".{0,60}", after in ".{0,60}") {
            let directory = tempfile::tempdir().expect("temp dir");
            let path = format!("{}/{before}\0{after}", directory.path().display());
            prop_assert_eq!(validate_backup_path(&path).expect_err("nul").code, "invalid-path");
        }
    }

    #[test]
    fn backs_up_and_restores_an_empty_workspace() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("empty.db");
        let store = Store::open(&source_path).expect("store");
        let target = directory.path().join("empty.linote-backup");
        create_backup(&store, &target, "0.1.0", directory.path()).expect("backup");
        let validated = validate_backup(&target, directory.path()).expect("validate");

        let mut restored = Store::open_in_memory().expect("restore target");
        apply_restore(
            &mut restored,
            &validated.database_path,
            &directory.path().join("safety.db"),
        )
        .expect("restore");
        let workspace = restored.load_workspace().expect("workspace");
        assert!(workspace.tabs.is_empty());
        assert!(workspace.active_note_id.is_none());
        assert!(restored.load_settings().expect("settings").is_empty());
    }

    #[test]
    fn restored_database_survives_application_restart() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        let store = store_with_data(&source_path);
        let backup_path = directory.path().join("restart.linote-backup");
        create_backup(&store, &backup_path, "0.1.0", directory.path()).expect("backup");
        let validated = validate_backup(&backup_path, directory.path()).expect("validate");

        let target_path = directory.path().join("target.db");
        {
            let mut target = Store::open(&target_path).expect("target");
            apply_restore(
                &mut target,
                &validated.database_path,
                &directory.path().join("safety.db"),
            )
            .expect("restore");
        }
        drop(validated);

        let mut reopened = Store::open(&target_path).expect("reopen");
        let workspace = reopened.load_workspace().expect("workspace");
        assert_eq!(workspace.tabs.len(), 1);
        assert_eq!(workspace.tabs[0].note.title, "Backup note");
        assert_eq!(
            reopened
                .get_setting("appearance")
                .expect("setting")
                .as_deref(),
            Some("{\"mode\":\"dark\"}")
        );
    }

    #[test]
    fn failed_restore_keeps_the_existing_database() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        let store = store_with_data(&source_path);
        let backup_path = directory.path().join("valid.linote-backup");
        create_backup(&store, &backup_path, "0.1.0", directory.path()).expect("backup");
        validate_backup(&backup_path, directory.path()).expect("validate");

        let target_path = directory.path().join("target.db");
        let mut target = Store::open(&target_path).expect("target");
        target
            .create_note_tab(
                "Current note",
                r#"{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"current"}]}]}}"#,
                "rich",
            )
            .expect("current note");

        let bad_database = directory.path().join("bad.db");
        fs::write(&bad_database, b"this is not a SQLite database").expect("bad db");
        let safety = directory.path().join("safety.db");
        assert!(apply_restore(&mut target, &bad_database, &safety).is_err());

        let workspace = target.load_workspace().expect("workspace after rollback");
        assert_eq!(workspace.tabs.len(), 1);
        assert_eq!(workspace.tabs[0].note.title, "Current note");
        assert!(safety.exists());
        assert!(target.integrity_check().is_ok());
    }

    #[test]
    fn rejects_missing_entries_and_bad_checksums() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        let store = store_with_data(&source_path);
        let valid = directory.path().join("valid.linote-backup");
        create_backup(&store, &valid, "0.1.0", directory.path()).expect("backup");

        let mut archive = zip::ZipArchive::new(File::open(&valid).expect("open")).expect("archive");
        let manifest: BackupManifest =
            serde_json::from_reader(archive.by_name(MANIFEST_NAME).expect("manifest"))
                .expect("manifest json");

        let missing = directory.path().join("missing.linote-backup");
        {
            let file = File::create(&missing).expect("file");
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file(MANIFEST_NAME, options).expect("entry");
            zip.write_all(&serde_json::to_vec(&manifest).expect("json"))
                .expect("write");
            zip.finish().expect("finish");
        }
        assert_eq!(
            validate_backup(&missing, directory.path())
                .expect_err("missing database")
                .code,
            "invalid-backup"
        );

        let corrupt = directory.path().join("corrupt-db.linote-backup");
        {
            let file = File::create(&corrupt).expect("file");
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file(MANIFEST_NAME, options).expect("entry");
            zip.write_all(&serde_json::to_vec(&manifest).expect("json"))
                .expect("write");
            zip.start_file(DATABASE_NAME, options).expect("entry");
            zip.write_all(&vec![b'x'; manifest.database_bytes as usize])
                .expect("write");
            zip.finish().expect("finish");
        }
        assert_eq!(
            validate_backup(&corrupt, directory.path())
                .expect_err("checksum")
                .code,
            "integrity"
        );
    }

    #[test]
    fn rejects_unsupported_backup_versions_and_bad_archives() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        store_with_data(&source_path);
        let target = directory.path().join("future.linote-backup");
        {
            let store = Store::open(&source_path).expect("store");
            create_backup(&store, &target, "0.1.0", directory.path()).expect("backup");
        }

        // Rewrite the manifest with a future version but leave the database intact.
        let bytes = fs::read(&target).expect("read");
        let mut archive = zip::ZipArchive::new(std::io::Cursor::new(bytes)).expect("archive");
        let mut manifest: BackupManifest =
            serde_json::from_reader(archive.by_name(MANIFEST_NAME).expect("manifest"))
                .expect("manifest json");
        manifest.format_version = 99;
        let manifest_json = serde_json::to_vec(&manifest).expect("json");
        let mut database = Vec::new();
        archive
            .by_name(DATABASE_NAME)
            .expect("db")
            .read_to_end(&mut database)
            .expect("db read");
        drop(archive);

        let future_path = directory.path().join("future-version.linote-backup");
        {
            let file = File::create(&future_path).expect("file");
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file(MANIFEST_NAME, options).expect("entry");
            zip.write_all(&manifest_json).expect("write");
            zip.start_file(DATABASE_NAME, options).expect("entry");
            zip.write_all(&database).expect("write");
            zip.finish().expect("finish");
        }
        assert_eq!(
            validate_backup(&future_path, directory.path())
                .expect_err("version")
                .code,
            "unsupported-version"
        );

        let corrupt = directory.path().join("corrupt.linote-backup");
        fs::write(&corrupt, b"not a zip").expect("corrupt");
        assert_eq!(
            validate_backup(&corrupt, directory.path())
                .expect_err("corrupt")
                .code,
            "invalid-backup"
        );
    }
}
