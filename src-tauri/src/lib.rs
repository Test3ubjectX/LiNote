use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use linote_store::{Store, StoreError, ValidationRecord};
use serde::Serialize;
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
    })
}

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
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            // Notes are unencrypted by product decision (D-008); restrict access to
            // the OS account through filesystem permissions instead.
            restrict_permissions(&directory, 0o700)?;

            let database = directory.join(DATABASE_FILE);
            let store = Store::open(&database)?;
            restrict_permissions(&database, 0o600)?;

            app.manage(AppState {
                store: Mutex::new(store),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            create_validation_record,
            get_validation_record,
            update_validation_record,
            delete_validation_record,
            count_validation_records
        ])
        .run(tauri::generate_context!())
        .expect("LiNote failed to start");
}
