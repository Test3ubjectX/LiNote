//! Local SQLite persistence for LiNote.
//!
//! The store owns the connection, applies versioned migrations, validates values
//! at the trust boundary, and exposes typed operations only. No SQL or arbitrary
//! path ever crosses into the frontend.

mod migrations;
mod models;
mod notes;
mod settings;
mod workspace;

pub use models::{
    CleanupResult, CloseResult, CreatedTab, EditingMode, ExternalFileRecord, ExternalFormat,
    NoteRecord, PendingCloseRecord, RestoredTab, ValidationRecord, ViewState, WorkspaceMeta,
    WorkspaceSnapshot, WorkspaceTabRecord,
};

use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension};
use thiserror::Error;

/// Schema version recorded in `PRAGMA user_version`.
///
/// 1 = validation table; 2 = notes/workspace/settings/pending
/// closes; 3 = external TXT/Markdown file association metadata.
pub const SCHEMA_VERSION: i32 = 3;

/// How long a closed temporary note remains recoverable.
pub const CLOSE_RETENTION_MS: i64 = 5_000;

/// Internal notes are local text documents, not arbitrary attachments. The
/// The external-file limit is 10 MiB; JSON escaping can expand text, so the stored
/// envelope allows 32 MiB.
pub const MAX_DOCUMENT_BYTES: usize = 32 * 1024 * 1024;
pub const MAX_TITLE_BYTES: usize = 200;
pub const MAX_SETTING_VALUE_BYTES: usize = 16 * 1024;
pub const MAX_EXTERNAL_PATH_BYTES: usize = 4096;
pub const MAX_FINGERPRINT_BYTES: usize = 256;

const MAX_LABEL_BYTES: usize = 200;
const MAX_VALUE_BYTES: usize = 64 * 1024;

