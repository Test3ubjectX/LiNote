use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use linote_store::{
    CleanupResult, CloseResult, CreatedTab, NoteRecord, RestoredTab, Store, StoreError,
    ValidationRecord, ViewState, WorkspaceMeta, WorkspaceSnapshot, CLOSE_RETENTION_MS,
};
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};

const DATABASE_FILE: &str = "linote.db";

/// Shared, write-serialising handle to the local database.
struct AppState {
    store: Mutex<Store>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    name: String,
    version: String,
    schema_version: i32,
    database_path: String,
    backend: &'static str,
    close_retention_ms: i64,
}

fn store_error(error: StoreError) -> String {
    error.to_string()
}

fn lock_store(state: &AppState) -> Result<MutexGuard<'_, Store>, String> {
    state
        .store
        .lock()
        .map_err(|_| "The database lock was poisoned by an earlier failure".to_string())
}

fn database_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|directory| directory.join(DATABASE_FILE))
        .map_err(|error| format!("Could not resolve the application data directory: {error}"))
}

#[tauri::command]
fn app_info(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<AppInfo, String> {
    let database_path = database_path(&app)?;
    let store = lock_store(&state)?;
    let schema_version = store.schema_version().map_err(store_error)?;

    Ok(AppInfo {
        name: app.package_info().name.clone(),
        version: app.package_info().version.to_string(),
        schema_version,
        database_path: database_path.display().to_string(),
        backend: "rust",
        close_retention_ms: CLOSE_RETENTION_MS,
    })
}

// ----- Notes and workspace -----

#[tauri::command]
fn workspace_load(state: State<'_, AppState>) -> Result<WorkspaceSnapshot, String> {
    let mut store = lock_store(&state)?;
    store.load_workspace().map_err(store_error)
}

#[tauri::command]
fn create_note_tab(
    state: State<'_, AppState>,
    title: String,
    document_json: String,
    mode: String,
) -> Result<CreatedTab, String> {
    let mut store = lock_store(&state)?;
    store
        .create_note_tab(&title, &document_json, &mode)
        .map_err(store_error)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveNoteRequest {
    note_id: String,
    expected_revision: i64,
    document_json: String,
    mode: String,
    cursor_anchor: i64,
    cursor_head: i64,
    scroll_top: f64,
}

#[tauri::command]
fn save_note(state: State<'_, AppState>, request: SaveNoteRequest) -> Result<NoteRecord, String> {
    let mut store = lock_store(&state)?;
    store
        .save_note(
            &request.note_id,
            request.expected_revision,
            &request.document_json,
            &request.mode,
            ViewState {
                cursor_anchor: request.cursor_anchor,
                cursor_head: request.cursor_head,
                scroll_top: request.scroll_top,
            },
        )
        .map_err(store_error)
}

#[tauri::command]
fn rename_note(
    state: State<'_, AppState>,
    note_id: String,
    title: String,
    expected_revision: i64,
) -> Result<NoteRecord, String> {
    let mut store = lock_store(&state)?;
    store
        .rename_note(&note_id, &title, expected_revision)
        .map_err(store_error)
}

#[tauri::command]
fn save_tab_view(
    state: State<'_, AppState>,
    note_id: String,
    cursor_anchor: i64,
    cursor_head: i64,
    scroll_top: f64,
) -> Result<bool, String> {
    let mut store = lock_store(&state)?;
    store
        .save_tab_view(
            &note_id,
            ViewState {
                cursor_anchor,
                cursor_head,
                scroll_top,
            },
        )
        .map_err(store_error)
}

#[tauri::command]
fn set_active_tab(state: State<'_, AppState>, note_id: String) -> Result<WorkspaceMeta, String> {
    let mut store = lock_store(&state)?;
    store.set_active_tab(&note_id).map_err(store_error)
}

#[tauri::command]
fn reorder_tabs(
    state: State<'_, AppState>,
    note_ids: Vec<String>,
    active_note_id: Option<String>,
) -> Result<WorkspaceMeta, String> {
    let mut store = lock_store(&state)?;
    store
        .reorder_tabs(&note_ids, active_note_id.as_deref())
        .map_err(store_error)
}

#[tauri::command]
fn close_tabs(
    state: State<'_, AppState>,
    note_ids: Vec<String>,
    active_after: Option<String>,
) -> Result<CloseResult, String> {
    let mut store = lock_store(&state)?;
    store
        .close_tabs(&note_ids, active_after.as_deref())
        .map_err(store_error)
}

#[tauri::command]
fn undo_close(state: State<'_, AppState>, pending_id: String) -> Result<RestoredTab, String> {
    let mut store = lock_store(&state)?;
    store.undo_close(&pending_id).map_err(store_error)
}

#[tauri::command]
fn cleanup_expired_closes(state: State<'_, AppState>) -> Result<CleanupResult, String> {
    let mut store = lock_store(&state)?;
    store.cleanup_expired_closes().map_err(store_error)
}

#[tauri::command]
fn repair_workspace(
    state: State<'_, AppState>,
    valid_note_ids: Vec<String>,
    active_note_id: Option<String>,
) -> Result<WorkspaceMeta, String> {
    let mut store = lock_store(&state)?;
    store
        .repair_workspace(&valid_note_ids, active_note_id.as_deref())
        .map_err(store_error)
}

// ----- Settings -----

#[tauri::command]
fn load_settings(state: State<'_, AppState>) -> Result<BTreeMap<String, String>, String> {
    let store = lock_store(&state)?;
    store.load_settings().map_err(store_error)
}

#[tauri::command]
fn save_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    let mut store = lock_store(&state)?;
    store.save_setting(&key, &value).map_err(store_error)
}

// ----- Lifecycle -----

#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

// ----- Phase 0 developer prototype -----

#[tauri::command]
fn create_validation_record(
    state: State<'_, AppState>,
    label: String,
    value: String,
) -> Result<ValidationRecord, String> {
    lock_store(&state)?
        .create_validation_record(&label, &value)
        .map_err(store_error)
}

#[tauri::command]
fn get_validation_record(
    state: State<'_, AppState>,
    id: i64,
) -> Result<Option<ValidationRecord>, String> {
    lock_store(&state)?
        .get_validation_record(id)
        .map_err(store_error)
}

#[tauri::command]
fn update_validation_record(
    state: State<'_, AppState>,
    id: i64,
    label: String,
    value: String,
) -> Result<Option<ValidationRecord>, String> {
    lock_store(&state)?
        .update_validation_record(id, &label, &value)
        .map_err(store_error)
}

#[tauri::command]
fn delete_validation_record(state: State<'_, AppState>, id: i64) -> Result<bool, String> {
    lock_store(&state)?
        .delete_validation_record(id)
        .map_err(store_error)
}

#[tauri::command]
fn count_validation_records(state: State<'_, AppState>) -> Result<i64, String> {
    lock_store(&state)?
        .count_validation_records()
        .map_err(store_error)
}

#[cfg(unix)]
fn restrict_permissions(path: &Path, mode: u32) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode))
}

#[cfg(not(unix))]
fn restrict_permissions(_path: &Path, _mode: u32) -> std::io::Result<()> {
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // A second launch must focus the existing workspace, never open a second
            // independent database/session.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            // Notes are unencrypted by product decision (D-008); restrict access to
            // the OS account through filesystem permissions instead.
            restrict_permissions(&directory, 0o700)?;

            let database = directory.join(DATABASE_FILE);
            let store = Store::open(&database)?;
            for suffix in ["", "-wal", "-shm"] {
                let path = directory.join(format!("{DATABASE_FILE}{suffix}"));
                if path.exists() {
                    restrict_permissions(&path, 0o600)?;
                }
            }

            app.manage(AppState {
                store: Mutex::new(store),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            workspace_load,
            create_note_tab,
            save_note,
            rename_note,
            save_tab_view,
            set_active_tab,
            reorder_tabs,
            close_tabs,
            undo_close,
            cleanup_expired_closes,
            repair_workspace,
            load_settings,
            save_setting,
            exit_app,
            create_validation_record,
            get_validation_record,
            update_validation_record,
            delete_validation_record,
            count_validation_records
        ])
        .run(tauri::generate_context!())
        .expect("LiNote failed to start");
}
