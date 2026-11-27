use rusqlite::{params, OptionalExtension, Row};
use uuid::Uuid;

use crate::{
    now_ms, validate_document_json, validate_external_file, validate_mode, validate_note_id,
    validate_title, CreatedTab, EditingMode, ExternalFileRecord, ExternalFormat, NoteRecord, Store,
    StoreError, ViewState,
};

pub(crate) const NOTE_COLUMNS: &str = "n.id, n.title, n.document_json, n.document_schema_version, \
     n.mode, n.revision, n.created_at_ms, n.updated_at_ms, n.last_accessed_at_ms, n.is_temporary, \
     n.external_path, n.external_format, n.external_fingerprint, n.external_mtime_ms, \
     n.external_size_bytes, n.external_saved_at_ms, n.external_saved_revision";

pub(crate) fn note_from_row(row: &Row<'_>) -> rusqlite::Result<NoteRecord> {
    let mode: String = row.get(4)?;
    let external_format: Option<String> = row.get(11)?;
    Ok(NoteRecord {
        id: row.get(0)?,
        title: row.get(1)?,
        document_json: row.get(2)?,
        document_schema_version: row.get(3)?,
        mode: EditingMode::parse(&mode).unwrap_or(EditingMode::Rich),
        revision: row.get(5)?,
        created_at_ms: row.get(6)?,
        updated_at_ms: row.get(7)?,
        last_accessed_at_ms: row.get(8)?,
        is_temporary: row.get::<_, i64>(9)? != 0,
        external_path: row.get(10)?,
        external_format: external_format.as_deref().and_then(ExternalFormat::parse),
        external_fingerprint: row.get(12)?,
        external_mtime_ms: row.get(13)?,
        external_size_bytes: row.get(14)?,
        external_saved_at_ms: row.get(15)?,
        external_saved_revision: row.get(16)?,
    })
}

impl Store {
    pub fn get_note(&self, note_id: &str) -> Result<Option<NoteRecord>, StoreError> {
        validate_note_id(note_id)?;
        self.connection
            .query_row(
                &format!("SELECT {NOTE_COLUMNS} FROM notes n WHERE n.id = ?1"),
                params![note_id],
                note_from_row,
            )
            .optional()
            .map_err(StoreError::from)
    }