#[derive(Debug, Error)]
pub enum StoreError {
    #[error("database error: {0}")]
    Sqlite(#[from] rusqlite::Error),

    #[error("unsupported database schema version {found}; this build supports up to {supported}")]
    UnsupportedSchema { found: i32, supported: i32 },

    #[error("invalid input: {0}")]
    InvalidInput(&'static str),

    #[error("invalid document: {0}")]
    InvalidDocument(String),

    #[error("invalid identifier: {0}")]
    InvalidId(String),

    #[error("note not found")]
    NoteNotFound,

    #[error("pending close not found or expired")]
    PendingCloseMissing,

    #[error("note was modified by another save (revision conflict)")]
    RevisionConflict,

    #[error("note has no matching external file association")]
    ExternalFileNotAssociated,

    #[error("database integrity check failed: {0}")]
    IntegrityCheck(String),

    #[error("invalid backup database: {0}")]
    InvalidBackup(String),

    #[error("a row written by the store could not be read back")]
    MissingAfterWrite,
}

impl StoreError {
    /// User-facing text for the interface. Raw SQLite details (column names, SQL
    /// fragments) stay in the backend so a storage fault never leaks internals or
    /// looks like an empty workspace.
    pub fn user_message(&self) -> String {
        match self {
            StoreError::Sqlite(_) | StoreError::MissingAfterWrite => {
                "LiNote could not read or write its notes database. Your existing data was left unchanged.".to_string()
            }
            StoreError::UnsupportedSchema { found, supported } => format!(
                "This notes database was created by a newer version of LiNote (schema {found}); this build supports up to {supported}."
            ),
            StoreError::InvalidInput(message) => format!("The request was rejected: {message}."),
            StoreError::InvalidDocument(_) => {
                "A stored note contains an invalid document and was not loaded.".to_string()
            }
            StoreError::InvalidId(_) => "The request contained an invalid identifier.".to_string(),
            StoreError::NoteNotFound => "That note no longer exists.".to_string(),
            StoreError::PendingCloseMissing => {
                "That closed note can no longer be restored.".to_string()
            }
            StoreError::RevisionConflict => {
                "This note changed after it was loaded. Reopen it and try again.".to_string()
            }
            StoreError::ExternalFileNotAssociated => {
                "This note has no associated file.".to_string()
            }
            StoreError::IntegrityCheck(_) => {
                "The notes database failed its integrity check. Restore a backup or start a new database.".to_string()
            }
            StoreError::InvalidBackup(message) => format!("The backup was rejected: {message}"),
        }
    }
}

/// Owns the SQLite connection. Callers wrap it in a `Mutex` when shared across
/// Tauri command threads because `Connection` is `Send` but not `Sync`.
#[derive(Debug)]
pub struct Store {
    pub(crate) connection: Connection,
}

impl Store {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, StoreError> {
        let connection = Connection::open(path)?;
        Self::from_connection(connection)
    }

    /// In-memory stores are used by unit tests; the application always uses a file.
    pub fn open_in_memory() -> Result<Self, StoreError> {
        let connection = Connection::open_in_memory()?;
        Self::from_connection(connection)
    }

    fn from_connection(mut connection: Connection) -> Result<Self, StoreError> {
        connection.busy_timeout(Duration::from_secs(5))?;
        connection.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;",
        )?;

        migrations::migrate(&mut connection)?;
        Ok(Self { connection })
    }

    pub fn schema_version(&self) -> Result<i32, StoreError> {
        Ok(self
            .connection
            .pragma_query_value(None, "user_version", |row| row.get(0))?)
    }

    /// Runs SQLite's integrity check. Used after restoring a backup and when
    /// recovering an interrupted restore.
    pub fn integrity_check(&self) -> Result<(), StoreError> {
        let result: String =
            self.connection
                .pragma_query_value(None, "integrity_check", |row| row.get(0))?;
        if result == "ok" {
            Ok(())
        } else {
            Err(StoreError::IntegrityCheck(result))
        }
    }

    /// Uses SQLite's online backup API so a live WAL database is copied
    /// consistently. The destination is replaced, never appended to.
    pub fn backup_to(&self, path: &Path) -> Result<(), StoreError> {
        let _ = std::fs::remove_file(path);
        self.connection.backup(
            rusqlite::MAIN_DB,
            path,
            None::<fn(rusqlite::backup::Progress)>,
        )?;
        Ok(())
    }

    /// Replaces the current database contents with a previously validated SQLite
    /// backup. The caller must preserve a safety copy before invoking this.
    pub fn restore_from_database(&mut self, staged: &Path) -> Result<(), StoreError> {
        let source = Connection::open(staged)?;
        let source_version: i32 =
            source.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if source_version > SCHEMA_VERSION {
            return Err(StoreError::UnsupportedSchema {
                found: source_version,
                supported: SCHEMA_VERSION,
            });
        }
        if source_version != SCHEMA_VERSION {
            return Err(StoreError::InvalidBackup(format!(
                "backup schema version {source_version} does not match {SCHEMA_VERSION}"
            )));
        }
        let integrity: String =
            source.pragma_query_value(None, "integrity_check", |row| row.get(0))?;
        if integrity != "ok" {
            return Err(StoreError::IntegrityCheck(integrity));
        }

        let backup = rusqlite::backup::Backup::new(&source, &mut self.connection)?;
        backup.run_to_completion(
            100,
            Duration::from_millis(5),
            None::<fn(rusqlite::backup::Progress)>,
        )?;
        drop(backup);
        drop(source);

        self.integrity_check()?;
        if self.schema_version()? != SCHEMA_VERSION {
            return Err(StoreError::InvalidBackup(
                "restored database has an unexpected schema version".to_string(),
            ));
        }
        Ok(())
    }

    // ----- validation records (retained for the developer prototype) -----

    fn validate(label: &str, value: &str) -> Result<(), StoreError> {
        if label.trim().is_empty() {
            return Err(StoreError::InvalidInput("label must not be empty"));
        }
        if label.len() > MAX_LABEL_BYTES {
            return Err(StoreError::InvalidInput("label is too long"));
        }
        if value.len() > MAX_VALUE_BYTES {
            return Err(StoreError::InvalidInput("value is too long"));
        }
        Ok(())
    }

    pub fn create_validation_record(
        &self,
        label: &str,
        value: &str,
    ) -> Result<ValidationRecord, StoreError> {
        Self::validate(label, value)?;
        self.connection.execute(
            "INSERT INTO validation_records (label, value) VALUES (?1, ?2)",
            rusqlite::params![label, value],
        )?;
        let id = self.connection.last_insert_rowid();
        self.get_validation_record(id)?
            .ok_or(StoreError::MissingAfterWrite)
    }

    pub fn get_validation_record(&self, id: i64) -> Result<Option<ValidationRecord>, StoreError> {
        self.connection
            .query_row(
                "SELECT id, label, value, updated_at FROM validation_records WHERE id = ?1",
                rusqlite::params![id],
                |row| {
                    Ok(ValidationRecord {
                        id: row.get(0)?,
                        label: row.get(1)?,
                        value: row.get(2)?,
                        updated_at: row.get(3)?,
                    })
                },
            )
            .optional()
            .map_err(StoreError::from)
    }

    pub fn update_validation_record(
        &self,
        id: i64,
        label: &str,
        value: &str,
    ) -> Result<Option<ValidationRecord>, StoreError> {
        Self::validate(label, value)?;
        let changed = self.connection.execute(
            "UPDATE validation_records
             SET label = ?2, value = ?3, updated_at = datetime('now')
             WHERE id = ?1",
            rusqlite::params![id, label, value],
        )?;
        if changed == 0 {
            return Ok(None);
        }
        self.get_validation_record(id)
    }

    pub fn delete_validation_record(&self, id: i64) -> Result<bool, StoreError> {
        let removed = self.connection.execute(
            "DELETE FROM validation_records WHERE id = ?1",
            rusqlite::params![id],
        )?;
        Ok(removed > 0)
    }

    pub fn count_validation_records(&self) -> Result<i64, StoreError> {
        Ok(self
            .connection
            .query_row("SELECT COUNT(*) FROM validation_records", [], |row| {
                row.get(0)
            })?)
    }

    pub fn list_validation_records(&self, limit: u32) -> Result<Vec<ValidationRecord>, StoreError> {
        let bounded = i64::from(limit.clamp(1, 500));
        let mut statement = self.connection.prepare(
            "SELECT id, label, value, updated_at
             FROM validation_records ORDER BY id LIMIT ?1",
        )?;
        let rows = statement.query_map(rusqlite::params![bounded], |row| {
            Ok(ValidationRecord {
                id: row.get(0)?,
                label: row.get(1)?,
                value: row.get(2)?,
                updated_at: row.get(3)?,
            })
        })?;
        rows.map(|row| row.map_err(StoreError::from)).collect()
    }
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

pub(crate) fn validate_note_id(id: &str) -> Result<(), StoreError> {
    uuid::Uuid::parse_str(id)
        .map(|_| ())
        .map_err(|_| StoreError::InvalidId(id.to_string()))
}

pub(crate) fn validate_title(title: &str) -> Result<String, StoreError> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(StoreError::InvalidInput("title must not be empty"));
    }
    if trimmed.len() > MAX_TITLE_BYTES {
        return Err(StoreError::InvalidInput("title is too long"));
    }
    Ok(trimmed.to_string())
}

