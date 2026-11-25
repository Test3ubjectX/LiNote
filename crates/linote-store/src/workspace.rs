use std::collections::HashSet;

use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::notes::{note_from_row, NOTE_COLUMNS};
use crate::{
    now_ms, validate_note_id, CleanupResult, CloseResult, PendingCloseRecord, RestoredTab, Store,
    StoreError, ViewState, WorkspaceMeta, WorkspaceSnapshot, WorkspaceTabRecord,
    CLOSE_RETENTION_MS,
};

struct ClosingTab {
    note_id: String,
    position: i64,
    view: ViewState,
}

impl Store {
    fn active_note_id(&self) -> Result<Option<String>, StoreError> {
        Ok(self.connection.query_row(
            "SELECT active_note_id FROM workspace_state WHERE id = 1",
            [],
            |row| row.get(0),
        )?)
    }

    fn ordered_tab_ids_within(
        connection: &rusqlite::Connection,
    ) -> Result<Vec<String>, StoreError> {
        let mut statement = connection
            .prepare("SELECT note_id FROM workspace_tabs ORDER BY position ASC, note_id ASC")?;
        let rows = statement.query_map([], |row| row.get(0))?;
        rows.map(|row| row.map_err(StoreError::from)).collect()
    }

    fn workspace_meta_within(
        connection: &rusqlite::Connection,
    ) -> Result<WorkspaceMeta, StoreError> {
        let tab_ids = Self::ordered_tab_ids_within(connection)?;
        let active_note_id: Option<String> = connection.query_row(
            "SELECT active_note_id FROM workspace_state WHERE id = 1",
            [],
            |row| row.get(0),
        )?;
        Ok(WorkspaceMeta {
            active_note_id,
            tab_ids,
        })
    }

    fn snapshot(&self) -> Result<WorkspaceSnapshot, StoreError> {
        let mut statement = self.connection.prepare(&format!(
            "SELECT {NOTE_COLUMNS}, t.position, t.cursor_anchor, t.cursor_head, t.scroll_top
             FROM workspace_tabs t JOIN notes n ON n.id = t.note_id
             ORDER BY t.position ASC, t.note_id ASC"
        ))?;
        let rows = statement.query_map([], |row| {
            Ok(WorkspaceTabRecord {
                note: note_from_row(row)?,
                note_id: row.get(0)?,
                position: row.get(17)?,
                cursor_anchor: row.get(18)?,
                cursor_head: row.get(19)?,
                scroll_top: row.get(20)?,
            })
        })?;
        let tabs = rows
            .map(|row| row.map_err(StoreError::from))
            .collect::<Result<Vec<_>, _>>()?;

        let mut pending_statement = self.connection.prepare(
            "SELECT p.id, p.note_id, n.title, p.position, p.cursor_anchor, p.cursor_head,
                    p.scroll_top, p.closed_at_ms, p.expires_at_ms
             FROM pending_closes p JOIN notes n ON n.id = p.note_id
             ORDER BY p.closed_at_ms DESC, p.id ASC",
        )?;
        let pending_rows = pending_statement.query_map([], |row| {
            Ok(PendingCloseRecord {
                id: row.get(0)?,
                note_id: row.get(1)?,
                title: row.get(2)?,
                position: row.get(3)?,
                cursor_anchor: row.get(4)?,
                cursor_head: row.get(5)?,
                scroll_top: row.get(6)?,
                closed_at_ms: row.get(7)?,
                expires_at_ms: row.get(8)?,
            })
        })?;
        let pending_closes = pending_rows
            .map(|row| row.map_err(StoreError::from))
            .collect::<Result<Vec<_>, _>>()?;

        Ok(WorkspaceSnapshot {
            active_note_id: self.active_note_id()?,
            tabs,
            pending_closes,
            close_retention_ms: CLOSE_RETENTION_MS,
        })
    }

