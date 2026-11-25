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
/// 1 = Phase 0 validation table; 2 = Phase 3 notes/workspace/settings/pending
/// closes; 3 = Phase 4 external TXT/Markdown file association metadata.
pub const SCHEMA_VERSION: i32 = 3;

/// How long a closed temporary note remains recoverable.
pub const CLOSE_RETENTION_MS: i64 = 5_000;

/// Internal notes are local text documents, not arbitrary attachments. The
/// Phase 4 file limit is 10 MiB; JSON escaping can expand text, so the stored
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

    #[error("a row written by the store could not be read back")]
    MissingAfterWrite,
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

    // ----- Phase 0 validation records (retained for the developer prototype) -----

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
    let extension = std::path::Path::new(&path)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if extension != file.format.as_str() {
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
            .create_validation_record("phase-0", "value")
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