/// Validates the internal canonical document envelope and returns its schema version.
/// The envelope is stored only in SQLite; it is never a user-facing file format.
pub(crate) fn validate_document_json(payload: &str) -> Result<i32, StoreError> {
    if payload.len() > MAX_DOCUMENT_BYTES {
        return Err(StoreError::InvalidDocument(
            "document exceeds the size limit".to_string(),
        ));
    }
    let value: serde_json::Value = serde_json::from_str(payload)
        .map_err(|error| StoreError::InvalidDocument(format!("document is not JSON: {error}")))?;
    let object = value
        .as_object()
        .ok_or_else(|| StoreError::InvalidDocument("document envelope must be an object".into()))?;

    if object.get("format").and_then(|value| value.as_str()) != Some("linote-document") {
        return Err(StoreError::InvalidDocument(
            "document format must be linote-document".into(),
        ));
    }
    if object.get("formatVersion").and_then(|value| value.as_i64()) != Some(1) {
        return Err(StoreError::InvalidDocument(
            "unsupported internal document format version".into(),
        ));
    }
    let schema_version = object
        .get("schemaVersion")
        .and_then(|value| value.as_i64())
        .ok_or_else(|| StoreError::InvalidDocument("document has no schema version".into()))?;
    if !(1..=2).contains(&schema_version) {
        return Err(StoreError::InvalidDocument(format!(
            "unsupported document schema version {schema_version}"
        )));
    }
    if !object
        .get("document")
        .is_some_and(|value| value.is_object())
    {
        return Err(StoreError::InvalidDocument(
            "document payload must be an object".into(),
        ));
    }
    Ok(schema_version as i32)
}