    /// Loads a consistent workspace snapshot after expiring stale close records and
    /// repairing an active-tab reference that points at no open tab.
    pub fn load_workspace(&mut self) -> Result<WorkspaceSnapshot, StoreError> {
        self.cleanup_expired_closes()?;
        self.ensure_active_tab_valid()?;
        self.snapshot()
    }

    fn ensure_active_tab_valid(&mut self) -> Result<(), StoreError> {
        let active = self.active_note_id()?;
        let ids = Self::ordered_tab_ids_within(&self.connection)?;
        let next = match active {
            Some(ref id) if ids.iter().any(|candidate| candidate == id) => return Ok(()),
            _ => ids.first().cloned(),
        };
        self.connection.execute(
            "UPDATE workspace_state SET active_note_id = ?1, updated_at_ms = ?2 WHERE id = 1",
            params![next, now_ms()],
        )?;
        Ok(())
    }

    pub fn set_active_tab(&mut self, note_id: &str) -> Result<WorkspaceMeta, StoreError> {
        validate_note_id(note_id)?;
        let exists = self
            .connection
            .query_row(
                "SELECT 1 FROM workspace_tabs WHERE note_id = ?1",
                params![note_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if !exists {
            return Err(StoreError::NoteNotFound);
        }
        let transaction = self.connection.transaction()?;
        let now = now_ms();
        transaction.execute(
            "UPDATE notes SET last_accessed_at_ms = ?2 WHERE id = ?1",
            params![note_id, now],
        )?;
        transaction.execute(
            "UPDATE workspace_state SET active_note_id = ?1, updated_at_ms = ?2 WHERE id = 1",
            params![note_id, now],
        )?;
        let meta = Self::workspace_meta_within(&transaction)?;
        transaction.commit()?;
        Ok(meta)
    }

    pub fn save_tab_view(&mut self, note_id: &str, view: ViewState) -> Result<bool, StoreError> {
        validate_note_id(note_id)?;
        let view = view.normalized();
        let changed = self.connection.execute(
            "UPDATE workspace_tabs
             SET cursor_anchor = ?2, cursor_head = ?3, scroll_top = ?4, updated_at_ms = ?5
             WHERE note_id = ?1",
            params![
                note_id,
                view.cursor_anchor,
                view.cursor_head,
                view.scroll_top,
                now_ms()
            ],
        )?;
        Ok(changed > 0)
    }

    /// Reorders existing tabs. The supplied set must match the open tabs exactly so
    /// a stale frontend cannot silently drop tabs.
    pub fn reorder_tabs(
        &mut self,
        ordered_ids: &[String],
        active_note_id: Option<&str>,
    ) -> Result<WorkspaceMeta, StoreError> {
        let mut unique = HashSet::new();
        for id in ordered_ids {
            validate_note_id(id)?;
            if !unique.insert(id.clone()) {
                return Err(StoreError::InvalidInput("duplicate tab identifiers"));
            }
        }

        let transaction = self.connection.transaction()?;
        let current = Self::ordered_tab_ids_within(&transaction)?;
        if current.len() != ordered_ids.len() || !current.iter().all(|id| unique.contains(id)) {
            return Err(StoreError::InvalidInput("tab set changed while reordering"));
        }

        for (position, id) in ordered_ids.iter().enumerate() {
            transaction.execute(
                "UPDATE workspace_tabs SET position = ?2, updated_at_ms = ?3 WHERE note_id = ?1",
                params![id, position as i64, now_ms()],
            )?;
        }

        let current_active = transaction.query_row(
            "SELECT active_note_id FROM workspace_state WHERE id = 1",
            [],
            |row| row.get::<_, Option<String>>(0),
        )?;
        let next_active = match active_note_id {
            Some(id) if unique.contains(id) => Some(id.to_string()),
            _ => current_active.filter(|id| unique.contains(id)),
        };
        transaction.execute(
            "UPDATE workspace_state SET active_note_id = ?1, updated_at_ms = ?2 WHERE id = 1",
            params![next_active, now_ms()],
        )?;
        let meta = Self::workspace_meta_within(&transaction)?;
        transaction.commit()?;
        Ok(meta)
    }

    /// Closes one or more tabs atomically, retaining each note in `pending_closes`
    /// for the configured Undo window. Notes are not deleted here.
    pub fn close_tabs(
        &mut self,
        note_ids: &[String],
        active_after: Option<&str>,
    ) -> Result<CloseResult, StoreError> {
        if note_ids.is_empty() {
            let meta = self.workspace_meta()?;
            return Ok(CloseResult {
                active_note_id: meta.active_note_id,
                tab_ids: meta.tab_ids,
                pending_closes: Vec::new(),
            });
        }

        let mut unique = HashSet::new();
        for id in note_ids {
            validate_note_id(id)?;
            if !unique.insert(id.clone()) {
                return Err(StoreError::InvalidInput("duplicate tab identifiers"));
            }
        }

        let now = now_ms();
        let transaction = self.connection.transaction()?;

        let mut closing = Vec::with_capacity(note_ids.len());
        for note_id in note_ids {
            let row = transaction
                .query_row(
                    "SELECT position, cursor_anchor, cursor_head, scroll_top
                     FROM workspace_tabs WHERE note_id = ?1",
                    params![note_id],
                    |row| {
                        Ok(ClosingTab {
                            note_id: note_id.clone(),
                            position: row.get(0)?,
                            view: ViewState {
                                cursor_anchor: row.get(1)?,
                                cursor_head: row.get(2)?,
                                scroll_top: row.get(3)?,
                            },
                        })
                    },
                )
                .optional()?;
            let Some(tab) = row else {
                return Err(StoreError::InvalidInput("a tab to close is not open"));
            };
            closing.push(tab);
        }
        closing.sort_by_key(|tab| tab.position);

        let mut pending = Vec::with_capacity(closing.len());
        for tab in &closing {
            let id = Uuid::new_v4().to_string();
            let expires_at_ms = now + CLOSE_RETENTION_MS;
            transaction.execute(
                "INSERT INTO pending_closes
                     (id, note_id, position, cursor_anchor, cursor_head, scroll_top,
                      closed_at_ms, expires_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    id,
                    tab.note_id,
                    tab.position,
                    tab.view.cursor_anchor,
                    tab.view.cursor_head,
                    tab.view.scroll_top,
                    now,
                    expires_at_ms
                ],
            )?;
            transaction.execute(
                "DELETE FROM workspace_tabs WHERE note_id = ?1",
                params![tab.note_id],
            )?;
            let title: String = transaction.query_row(
                "SELECT title FROM notes WHERE id = ?1",
                params![tab.note_id],
                |row| row.get(0),
            )?;
            pending.push(PendingCloseRecord {
                id,
                note_id: tab.note_id.clone(),
                title,
                position: tab.position,
                cursor_anchor: tab.view.cursor_anchor,
                cursor_head: tab.view.cursor_head,
                scroll_top: tab.view.scroll_top,
                closed_at_ms: now,
                expires_at_ms,
            });
        }

        let mut remaining_statement = transaction.prepare(
            "SELECT note_id, position FROM workspace_tabs ORDER BY position ASC, note_id ASC",
        )?;
        let remaining_rows: Vec<(String, i64)> = remaining_statement
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .map(|row| row.map_err(StoreError::from))
            .collect::<Result<Vec<_>, _>>()?;
        drop(remaining_statement);
        let remaining: Vec<String> = remaining_rows.iter().map(|(id, _)| id.clone()).collect();
        let current_active: Option<String> = transaction.query_row(
            "SELECT active_note_id FROM workspace_state WHERE id = 1",
            [],
            |row| row.get(0),
        )?;
        let pivot = closing.first().map(|tab| tab.position).unwrap_or(i64::MAX);
        let nearest = remaining_rows
            .iter()
            .find(|(_, position)| *position > pivot)
            .or_else(|| remaining_rows.last())
            .map(|(id, _)| id.clone());
        let next_active = match active_after {
            Some(id) if remaining.iter().any(|candidate| candidate == id) => Some(id.to_string()),
            _ => current_active
                .filter(|id| remaining.iter().any(|candidate| candidate == id))
                .or(nearest),
        };

        for (position, id) in remaining.iter().enumerate() {
            transaction.execute(
                "UPDATE workspace_tabs SET position = ?2, updated_at_ms = ?3 WHERE note_id = ?1",
                params![id, position as i64, now],
            )?;
        }
        transaction.execute(
            "UPDATE workspace_state SET active_note_id = ?1, updated_at_ms = ?2 WHERE id = 1",
            params![next_active, now],
        )?;
        transaction.commit()?;

        Ok(CloseResult {
            active_note_id: next_active,
            tab_ids: remaining,
            pending_closes: pending,
        })
    }

    pub fn undo_close(&mut self, pending_id: &str) -> Result<RestoredTab, StoreError> {
        let pending_uuid = Uuid::parse_str(pending_id)
            .map_err(|_| StoreError::InvalidId(pending_id.to_string()))?;
        let now = now_ms();
        let transaction = self.connection.transaction()?;

        let row = transaction
            .query_row(
                "SELECT note_id, position, cursor_anchor, cursor_head, scroll_top, expires_at_ms
                 FROM pending_closes WHERE id = ?1",
                params![pending_uuid.to_string()],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, i64>(1)?,
                        row.get::<_, i64>(2)?,
                        row.get::<_, i64>(3)?,
                        row.get::<_, f64>(4)?,
                        row.get::<_, i64>(5)?,
                    ))
                },
            )
            .optional()?;
        let Some((note_id, position, cursor_anchor, cursor_head, scroll_top, expires_at)) = row
        else {
            return Err(StoreError::PendingCloseMissing);
        };
        if expires_at <= now {
            return Err(StoreError::PendingCloseMissing);
        }

