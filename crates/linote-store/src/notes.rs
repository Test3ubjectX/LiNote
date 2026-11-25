use rusqlite::{params, OptionalExtension, Row};
use uuid::Uuid;

use crate::{
    now_ms, validate_document_json, validate_mode, validate_note_id, validate_title, CreatedTab,
    EditingMode, NoteRecord, Store, StoreError, ViewState,
};

pub(crate) const NOTE_COLUMNS: &str = "n.id, n.title, n.document_json, n.document_schema_version, \
     n.mode, n.revision, n.created_at_ms, n.updated_at_ms, n.last_accessed_at_ms, n.is_temporary";

pub(crate) fn note_from_row(row: &Row<'_>) -> rusqlite::Result<NoteRecord> {
    let mode: String = row.get(4)?;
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

    /// Creates a temporary note and appends it as the active workspace tab in one
    /// transaction. The new note is always empty unless the caller supplies content.
    pub fn create_note_tab(
        &mut self,
        title: &str,
        document_json: &str,
        mode: &str,
    ) -> Result<CreatedTab, StoreError> {
        let title = validate_title(title)?;
        let schema_version = validate_document_json(document_json)?;
        let mode = validate_mode(mode)?;
        let id = Uuid::new_v4().to_string();
        let now = now_ms();

        let transaction = self.connection.transaction()?;
        transaction.execute(
            "INSERT INTO notes
                 (id, title, document_json, document_schema_version, mode, revision,
                  created_at_ms, updated_at_ms, last_accessed_at_ms, is_temporary)
             VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?6, ?6, 1)",
            params![id, title, document_json, schema_version, mode.as_str(), now],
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
                is_temporary: true,
            },
            position,
            active_note_id: id,
        })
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
             SET title = ?3, revision = revision + 1, updated_at_ms = ?4, last_accessed_at_ms = ?4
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