pub(crate) fn validate_mode(value: &str) -> Result<EditingMode, StoreError> {
    EditingMode::parse(value).ok_or(StoreError::InvalidInput("mode must be rich or plain"))
}

/// Validates an external file path received from the Rust file layer. The store
/// never resolves paths or touches the filesystem; it only rejects values that
/// could not have come from a validated dialog/read result.
pub(crate) fn validate_external_path(path: &str) -> Result<String, StoreError> {
    if path.is_empty() || path.len() > MAX_EXTERNAL_PATH_BYTES {
        return Err(StoreError::InvalidInput(
            "external file path has an invalid length",
        ));
    }
    if path.contains('\0') {
        return Err(StoreError::InvalidInput(
            "external file path contains invalid characters",
        ));
    }
    if !std::path::Path::new(path).is_absolute() {
        return Err(StoreError::InvalidInput(
            "external file path must be absolute",
        ));
    }
    Ok(path.to_string())
}

pub(crate) fn validate_fingerprint(fingerprint: &str) -> Result<(), StoreError> {
    if fingerprint.is_empty() || fingerprint.len() > MAX_FINGERPRINT_BYTES {
        return Err(StoreError::InvalidInput(
            "file fingerprint has an invalid length",
        ));
    }
    if !fingerprint
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b':' | b'.'))
    {
        return Err(StoreError::InvalidInput(
            "file fingerprint has invalid characters",
        ));
    }
    Ok(())
}

pub(crate) fn validate_external_file(
    file: &ExternalFileRecord,
) -> Result<ExternalFileRecord, StoreError> {
    let path = validate_external_path(&file.path)?;
    validate_fingerprint(&file.fingerprint)?;
    if file.size_bytes < 0 || file.mtime_ms < 0 {
        return Err(StoreError::InvalidInput(
            "file metadata must not be negative",
        ));
    }
    let path_buf = std::path::Path::new(&path);
    let extension = path_buf
        .extension()
        .map(|value| value.to_string_lossy().to_ascii_lowercase());
    let matches_format = match extension.as_deref() {
        // Rust reports no extension for a dotfile as well; both are plain text.
        None => file.format.as_str() == "txt",
        Some(extension) => extension == file.format.as_str(),
    };
    if !matches_format {
        return Err(StoreError::InvalidInput(
            "file extension does not match the associated format",
        ));
    }
    Ok(ExternalFileRecord {
        path,
        format: file.format,
        fingerprint: file.fingerprint.clone(),
        mtime_ms: file.mtime_ms,
        size_bytes: file.size_bytes,
    })
}

