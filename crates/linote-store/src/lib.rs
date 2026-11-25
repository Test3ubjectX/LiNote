//! Local SQLite persistence for LiNote.
//!
//! Phase 0 validates the storage boundary with a single throwaway table. The store
//! owns its connection, applies versioned migrations, validates input at the trust
//! boundary, and exposes typed operations only — no SQL ever crosses into the
//! frontend. The notes/session schema arrives in Phase 3.

use std::path::Path;
use std::time::Duration;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Schema version recorded in `PRAGMA user_version`.
pub const SCHEMA_VERSION: i32 = 1;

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

    #[error("a row written by the store could not be read back")]
    MissingAfterWrite,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationRecord {
    pub id: i64,
    pub label: String,
    pub value: String,
    pub updated_at: String,
}

/// Owns the SQLite connection. Callers wrap it in a `Mutex` when shared across
/// Tauri command threads because `Connection` is `Send` but not `Sync`.
pub struct Store {
    connection: Connection,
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

    fn from_connection(connection: Connection) -> Result<Self, StoreError> {
        connection.busy_timeout(Duration::from_secs(5))?;
        connection.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;",
        )?;

        let mut store = Self { connection };
        store.migrate()?;
        Ok(store)
    }

    fn migrate(&mut self) -> Result<(), StoreError> {
        let current: i32 = self
            .connection
            .pragma_query_value(None, "user_version", |row| row.get(0))?;

        if current > SCHEMA_VERSION {
            return Err(StoreError::UnsupportedSchema {
                found: current,
                supported: SCHEMA_VERSION,
            });
        }

        if current < 1 {
            let transaction = self.connection.transaction()?;
            transaction.execute_batch(
                "CREATE TABLE validation_records (
                     id INTEGER PRIMARY KEY AUTOINCREMENT,
                     label TEXT NOT NULL,
                     value TEXT NOT NULL,
                     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
                 );
                 PRAGMA user_version = 1;",
            )?;
            transaction.commit()?;
        }

        Ok(())
    }

    pub fn schema_version(&self) -> Result<i32, StoreError> {
        Ok(self
            .connection
            .pragma_query_value(None, "user_version", |row| row.get(0))?)
    }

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
            params![label, value],
        )?;
        let id = self.connection.last_insert_rowid();
        self.get_validation_record(id)?
            .ok_or(StoreError::MissingAfterWrite)
    }

    pub fn get_validation_record(&self, id: i64) -> Result<Option<ValidationRecord>, StoreError> {
        self.connection
            .query_row(
                "SELECT id, label, value, updated_at FROM validation_records WHERE id = ?1",
                params![id],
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
            params![id, label, value],
        )?;
        if changed == 0 {
            return Ok(None);
        }
        self.get_validation_record(id)
    }

    pub fn delete_validation_record(&self, id: i64) -> Result<bool, StoreError> {
        let removed = self
            .connection
            .execute("DELETE FROM validation_records WHERE id = ?1", params![id])?;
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
        let rows = statement.query_map(params![bounded], |row| {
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
    fn creates_reads_updates_and_deletes_a_record() {
        let store = Store::open_in_memory().expect("store");

        let created = store
            .create_validation_record("phase-0", "first value")
            .expect("create");
        assert!(created.id > 0);
        assert_eq!(created.label, "phase-0");
        assert_eq!(created.value, "first value");
        assert_eq!(store.count_validation_records().expect("count"), 1);

        let read = store
            .get_validation_record(created.id)
            .expect("read")
            .expect("row exists");
        assert_eq!(read, created);

        let updated = store
            .update_validation_record(created.id, "phase-0", "updated value")
            .expect("update")
            .expect("row exists");
        assert_eq!(updated.value, "updated value");
        assert_eq!(updated.id, created.id);

        assert!(store.delete_validation_record(created.id).expect("delete"));
        assert!(store
            .get_validation_record(created.id)
            .expect("read after delete")
            .is_none());
        assert_eq!(store.count_validation_records().expect("count"), 0);
    }

    #[test]
    fn persists_records_across_reopen() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("linote.db");

        let id = {
            let store = Store::open(&path).expect("open");
            store
                .create_validation_record("restart", "survives")
                .expect("create")
                .id
        };

        let reopened = Store::open(&path).expect("reopen");
        let record = reopened
            .get_validation_record(id)
            .expect("read")
            .expect("record survived restart");
        assert_eq!(record.value, "survives");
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
    fn validates_input_at_the_store_boundary() {
        let store = Store::open_in_memory().expect("store");

        assert!(matches!(
            store.create_validation_record("", "value"),
            Err(StoreError::InvalidInput(_))
        ));
        assert!(matches!(
            store.create_validation_record(&"x".repeat(MAX_LABEL_BYTES + 1), "value"),
            Err(StoreError::InvalidInput(_))
        ));
        assert!(matches!(
            store.create_validation_record("label", &"x".repeat(MAX_VALUE_BYTES + 1)),
            Err(StoreError::InvalidInput(_))
        ));
    }

    #[test]
    fn reports_missing_rows_for_update_and_delete() {
        let store = Store::open_in_memory().expect("store");
        assert!(store
            .update_validation_record(404, "label", "value")
            .expect("update")
            .is_none());
        assert!(!store.delete_validation_record(404).expect("delete"));
    }

    #[test]
    fn lists_records_in_id_order_with_a_bound() {
        let store = Store::open_in_memory().expect("store");
        for index in 0..3 {
            store
                .create_validation_record(&format!("row-{index}"), "value")
                .expect("create");
        }

        let all = store.list_validation_records(10).expect("list");
        assert_eq!(all.len(), 3);
        assert_eq!(store.list_validation_records(2).expect("bounded").len(), 2);
    }
}
