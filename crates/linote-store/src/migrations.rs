use rusqlite::{params, Connection};

use crate::{now_ms, StoreError, SCHEMA_VERSION};

/// Applies each migration in its own transaction. `user_version` is updated inside
/// the same transaction, so a failed migration leaves the previous schema intact.
pub(crate) fn migrate(connection: &mut Connection) -> Result<(), StoreError> {
    let mut version: i32 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;

    if version > SCHEMA_VERSION {
        return Err(StoreError::UnsupportedSchema {
            found: version,
            supported: SCHEMA_VERSION,
        });
    }

    while version < SCHEMA_VERSION {
        let transaction = connection.transaction()?;
        match version {
            0 => migration_initial_schema(&transaction)?,
            1 => migration_workspace_schema(&transaction)?,
            2 => migration_file_schema(&transaction)?,
            _ => {
                return Err(StoreError::UnsupportedSchema {
                    found: version,
                    supported: SCHEMA_VERSION,
                });
            }
        }
        transaction.pragma_update(None, "user_version", version + 1)?;
        transaction.commit()?;
        version += 1;
    }

    Ok(())
}

fn migration_initial_schema(transaction: &rusqlite::Transaction<'_>) -> Result<(), StoreError> {
    transaction.execute_batch(
        "CREATE TABLE validation_records (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             label TEXT NOT NULL,
             value TEXT NOT NULL,
             updated_at TEXT NOT NULL DEFAULT (datetime('now'))
         );",
    )?;
    Ok(())
}

fn migration_workspace_schema(transaction: &rusqlite::Transaction<'_>) -> Result<(), StoreError> {
    transaction.execute_batch(
        "CREATE TABLE notes (
             id TEXT PRIMARY KEY NOT NULL,
             title TEXT NOT NULL,
             document_json TEXT NOT NULL,
             document_schema_version INTEGER NOT NULL,
             mode TEXT NOT NULL CHECK (mode IN ('rich', 'plain')),
             revision INTEGER NOT NULL DEFAULT 0,
             created_at_ms INTEGER NOT NULL,
             updated_at_ms INTEGER NOT NULL,
             last_accessed_at_ms INTEGER NOT NULL,
             is_temporary INTEGER NOT NULL DEFAULT 1 CHECK (is_temporary IN (0, 1))
         );
         CREATE INDEX idx_notes_updated_at ON notes (updated_at_ms DESC);

         CREATE TABLE workspace_state (
             id INTEGER PRIMARY KEY CHECK (id = 1),
             active_note_id TEXT REFERENCES notes (id) ON DELETE SET NULL,
             updated_at_ms INTEGER NOT NULL
         );

         CREATE TABLE workspace_tabs (
             note_id TEXT PRIMARY KEY NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
             position INTEGER NOT NULL,
             cursor_anchor INTEGER NOT NULL DEFAULT 0,
             cursor_head INTEGER NOT NULL DEFAULT 0,
             scroll_top REAL NOT NULL DEFAULT 0,
             updated_at_ms INTEGER NOT NULL
         );
         CREATE INDEX idx_workspace_tabs_position ON workspace_tabs (position);

         CREATE TABLE pending_closes (
             id TEXT PRIMARY KEY NOT NULL,
             note_id TEXT NOT NULL UNIQUE REFERENCES notes (id) ON DELETE CASCADE,
             position INTEGER NOT NULL,
             cursor_anchor INTEGER NOT NULL DEFAULT 0,
             cursor_head INTEGER NOT NULL DEFAULT 0,
             scroll_top REAL NOT NULL DEFAULT 0,
             closed_at_ms INTEGER NOT NULL,
             expires_at_ms INTEGER NOT NULL
         );
         CREATE INDEX idx_pending_closes_expiry ON pending_closes (expires_at_ms);

         CREATE TABLE settings (
             key TEXT PRIMARY KEY NOT NULL,
             value TEXT NOT NULL,
             updated_at_ms INTEGER NOT NULL
         );",
    )?;
    transaction.execute(
        "INSERT INTO workspace_state (id, active_note_id, updated_at_ms)
         VALUES (1, NULL, ?1)",
        params![now_ms()],
    )?;
    Ok(())
}