    pub fn note_exists(&self, note_id: &str) -> Result<bool, StoreError> {
        validate_note_id(note_id)?;
        Ok(self
            .connection
            .query_row(
                "SELECT 1 FROM notes WHERE id = ?1",
                params![note_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some())
    }

    fn insert_note_tab(
        &mut self,
        title: &str,
        document_json: &str,
        mode: &str,
        external: Option<ExternalFileRecord>,
    ) -> Result<CreatedTab, StoreError> {
        let title = validate_title(title)?;
        let schema_version = validate_document_json(document_json)?;
        let mode = validate_mode(mode)?;
        let external = external
            .map(|file| validate_external_file(&file))
            .transpose()?;
        let id = Uuid::new_v4().to_string();
        let now = now_ms();
        let is_temporary = external.is_none();
        let external_path = external.as_ref().map(|file| file.path.as_str());
        let external_format = external.as_ref().map(|file| file.format.as_str());
        let external_fingerprint = external.as_ref().map(|file| file.fingerprint.as_str());
        let external_mtime_ms = external.as_ref().map(|file| file.mtime_ms);
        let external_size_bytes = external.as_ref().map(|file| file.size_bytes);
        let external_saved_at_ms = external.as_ref().map(|_| now);
        let external_saved_revision = external.as_ref().map(|_| 0_i64);

        let transaction = self.connection.transaction()?;
        transaction.execute(
            "INSERT INTO notes
                 (id, title, document_json, document_schema_version, mode, revision,
                  created_at_ms, updated_at_ms, last_accessed_at_ms, is_temporary,
                  external_path, external_format, external_fingerprint, external_mtime_ms,
                  external_size_bytes, external_saved_at_ms, external_saved_revision)
             VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?6, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![
                id,
                title,
                document_json,
                schema_version,
                mode.as_str(),
                now,
                if is_temporary { 1_i64 } else { 0_i64 },
                external_path,
                external_format,
                external_fingerprint,
                external_mtime_ms,
                external_size_bytes,
                external_saved_at_ms,
                external_saved_revision
            ],
        )?;

        let position: i64 = transaction.query_row(
            "SELECT COALESCE(MAX(position) + 1, 0) FROM workspace_tabs",
            [],
            |row| row.get(0),
        )?;
        transaction.execute(
            "INSERT INTO workspace_tabs
                 (note_id, position, cursor_anchor, cursor_head, scroll_top, updated_at_ms)
             VALUES (?1, ?2, 1, 1, 0, ?3)",
            params![id, position, now],
        )?;
        transaction.execute(
            "UPDATE workspace_state SET active_note_id = ?1, updated_at_ms = ?2 WHERE id = 1",
            params![id, now],
        )?;
        transaction.commit()?;

        Ok(CreatedTab {
            note: NoteRecord {
                id: id.clone(),
                title,
                document_json: document_json.to_string(),
                document_schema_version: schema_version,
                mode,
                revision: 0,
                created_at_ms: now,
                updated_at_ms: now,
                last_accessed_at_ms: now,
                is_temporary,
                external_path: external.as_ref().map(|file| file.path.clone()),
                external_format: external.as_ref().map(|file| file.format),
                external_fingerprint: external.as_ref().map(|file| file.fingerprint.clone()),
                external_mtime_ms,
                external_size_bytes,
                external_saved_at_ms,
                external_saved_revision,
            },
            position,
            active_note_id: id,
        })
    }

    /// Creates a temporary note and appends it as the active workspace tab in one
    /// transaction. The new note is always empty unless the caller supplies content.
    pub fn create_note_tab(
        &mut self,
        title: &str,
        document_json: &str,
        mode: &str,
    ) -> Result<CreatedTab, StoreError> {
        self.insert_note_tab(title, document_json, mode, None)
    }

    /// Creates a note already associated with an external TXT/Markdown file. Used
    /// by Open; Import deliberately uses `create_note_tab` instead.
    pub fn create_file_note_tab(
        &mut self,
        title: &str,
        document_json: &str,
        mode: &str,
        file: ExternalFileRecord,
    ) -> Result<CreatedTab, StoreError> {
        self.insert_note_tab(title, document_json, mode, Some(file))
    }

    /// Associates a note with an external file after a successful Save As. The
    /// canonical document and its revision are untouched; the external file is a
    /// representation of that revision.
    pub fn associate_note_file(
        &mut self,
        note_id: &str,
        title: &str,
        file: ExternalFileRecord,
    ) -> Result<NoteRecord, StoreError> {
        validate_note_id(note_id)?;
        let title = validate_title(title)?;
        let file = validate_external_file(&file)?;
        let now = now_ms();

        let changed = self.connection.execute(
            "UPDATE notes
             SET title = ?2, is_temporary = 0,
                 external_path = ?3, external_format = ?4, external_fingerprint = ?5,
                 external_mtime_ms = ?6, external_size_bytes = ?7,
                 external_saved_at_ms = ?8, external_saved_revision = revision,
                 updated_at_ms = ?8, last_accessed_at_ms = ?8
             WHERE id = ?1",
            params![
                note_id,
                title,
                file.path,
                file.format.as_str(),
                file.fingerprint,
                file.mtime_ms,
                file.size_bytes,
                now
            ],
        )?;
        if changed == 0 {
            return Err(StoreError::NoteNotFound);
        }
        self.get_note(note_id)?.ok_or(StoreError::MissingAfterWrite)
    }

    /// Records a successful save to an already-associated external file. The
    /// supplied revision is the canonical revision whose content was written.
    pub fn record_external_save(
        &mut self,
        note_id: &str,
        saved_revision: i64,
        file: ExternalFileRecord,
    ) -> Result<NoteRecord, StoreError> {
        validate_note_id(note_id)?;
        if saved_revision < 0 {
            return Err(StoreError::InvalidInput(
                "saved revision must not be negative",
            ));
        }
        let file = validate_external_file(&file)?;
        let now = now_ms();

        let changed = self.connection.execute(
            "UPDATE notes
             SET external_fingerprint = ?3, external_mtime_ms = ?4,
                 external_size_bytes = ?5, external_saved_at_ms = ?6,
                 external_saved_revision = ?7,
                 updated_at_ms = ?6, last_accessed_at_ms = ?6
             WHERE id = ?1 AND external_path = ?2 AND is_temporary = 0
                   AND ?7 <= revision",
            params![
                note_id,
                file.path,
                file.fingerprint,
                file.mtime_ms,
                file.size_bytes,
                now,
                saved_revision
            ],
        )?;
        if changed == 0 {
            let exists = self.note_exists(note_id)?;
            return Err(if exists {
                StoreError::ExternalFileNotAssociated
            } else {
                StoreError::NoteNotFound
            });
        }
        self.get_note(note_id)?.ok_or(StoreError::MissingAfterWrite)
    }

    /// Revision-checked save of content, mode, and the tab's view state. A stale
    /// expected revision is rejected instead of overwriting newer content.
    pub fn save_note(
        &mut self,
        note_id: &str,
        expected_revision: i64,
        document_json: &str,
        mode: &str,
        view: ViewState,
    ) -> Result<NoteRecord, StoreError> {
        validate_note_id(note_id)?;
        let schema_version = validate_document_json(document_json)?;
        let mode = validate_mode(mode)?;
        let view = view.normalized();
        let now = now_ms();

        let transaction = self.connection.transaction()?;
        let changed = transaction.execute(
            "UPDATE notes
             SET document_json = ?3,
                 document_schema_version = ?4,
                 mode = ?5,
                 revision = revision + 1,
                 updated_at_ms = ?6,
                 last_accessed_at_ms = ?6
             WHERE id = ?1 AND revision = ?2",
            params![
                note_id,
                expected_revision,
                document_json,
                schema_version,
                mode.as_str(),
                now
            ],
        )?;
        if changed == 0 {
            let exists: bool = transaction
                .query_row(
                    "SELECT 1 FROM notes WHERE id = ?1",
                    params![note_id],
                    |_| Ok(()),
                )
                .optional()?
                .is_some();
            return Err(if exists {
                StoreError::RevisionConflict
            } else {
                StoreError::NoteNotFound
            });
        }

        transaction.execute(
            "UPDATE workspace_tabs
             SET cursor_anchor = ?2, cursor_head = ?3, scroll_top = ?4, updated_at_ms = ?5
             WHERE note_id = ?1",
            params![
                note_id,
                view.cursor_anchor,
                view.cursor_head,
                view.scroll_top,
                now
            ],
        )?;
        transaction.commit()?;

        self.get_note(note_id)?.ok_or(StoreError::MissingAfterWrite)
    }

    /// Renames a note without touching its canonical document.
    pub fn rename_note(
        &mut self,
        note_id: &str,
        title: &str,
        expected_revision: i64,
    ) -> Result<NoteRecord, StoreError> {
        validate_note_id(note_id)?;
        let title = validate_title(title)?;
        let now = now_ms();

        let transaction = self.connection.transaction()?;
        let changed = transaction.execute(
            "UPDATE notes
             SET title = ?3, revision = revision + 1,
                 external_saved_revision = CASE
                     WHEN external_saved_revision = ?2 AND external_path IS NOT NULL
                     THEN revision + 1
                     ELSE external_saved_revision
                 END,
                 updated_at_ms = ?4, last_accessed_at_ms = ?4
             WHERE id = ?1 AND revision = ?2",
            params![note_id, expected_revision, title, now],
        )?;
        if changed == 0 {
            let exists: bool = transaction
                .query_row(
                    "SELECT 1 FROM notes WHERE id = ?1",
                    params![note_id],
                    |_| Ok(()),
                )
                .optional()?
                .is_some();
            return Err(if exists {
                StoreError::RevisionConflict
            } else {
                StoreError::NoteNotFound
            });
        }
        transaction.commit()?;

        self.get_note(note_id)?.ok_or(StoreError::MissingAfterWrite)
    }

    /// Paths associated with stored notes. The Tauri layer uses this at startup so
    /// an already-open file can be saved without re-selecting it in a dialog.
    pub fn list_external_paths(&self) -> Result<Vec<String>, StoreError> {
        let mut statement = self
            .connection
            .prepare("SELECT external_path FROM notes WHERE external_path IS NOT NULL")?;
        let rows = statement.query_map([], |row| row.get(0))?;
        rows.map(|row| row.map_err(StoreError::from)).collect()
    }

    pub fn list_temporary_notes(&self, limit: u32) -> Result<Vec<NoteRecord>, StoreError> {
        let bounded = i64::from(limit.clamp(1, 500));
        let mut statement = self.connection.prepare(&format!(
            "SELECT {NOTE_COLUMNS} FROM notes n
             WHERE n.is_temporary = 1 ORDER BY n.updated_at_ms DESC LIMIT ?1"
        ))?;
        let rows = statement.query_map(params![bounded], note_from_row)?;
        rows.map(|row| row.map_err(StoreError::from)).collect()
    }
}

#[cfg(test)]
mod external_tests {
    use super::*;
    use serde_json::json;
    use tempfile::TempDir;

    fn document(label: &str) -> String {
        json!({
            "format": "linote-document",
            "formatVersion": 1,
            "schemaVersion": 2,
            "document": {
                "type": "doc",
                "content": [{
                    "type": "paragraph",
                    "attrs": { "align": "left" },
                    "content": [{ "type": "text", "text": label }]
                }]
            }
        })
        .to_string()
    }

    fn external(path: &str, format: ExternalFormat, fingerprint: &str) -> ExternalFileRecord {
        ExternalFileRecord {
            path: path.to_string(),
            format,
            fingerprint: fingerprint.to_string(),
            mtime_ms: 1_700_000_000_000,
            size_bytes: 42,
        }
    }

    #[test]
    fn creates_a_file_note_with_association_metadata() {
        let mut store = Store::open_in_memory().expect("store");
        let created = store
            .create_file_note_tab(
                "notes.txt",
                &document("opened"),
                "rich",
                external("/tmp/notes.txt", ExternalFormat::Txt, "10-20-abc"),
            )
            .expect("create");

        assert!(!created.note.is_temporary);
        assert_eq!(
            created.note.external_path.as_deref(),
            Some("/tmp/notes.txt")
        );
        assert_eq!(created.note.external_format, Some(ExternalFormat::Txt));
        assert_eq!(created.note.external_saved_revision, Some(0));
        assert_eq!(created.note.title, "notes.txt");
    }

    #[test]
    fn creates_a_plain_text_note_for_an_extensionless_file() {
        let mut store = Store::open_in_memory().expect("store");
        let created = store
            .create_file_note_tab(
                "Idiums",
                &document("desktop note"),
                "plain",
                external("/tmp/Idiums", ExternalFormat::Txt, "10-20-abc"),
            )
            .expect("create");

        assert_eq!(created.note.external_path.as_deref(), Some("/tmp/Idiums"));
        assert_eq!(created.note.external_format, Some(ExternalFormat::Txt));
        assert_eq!(created.note.title, "Idiums");
    }

    #[test]
    fn associates_and_records_external_saves_without_bumping_the_document_revision() {
        let mut store = Store::open_in_memory().expect("store");
        let created = store
            .create_note_tab("Draft", &document("hello"), "rich")
            .expect("create");

        let associated = store
            .associate_note_file(
                &created.note.id,
                "note.md",
                external("/tmp/note.md", ExternalFormat::Md, "1-2-aaa"),
            )
            .expect("associate");
        assert!(!associated.is_temporary);
        assert_eq!(associated.title, "note.md");
        assert_eq!(associated.revision, 0);
        assert_eq!(associated.external_saved_revision, Some(0));

        let recorded = store
            .record_external_save(
                &created.note.id,
                0,
                external("/tmp/note.md", ExternalFormat::Md, "2-3-bbb"),
            )
            .expect("record");
        assert_eq!(recorded.external_fingerprint.as_deref(), Some("2-3-bbb"));
        assert_eq!(recorded.external_saved_revision, Some(0));
        assert_eq!(recorded.revision, 0);
    }

    #[test]
    fn rejects_mismatched_associations_and_invalid_metadata() {
        let mut store = Store::open_in_memory().expect("store");
        let created = store
            .create_note_tab("Draft", &document("hello"), "rich")
            .expect("create");

        assert!(matches!(
            store.associate_note_file(
                &created.note.id,
                "note.md",
                external("relative.md", ExternalFormat::Md, "1-2-aaa")
            ),
            Err(StoreError::InvalidInput(_))
        ));
        assert!(matches!(
            store.associate_note_file(
                &created.note.id,
                "note.md",
                external("/tmp/note.txt", ExternalFormat::Md, "1-2-aaa")
            ),
            Err(StoreError::InvalidInput(_))
        ));
        assert!(matches!(
            store.associate_note_file(
                &created.note.id,
                "Idiums",
                external("/tmp/Idiums", ExternalFormat::Md, "1-2-aaa")
            ),
            Err(StoreError::InvalidInput(_))
        ));
        assert!(matches!(
            store.associate_note_file(
                &created.note.id,
                "note.md",
                external("/tmp/note.md", ExternalFormat::Md, "bad fingerprint!")
            ),
            Err(StoreError::InvalidInput(_))
        ));

        store
            .associate_note_file(
                &created.note.id,
                "note.md",
                external("/tmp/note.md", ExternalFormat::Md, "1-2-aaa"),
            )
            .expect("associate");
        assert!(matches!(
            store.record_external_save(
                &created.note.id,
                0,
                external("/tmp/other.md", ExternalFormat::Md, "2-3-bbb")
            ),
            Err(StoreError::ExternalFileNotAssociated)
        ));
    }

    #[test]
    fn rename_keeps_a_matching_external_revision_in_sync() {
        let mut store = Store::open_in_memory().expect("store");
        let created = store
            .create_note_tab("Draft", &document("hello"), "rich")
            .expect("create");
        store
            .associate_note_file(
                &created.note.id,
                "note.md",
                external("/tmp/note.md", ExternalFormat::Md, "1-2-aaa"),
            )
            .expect("associate");

        let renamed = store
            .rename_note(&created.note.id, "Renamed", 0)
            .expect("rename");
        assert_eq!(renamed.revision, 1);
        assert_eq!(renamed.external_saved_revision, Some(1));

        // A document edit makes the external file stale; a later rename must not
        // pretend the file already reflects the newer content.
        store
            .save_note(
                &created.note.id,
                1,
                &document("edited"),
                "rich",
                crate::ViewState {
                    cursor_anchor: 1,
                    cursor_head: 1,
                    scroll_top: 0.0,
                },
            )
            .expect("save");
        let renamed_again = store
            .rename_note(&created.note.id, "Renamed again", 2)
            .expect("rename");
        assert_eq!(renamed_again.revision, 3);
        assert_eq!(renamed_again.external_saved_revision, Some(1));
    }

    #[test]
    fn lists_external_paths_for_the_startup_allowlist() {
        let mut store = Store::open_in_memory().expect("store");
        store
            .create_note_tab("Temporary", &document("temp"), "rich")
            .expect("temporary");
        store
            .create_file_note_tab(
                "kept.md",
                &document("kept"),
                "rich",
                external("/tmp/kept.md", ExternalFormat::Md, "3-4-ccc"),
            )
            .expect("file note");

        assert_eq!(
            store.list_external_paths().expect("paths"),
            vec!["/tmp/kept.md".to_string()]
        );
    }

    #[test]
    fn association_survives_reopening_the_database() {
        let directory = TempDir::new().expect("temp dir");
        let path = directory.path().join("linote.db");
        let note_id = {
            let mut store = Store::open(&path).expect("open");
            let created = store
                .create_file_note_tab(
                    "kept.md",
                    &document("kept"),
                    "rich",
                    external("/tmp/kept.md", ExternalFormat::Md, "3-4-ccc"),
                )
                .expect("create");
            created.note.id
        };

        let mut reopened = Store::open(&path).expect("reopen");
        let snapshot = reopened.load_workspace().expect("workspace");
        let tab = &snapshot.tabs[0];
        assert_eq!(tab.note_id, note_id);
        assert_eq!(tab.note.external_path.as_deref(), Some("/tmp/kept.md"));
        assert_eq!(tab.note.external_format, Some(ExternalFormat::Md));
        assert_eq!(tab.note.external_fingerprint.as_deref(), Some("3-4-ccc"));
        assert_eq!(tab.note.external_saved_revision, Some(0));
        assert!(!tab.note.is_temporary);
    }
}