        transaction.execute(
            "UPDATE workspace_tabs SET position = position + 1 WHERE position >= ?1",
            params![position],
        )?;
        let length: i64 =
            transaction.query_row("SELECT COUNT(*) FROM workspace_tabs", [], |row| row.get(0))?;
        let restored_position = position.min(length);
        transaction.execute(
            "INSERT INTO workspace_tabs
                 (note_id, position, cursor_anchor, cursor_head, scroll_top, updated_at_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                note_id,
                restored_position,
                cursor_anchor,
                cursor_head,
                scroll_top,
                now
            ],
        )?;
        transaction.execute(
            "DELETE FROM pending_closes WHERE id = ?1",
            params![pending_uuid.to_string()],
        )?;
        transaction.execute(
            "UPDATE workspace_state SET active_note_id = ?1, updated_at_ms = ?2 WHERE id = 1",
            params![note_id, now],
        )?;
        let note = transaction
            .query_row(
                &format!("SELECT {NOTE_COLUMNS} FROM notes n WHERE n.id = ?1"),
                params![note_id],
                note_from_row,
            )
            .optional()?
            .ok_or(StoreError::NoteNotFound)?;
        transaction.commit()?;

        Ok(RestoredTab {
            note,
            position: restored_position,
            cursor_anchor,
            cursor_head,
            scroll_top,
            active_note_id: note_id,
        })
    }

    /// Deletes expired Undo records and any retained note that is no longer open.
    pub fn cleanup_expired_closes(&mut self) -> Result<CleanupResult, StoreError> {
        let now = now_ms();
        let transaction = self.connection.transaction()?;
        let mut statement =
            transaction.prepare("SELECT note_id FROM pending_closes WHERE expires_at_ms <= ?1")?;
        let expired: Vec<String> = statement
            .query_map(params![now], |row| row.get(0))?
            .map(|row| row.map_err(StoreError::from))
            .collect::<Result<Vec<_>, _>>()?;
        drop(statement);

        let removed_pending = transaction.execute(
            "DELETE FROM pending_closes WHERE expires_at_ms <= ?1",
            params![now],
        )?;
        let mut removed_notes = 0usize;
        for note_id in expired {
            let open = transaction
                .query_row(
                    "SELECT 1 FROM workspace_tabs WHERE note_id = ?1",
                    params![note_id],
                    |_| Ok(()),
                )
                .optional()?
                .is_some();
            if !open {
                removed_notes +=
                    transaction.execute("DELETE FROM notes WHERE id = ?1", params![note_id])?;
            }
        }
        transaction.commit()?;
        Ok(CleanupResult {
            removed_pending,
            removed_notes,
        })
    }

    /// Removes workspace references the frontend could not deserialize while keeping
    /// the underlying note rows for manual recovery.
    pub fn repair_workspace(
        &mut self,
        valid_note_ids: &[String],
        active_note_id: Option<&str>,
    ) -> Result<WorkspaceMeta, StoreError> {
        let mut valid = HashSet::new();
        for id in valid_note_ids {
            validate_note_id(id)?;
            valid.insert(id.clone());
        }

        let transaction = self.connection.transaction()?;
        let current = Self::ordered_tab_ids_within(&transaction)?;
        for id in &current {
            if !valid.contains(id) {
                transaction
                    .execute("DELETE FROM workspace_tabs WHERE note_id = ?1", params![id])?;
            }
        }
        let remaining: Vec<String> = current
            .into_iter()
            .filter(|id| valid.contains(id))
            .collect();
        for (position, id) in remaining.iter().enumerate() {
            transaction.execute(
                "UPDATE workspace_tabs SET position = ?2, updated_at_ms = ?3 WHERE note_id = ?1",
                params![id, position as i64, now_ms()],
            )?;
        }
        let next_active = match active_note_id {
            Some(id) if remaining.iter().any(|candidate| candidate == id) => Some(id.to_string()),
            _ => remaining.first().cloned(),
        };
        transaction.execute(
            "UPDATE workspace_state SET active_note_id = ?1, updated_at_ms = ?2 WHERE id = 1",
            params![next_active, now_ms()],
        )?;
        let meta = Self::workspace_meta_within(&transaction)?;
        transaction.commit()?;
        Ok(meta)
    }

    pub fn workspace_meta(&self) -> Result<WorkspaceMeta, StoreError> {
        Self::workspace_meta_within(&self.connection)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{EditingMode, NoteRecord};
    use serde_json::json;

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

    fn open_note(store: &mut Store, title: &str) -> NoteRecord {
        store
            .create_note_tab(title, &document(title), "rich")
            .expect("create")
            .note
    }

    fn create_three(store: &mut Store) -> (NoteRecord, NoteRecord, NoteRecord) {
        let first = open_note(store, "First");
        let second = open_note(store, "Second");
        let third = open_note(store, "Third");
        (first, second, third)
    }

    #[test]
    fn creates_ordered_tabs_and_restores_active_note() {
        let mut store = Store::open_in_memory().expect("store");
        let (first, second, third) = create_three(&mut store);

        let snapshot = store.load_workspace().expect("snapshot");
        assert_eq!(snapshot.active_note_id.as_deref(), Some(third.id.as_str()));
        let ids: Vec<&str> = snapshot
            .tabs
            .iter()
            .map(|tab| tab.note_id.as_str())
            .collect();
        assert_eq!(
            ids,
            vec![first.id.as_str(), second.id.as_str(), third.id.as_str()]
        );
        assert!(snapshot.tabs.iter().all(|tab| tab.note.is_temporary));
    }

    #[test]
    fn saves_content_and_rejects_stale_revisions() {
        let mut store = Store::open_in_memory().expect("store");
        let note = open_note(&mut store, "Draft");

        let saved = store
            .save_note(
                &note.id,
                0,
                &document("edited"),
                "plain",
                ViewState {
                    cursor_anchor: 3,
                    cursor_head: 5,
                    scroll_top: 42.0,
                },
            )
            .expect("save");
        assert_eq!(saved.revision, 1);
        assert_eq!(saved.mode, EditingMode::Plain);
        assert!(saved.document_json.contains("edited"));

        let conflict = store.save_note(
            &note.id,
            0,
            &document("stale"),
            "rich",
            ViewState {
                cursor_anchor: 0,
                cursor_head: 0,
                scroll_top: 0.0,
            },
        );
        assert!(matches!(conflict, Err(StoreError::RevisionConflict)));

        let snapshot = store.load_workspace().expect("snapshot");
        let tab = &snapshot.tabs[0];
        assert_eq!(tab.cursor_anchor, 3);
        assert_eq!(tab.cursor_head, 5);
        assert!((tab.scroll_top - 42.0).abs() < f64::EPSILON);
    }

    #[test]
    fn renames_notes_and_updates_revisions() {
        let mut store = Store::open_in_memory().expect("store");
        let note = open_note(&mut store, "Old title");
        let renamed = store
            .rename_note(&note.id, "  New title  ", 0)
            .expect("rename");
        assert_eq!(renamed.title, "New title");
        assert_eq!(renamed.revision, 1);
        assert_eq!(
            store
                .get_note(&note.id)
                .expect("get")
                .expect("exists")
                .title,
            "New title"
        );
        assert!(store.rename_note(&note.id, "Stale", 0).is_err());
    }

    #[test]
    fn reorders_tabs_without_changing_identity() {
        let mut store = Store::open_in_memory().expect("store");
        let (first, second, third) = create_three(&mut store);
        let order = vec![third.id.clone(), first.id.clone(), second.id.clone()];

        let meta = store
            .reorder_tabs(&order, Some(&first.id))
            .expect("reorder");
        assert_eq!(meta.tab_ids, order);
        assert_eq!(meta.active_note_id.as_deref(), Some(first.id.as_str()));
    }

    #[test]
    fn closes_tabs_with_undo_retention_and_restores_position() {
        let mut store = Store::open_in_memory().expect("store");
        let (first, second, third) = create_three(&mut store);

        let closed = store
            .close_tabs(std::slice::from_ref(&second.id), None)
            .expect("close");
        assert_eq!(closed.tab_ids, vec![first.id.clone(), third.id.clone()]);
        assert_eq!(closed.pending_closes.len(), 1);
        assert_eq!(closed.pending_closes[0].title, "Second");
        assert_eq!(closed.active_note_id.as_deref(), Some(third.id.as_str()));

        let pending_id = closed.pending_closes[0].id.clone();
        let restored = store.undo_close(&pending_id).expect("undo");
        assert_eq!(restored.note.id, second.id);
        assert_eq!(restored.position, 1);

        let snapshot = store.load_workspace().expect("snapshot");
        let ids: Vec<&str> = snapshot
            .tabs
            .iter()
            .map(|tab| tab.note_id.as_str())
            .collect();
        assert_eq!(
            ids,
            vec![first.id.as_str(), second.id.as_str(), third.id.as_str()]
        );
        assert_eq!(snapshot.active_note_id.as_deref(), Some(second.id.as_str()));
        assert!(snapshot.pending_closes.is_empty());
    }

    #[test]
    fn closes_multiple_tabs_and_keeps_requested_active_tab() {
        let mut store = Store::open_in_memory().expect("store");
        let (first, second, third) = create_three(&mut store);

        let closed = store
            .close_tabs(&[second.id.clone(), third.id.clone()], Some(&first.id))
            .expect("close");
        assert_eq!(closed.tab_ids, vec![first.id.clone()]);
        assert_eq!(closed.pending_closes.len(), 2);
        assert_eq!(closed.active_note_id.as_deref(), Some(first.id.as_str()));

        let snapshot = store.load_workspace().expect("snapshot");
        assert_eq!(snapshot.pending_closes.len(), 2);
    }

    #[test]
    fn expires_close_records_and_deletes_only_unopened_notes() {
        let mut store = Store::open_in_memory().expect("store");
        let (first, second, third) = create_three(&mut store);
        let closed = store
            .close_tabs(std::slice::from_ref(&second.id), None)
            .expect("close");
        let pending_id = closed.pending_closes[0].id.clone();
        store
            .connection
            .execute(
                "UPDATE pending_closes SET expires_at_ms = 0 WHERE id = ?1",
                params![pending_id],
            )
            .expect("expire");

        let cleanup = store.cleanup_expired_closes().expect("cleanup");
        assert_eq!(cleanup.removed_pending, 1);
        assert_eq!(cleanup.removed_notes, 1);
        assert!(store.get_note(&second.id).expect("get").is_none());
        assert!(store.get_note(&first.id).expect("get").is_some());
        assert!(store.get_note(&third.id).expect("get").is_some());
    }

    #[test]
    fn repairs_workspace_references_without_deleting_notes() {
        let mut store = Store::open_in_memory().expect("store");
        let (first, second, third) = create_three(&mut store);

        let meta = store
            .repair_workspace(&[first.id.clone(), third.id.clone()], Some(&third.id))
            .expect("repair");
        assert_eq!(meta.tab_ids, vec![first.id.clone(), third.id.clone()]);
        assert_eq!(meta.active_note_id.as_deref(), Some(third.id.as_str()));
        assert!(store.get_note(&second.id).expect("get").is_some());
    }

    #[test]
    fn rejects_empty_renames_and_enforces_foreign_keys() {
        let mut store = Store::open_in_memory().expect("store");
        let note = open_note(&mut store, "Title");
        assert!(store.rename_note(&note.id, "   ", 0).is_err());

        let foreign_key = store.connection.execute(
            "INSERT INTO workspace_tabs
                 (note_id, position, cursor_anchor, cursor_head, scroll_top, updated_at_ms)
             VALUES ('00000000-0000-4000-8000-000000000000', 99, 1, 1, 0, 1)",
            [],
        );
        assert!(foreign_key.is_err());
    }

    #[test]
    fn deleting_a_note_cascades_workspace_and_pending_rows() {
        let mut store = Store::open_in_memory().expect("store");
        let note = open_note(&mut store, "Delete me");
        store
            .close_tabs(std::slice::from_ref(&note.id), None)
            .expect("close");

        store
            .connection
            .execute("DELETE FROM notes WHERE id = ?1", params![note.id])
            .expect("delete note");
        let tabs: i64 = store
            .connection
            .query_row("SELECT COUNT(*) FROM workspace_tabs", [], |row| row.get(0))
            .expect("tabs");
        let pending: i64 = store
            .connection
            .query_row("SELECT COUNT(*) FROM pending_closes", [], |row| row.get(0))
            .expect("pending");
        assert_eq!(tabs, 0);
        assert_eq!(pending, 0);
    }

    #[test]
    fn workspace_state_survives_reopen() {
        let directory = tempfile::tempdir().expect("temp dir");
        let path = directory.path().join("workspace.db");
        let (first, second_id) = {
            let mut store = Store::open(&path).expect("open");
            let first = open_note(&mut store, "Persisted");
            let second = open_note(&mut store, "Second");
            store
                .save_note(
                    &first.id,
                    0,
                    &document("persisted content"),
                    "rich",
                    ViewState {
                        cursor_anchor: 1,
                        cursor_head: 1,
                        scroll_top: 12.5,
                    },
                )
                .expect("save");
            (first, second.id)
        };

        let mut reopened = Store::open(&path).expect("reopen");
        let snapshot = reopened.load_workspace().expect("snapshot");
        assert_eq!(snapshot.tabs.len(), 2);
        assert_eq!(snapshot.tabs[0].note.id, first.id);
        assert_eq!(snapshot.tabs[1].note_id, second_id);
        assert!(snapshot.tabs[0]
            .note
            .document_json
            .contains("persisted content"));
        assert!((snapshot.tabs[0].scroll_top - 12.5).abs() < f64::EPSILON);
        assert_eq!(snapshot.active_note_id.as_deref(), Some(second_id.as_str()));
    }
}