/// The file-association migration adds optional external-file association metadata. Existing notes stay
/// temporary with NULL columns; no row is rewritten.
fn migration_file_schema(transaction: &rusqlite::Transaction<'_>) -> Result<(), StoreError> {
    transaction.execute_batch(
        "ALTER TABLE notes ADD COLUMN external_path TEXT NULL;
         ALTER TABLE notes ADD COLUMN external_format TEXT NULL
             CHECK (external_format IN ('txt', 'md'));
         ALTER TABLE notes ADD COLUMN external_fingerprint TEXT NULL;
         ALTER TABLE notes ADD COLUMN external_mtime_ms INTEGER NULL;
         ALTER TABLE notes ADD COLUMN external_size_bytes INTEGER NULL;
         ALTER TABLE notes ADD COLUMN external_saved_at_ms INTEGER NULL;
         ALTER TABLE notes ADD COLUMN external_saved_revision INTEGER NULL;
         CREATE INDEX idx_notes_external_path ON notes (external_path);",
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Store, SCHEMA_VERSION};
    use rusqlite::Connection;
    use tempfile::TempDir;

    /// Builds the exact notes/workspace schema (version 2) with one open note and tab.
    fn workspace_schema_database(path: &std::path::Path) {
        let mut connection = Connection::open(path).expect("open raw");
        connection
            .execute_batch("PRAGMA foreign_keys = ON;")
            .expect("pragma");
        let transaction = connection.transaction().expect("transaction");
        migration_initial_schema(&transaction).expect("initial migration");
        migration_workspace_schema(&transaction).expect("workspace migration");
        transaction
            .execute(
                "INSERT INTO notes
                     (id, title, document_json, document_schema_version, mode, revision,
                      created_at_ms, updated_at_ms, last_accessed_at_ms, is_temporary)
                 VALUES (?1, ?2, ?3, 2, 'rich', 0, 1, 1, 1, 1)",
                params![
                    "11111111-1111-4111-8111-111111111111",
                    "Existing note",
                    r#"{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"kept"}]}]}}"#
                ],
            )
            .expect("note row");
        transaction
            .execute(
                "INSERT INTO workspace_tabs
                     (note_id, position, cursor_anchor, cursor_head, scroll_top, updated_at_ms)
                 VALUES (?1, 0, 1, 1, 0, 1)",
                params!["11111111-1111-4111-8111-111111111111"],
            )
            .expect("tab row");
        transaction
            .pragma_update(None, "user_version", 2)
            .expect("version");
        transaction.commit().expect("commit");
    }

    fn initial_schema_database(path: &std::path::Path) {
        let connection = Connection::open(path).expect("open raw");
        connection
            .execute_batch(
                "CREATE TABLE validation_records (
                     id INTEGER PRIMARY KEY AUTOINCREMENT,
                     label TEXT NOT NULL,
                     value TEXT NOT NULL,
                     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
                 );
                 INSERT INTO validation_records (label, value) VALUES ('legacy', 'kept');
                 PRAGMA user_version = 1;",
            )
            .expect("initial schema");
    }

    #[test]
    fn migrates_a_initial_schema_database_and_preserves_its_data() {
        let directory = TempDir::new().expect("temp dir");
        let path = directory.path().join("legacy.db");
        initial_schema_database(&path);

        let store = Store::open(&path).expect("migrate");
        assert_eq!(store.schema_version().expect("version"), SCHEMA_VERSION);
        let record = store
            .get_validation_record(1)
            .expect("read")
            .expect("legacy row");
        assert_eq!(record.value, "kept");
    }

    #[test]
    fn failed_migration_rolls_back_and_keeps_previous_version() {
        let directory = TempDir::new().expect("temp dir");
        let path = directory.path().join("broken.db");
        initial_schema_database(&path);
        {
            let connection = Connection::open(&path).expect("open raw");
            connection
                .execute_batch("CREATE TABLE notes (wrong TEXT);")
                .expect("conflicting table");
        }

        let error = Store::open(&path).expect_err("migration must fail");
        assert!(matches!(error, StoreError::Sqlite(_)));

        let connection = Connection::open(&path).expect("reopen raw");
        let version: i32 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("version");
        assert_eq!(version, 1);
    }

    #[test]
    fn creates_all_tables_on_a_fresh_database() {
        let store = Store::open_in_memory().expect("store");
        assert_eq!(
            store.schema_version().expect("version"),
            SCHEMA_VERSION,
            "fresh databases include the file-association migration"
        );
        let mut statement = store
            .connection
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
            .expect("prepare");
        let tables: Vec<String> = statement
            .query_map([], |row| row.get(0))
            .expect("query")
            .map(|row| row.expect("table"))
            .collect();
        for expected in [
            "notes",
            "pending_closes",
            "settings",
            "validation_records",
            "workspace_state",
            "workspace_tabs",
        ] {
            assert!(tables.iter().any(|table| table == expected), "{expected}");
        }
    }

    #[test]
    fn migrates_a_workspace_schema_database_and_keeps_notes_and_tabs() {
        let directory = TempDir::new().expect("temp dir");
        let path = directory.path().join("workspace.db");
        workspace_schema_database(&path);

        let mut store = Store::open(&path).expect("migrate");
        assert_eq!(store.schema_version().expect("version"), SCHEMA_VERSION);

        let note = store
            .get_note("11111111-1111-4111-8111-111111111111")
            .expect("read")
            .expect("note");
        assert_eq!(note.title, "Existing note");
        assert!(note.is_temporary);
        assert!(note.external_path.is_none());
        assert!(note.external_format.is_none());
        assert!(note.external_saved_revision.is_none());
        assert!(note.document_json.contains("kept"));

        let snapshot = store.load_workspace().expect("workspace");
        assert_eq!(snapshot.tabs.len(), 1);
        assert_eq!(
            snapshot.tabs[0].note_id,
            "11111111-1111-4111-8111-111111111111"
        );
    }

    #[test]
    fn failed_file_migration_rolls_back_to_version_two() {
        let directory = TempDir::new().expect("temp dir");
        let path = directory.path().join("conflict.db");
        workspace_schema_database(&path);
        {
            // Pre-existing column makes the first file-association ALTER fail; the whole
            // migration must roll back, including the columns that would follow.
            let connection = Connection::open(&path).expect("open raw");
            connection
                .execute_batch("ALTER TABLE notes ADD COLUMN external_path TEXT NULL;")
                .expect("conflicting column");
        }

        let error = Store::open(&path).expect_err("migration must fail");
        assert!(matches!(error, StoreError::Sqlite(_)));

        let connection = Connection::open(&path).expect("reopen raw");
        let version: i32 = connection
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .expect("version");
        assert_eq!(version, 2);
        let columns: Vec<String> = connection
            .prepare("PRAGMA table_info(notes)")
            .expect("prepare")
            .query_map([], |row| row.get(1))
            .expect("columns")
            .map(|row| row.expect("column"))
            .collect();
        assert!(columns.iter().any(|column| column == "external_path"));
        assert!(!columns.iter().any(|column| column == "external_format"));
    }
}