pub(crate) fn validate_setting(key: &str, value: &str) -> Result<(), StoreError> {
    if key.is_empty() || key.len() > 80 {
        return Err(StoreError::InvalidInput(
            "setting key has an invalid length",
        ));
    }
    if !key
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
    {
        return Err(StoreError::InvalidInput(
            "setting key has invalid characters",
        ));
    }
    if value.len() > MAX_SETTING_VALUE_BYTES {
        return Err(StoreError::InvalidInput("setting value is too large"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn file_store() -> (TempDir, Store) {
        let directory = tempfile::tempdir().expect("temp dir");
        let store = Store::open(directory.path().join("linote.db")).expect("open store");
        (directory, store)
    }

    #[test]
    fn maps_storage_errors_to_user_facing_text() {
        let sqlite = StoreError::Sqlite(rusqlite::Error::InvalidColumnType(
            2,
            "document_json".to_string(),
            rusqlite::types::Type::Blob,
        ));
        let message = sqlite.user_message();
        assert!(message.contains("could not read or write its notes database"));
        assert!(!message.contains("document_json"));
        assert!(!message.contains("Sqlite"));

        assert!(StoreError::RevisionConflict
            .user_message()
            .contains("changed after it was loaded"));
        assert!(StoreError::UnsupportedSchema {
            found: 9,
            supported: 3
        }
        .user_message()
        .contains("schema 9"));
        assert_eq!(
            StoreError::NoteNotFound.user_message(),
            "That note no longer exists."
        );
    }

    #[test]
    fn applies_the_current_schema_version() {
        let (_directory, store) = file_store();
        assert_eq!(
            store.schema_version().expect("schema version"),
            SCHEMA_VERSION
        );
    }

    #[test]
    fn runs_migrations_idempotently() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("linote.db");
        let first = Store::open(&path).expect("first open");
        drop(first);
        let second = Store::open(&path).expect("second open");

        assert_eq!(
            second.schema_version().expect("schema version"),
            SCHEMA_VERSION
        );
    }

    #[test]
    fn rejects_a_newer_schema_version_instead_of_downgrading() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("linote.db");
        {
            let store = Store::open(&path).expect("open");
            store
                .connection
                .execute_batch("PRAGMA user_version = 99;")
                .expect("set version");
        }

        let error = match Store::open(&path) {
            Ok(_) => panic!("expected an unsupported schema error"),
            Err(error) => error,
        };
        assert!(matches!(
            error,
            StoreError::UnsupportedSchema { found: 99, .. }
        ));
    }

    #[test]
    fn validation_records_still_work_after_migration() {
        let store = Store::open_in_memory().expect("store");
        let created = store
            .create_validation_record("validation-1", "value")
            .expect("create");
        assert_eq!(
            store
                .get_validation_record(created.id)
                .expect("read")
                .expect("exists")
                .value,
            "value"
        );
        assert!(store.delete_validation_record(created.id).expect("delete"));
    }

    #[test]
    fn backs_up_and_restores_a_consistent_database() {
        let directory = tempfile::tempdir().expect("temp dir");
        let source_path = directory.path().join("source.db");
        let mut source = Store::open(&source_path).expect("source");
        source
            .create_note_tab("Backed up", r#"{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"kept"}]}]}}"#, "rich")
            .expect("note");
        source
            .save_setting("appearance", "{\"mode\":\"dark\"}")
            .expect("setting");

        let backup_path = directory.path().join("backup.db");
        source.backup_to(&backup_path).expect("backup");
        assert!(backup_path.exists());

        let mut target = Store::open_in_memory().expect("target");
        target.restore_from_database(&backup_path).expect("restore");
        target.integrity_check().expect("integrity");
        assert_eq!(target.schema_version().expect("version"), SCHEMA_VERSION);
        let workspace = target.load_workspace().expect("workspace");
        assert_eq!(workspace.tabs.len(), 1);
        assert_eq!(workspace.tabs[0].note.title, "Backed up");
        assert_eq!(
            target.get_setting("appearance").expect("get").as_deref(),
            Some("{\"mode\":\"dark\"}")
        );
    }

    #[test]
    fn refuses_to_restore_an_unsupported_backup_schema() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("future.db");
        {
            let connection = Connection::open(&path).expect("open");
            connection
                .execute_batch("PRAGMA user_version = 99;")
                .expect("version");
        }
        let mut target = Store::open_in_memory().expect("target");
        assert!(matches!(
            target.restore_from_database(&path),
            Err(StoreError::UnsupportedSchema { found: 99, .. })
        ));
    }

    #[test]
    fn validates_document_envelopes() {
        let valid = serde_json::json!({
            "format": "linote-document",
            "formatVersion": 1,
            "schemaVersion": 2,
            "document": { "type": "doc", "content": [] }
        })
        .to_string();
        assert_eq!(validate_document_json(&valid).expect("valid"), 2);

        let unsafe_version = valid.replace("\"schemaVersion\":2", "\"schemaVersion\":99");
        assert!(matches!(
            validate_document_json(&unsafe_version),
            Err(StoreError::InvalidDocument(_))
        ));
        assert!(matches!(
            validate_document_json("not json"),
            Err(StoreError::InvalidDocument(_))
        ));
    }
}
