mod backup;
mod default_app;
mod file_io;
mod open_paths;
mod printing;
mod spell;
mod update;

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
use std::sync::OnceLock;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use file_io::{FileError, FileFormat, ReadFileResult, WriteExpectation};
use linote_store::{
    CleanupResult, CloseResult, CreatedTab, ExternalFileRecord, NoteRecord, RestoredTab, Store,
    StoreError, ValidationRecord, ViewState, WorkspaceMeta, WorkspaceSnapshot, CLOSE_RETENTION_MS,
};
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

const DATABASE_FILE: &str = "linote.db";

/// How long the frontend has to reveal the hidden main window before Rust does
/// it anyway. Long enough for a cold start, short enough that a broken frontend
/// does not look like a failed launch.
const WINDOW_REVEAL_TIMEOUT: Duration = Duration::from_secs(3);

/// Shared, write-serialising handle to the local database. `allowed_files` holds
/// paths explicitly chosen in a native dialog (plus paths associated in SQLite at
/// startup), so a command cannot read or write an arbitrary `.txt`/`.md` path.
struct AppState {
    store: Mutex<Store>,
    allowed_files: Mutex<HashSet<PathBuf>>,
    spell: spell::SpellService,
    /// Files named on the command line that the frontend has not opened yet.
    /// They stay here until `take_pending_opens` drains them, so a second launch
    /// that arrives before the webview is listening is not lost.
    pending_open: Mutex<Vec<String>>,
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

/// Opt-in startup tracing. Enabled only by `LINOTE_STARTUP_TRACE`, writes two
/// elapsed-time lines to stderr, and never includes note content or paths. Used by
/// the documented performance script and by manual profiling.
static STARTUP_CLOCK: OnceLock<Instant> = OnceLock::new();
static WORKSPACE_TRACED: AtomicBool = AtomicBool::new(false);

fn startup_trace_enabled() -> bool {
    std::env::var_os("LINOTE_STARTUP_TRACE").is_some_and(|value| value != "0")
}

fn mark_process_start() {
    let _ = STARTUP_CLOCK.set(Instant::now());
    if startup_trace_enabled() {
        // Wall-clock reference for the external script; the process already exists.
        eprintln!("linote-startup process_entry_ms=0");
    }
}

fn trace_startup(label: &str) {
    if !startup_trace_enabled() {
        return;
    }
    if let Some(start) = STARTUP_CLOCK.get() {
        eprintln!("linote-startup {label}_ms={}", start.elapsed().as_millis());
    }
}

/// The main window is created hidden so startup never shows the transparent
/// surface before the shell is painted; the frontend reveals it after its first
/// commit. This watchdog reveals it anyway if the frontend fails to load, so a
/// scripting error cannot leave the application permanently invisible.
fn schedule_window_reveal(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(WINDOW_REVEAL_TIMEOUT);
        if let Some(window) = app.get_webview_window("main") {
            // Treat an unreadable visibility state as hidden: the window must
            // never stay invisible because of an error.
            if !window.is_visible().unwrap_or(false) {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }
    });
}

fn store_error(error: StoreError) -> String {
    error.user_message()
}

fn lock_store(state: &AppState) -> Result<MutexGuard<'_, Store>, String> {
    state
        .store
        .lock()
        .map_err(|_| "The database lock was poisoned by an earlier failure".to_string())
}

/// Adds files named on the command line to the session allowlist and the queue the
/// frontend drains. Returns how many were newly queued.
fn queue_open_paths(state: &AppState, paths: &[PathBuf]) -> Result<usize, String> {
    if paths.is_empty() {
        return Ok(0);
    }
    let mut allowed = state
        .allowed_files
        .lock()
        .map_err(|_| "The session file list could not be updated.".to_string())?;
    let mut pending = state
        .pending_open
        .lock()
        .map_err(|_| "The pending file list could not be updated.".to_string())?;
    let mut queued = 0;
    for path in paths {
        let text = path.to_string_lossy().into_owned();
        allowed.insert(path.clone());
        if pending.iter().any(|existing| existing == &text) {
            continue;
        }
        pending.push(text);
        queued += 1;
    }
    Ok(queued)
}

fn remember_file(state: &AppState, path: &str) -> Result<(), FileError> {
    let mut allowed = state.allowed_files.lock().map_err(|_| {
        FileError::new(
            "permission-denied",
            "The file selection could not be recorded for this session.",
        )
    })?;
    allowed.insert(PathBuf::from(path));
    Ok(())
}

fn ensure_file_selected(state: &AppState, path: &str) -> Result<(), FileError> {
    let allowed = state.allowed_files.lock().map_err(|_| {
        FileError::new(
            "permission-denied",
            "The file selection could not be checked for this session.",
        )
    })?;
    if allowed.contains(Path::new(path)) {
        Ok(())
    } else {
        Err(FileError::new(
            "permission-denied",
            "Select the file with Open or Save As before reading or writing it.",
        ))
    }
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
    let workspace = store.load_workspace().map_err(store_error)?;
    if !WORKSPACE_TRACED.swap(true, AtomicOrdering::Relaxed) {
        trace_startup("workspace_ready");
    }
    Ok(workspace)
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
fn create_file_note_tab(
    state: State<'_, AppState>,
    title: String,
    document_json: String,
    mode: String,
    file: ExternalFileRecord,
) -> Result<CreatedTab, String> {
    let mut store = lock_store(&state)?;
    store
        .create_file_note_tab(&title, &document_json, &mode, file)
        .map_err(store_error)
}

#[tauri::command]
fn associate_note_file(
    state: State<'_, AppState>,
    note_id: String,
    title: String,
    file: ExternalFileRecord,
) -> Result<NoteRecord, String> {
    let mut store = lock_store(&state)?;
    store
        .associate_note_file(&note_id, &title, file)
        .map_err(store_error)
}

#[tauri::command]
fn record_external_save(
    state: State<'_, AppState>,
    note_id: String,
    saved_revision: i64,
    file: ExternalFileRecord,
) -> Result<NoteRecord, String> {
    let mut store = lock_store(&state)?;
    store
        .record_external_save(&note_id, saved_revision, file)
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

// ----- Update notification (never installation) -----

const UPDATE_ENABLED_KEY: &str = "updates.enabled";
const UPDATE_LAST_CHECKED_KEY: &str = "updates.lastCheckedAt";
const UPDATE_LAST_NOTIFIED_KEY: &str = "updates.lastNotifiedVersion";

fn now_millis() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis() as i64)
        .unwrap_or(0)
}

fn updates_enabled(settings: &BTreeMap<String, String>) -> bool {
    !matches!(
        settings.get(UPDATE_ENABLED_KEY).map(String::as_str),
        Some("false") | Some("0")
    )
}

/// Checks the release manifest and reports whether a newer version exists. It only
/// ever reads JSON: nothing is downloaded, installed or executed, and no document
/// data leaves the application.
#[tauri::command]
async fn check_for_update(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    manual: bool,
) -> Result<update::UpdateStatus, String> {
    let current = app.package_info().version.to_string();
    let manifest_url = match update::manifest_url() {
        Some(url) => url,
        None => return Ok(update::UpdateStatus::unconfigured(&current)),
    };
    let settings = {
        let store = lock_store(&state)?;
        store.load_settings().map_err(store_error)?
    };
    if !manual && !updates_enabled(&settings) {
        return Ok(update::UpdateStatus::disabled(&current));
    }
    if !manual {
        let now = now_millis();
        let last_checked = settings
            .get(UPDATE_LAST_CHECKED_KEY)
            .and_then(|value| value.parse::<i64>().ok())
            .unwrap_or(0);
        // A missing, future (clock changed) or old-enough timestamp means a check is due.
        let due = last_checked <= 0
            || last_checked > now
            || now.saturating_sub(last_checked) >= update::MIN_CHECK_INTERVAL_MS;
        if !due {
            return Ok(update::UpdateStatus::throttled(&current));
        }
    }

    let fetch_url = manifest_url.clone();
    let fetched = tauri::async_runtime::spawn_blocking(move || update::fetch_manifest(&fetch_url))
        .await
        .map_err(|_| "The update check was interrupted.".to_string())?;
    let mut status = match fetched {
        Ok(body) => update::status_for_body(&current, &manifest_url, &body),
        Err(message) => update::UpdateStatus::unavailable_for(&current, message),
    };

    let mut store = lock_store(&state)?;
    store
        .save_setting(UPDATE_LAST_CHECKED_KEY, &now_millis().to_string())
        .map_err(store_error)?;
    if status.state == update::UpdateState::Available {
        if let Some(latest) = status.latest_version.clone() {
            let last_notified = store
                .get_setting(UPDATE_LAST_NOTIFIED_KEY)
                .map_err(store_error)?;
            if last_notified.as_deref() != Some(latest.as_str()) {
                status.newly_notified = true;
                store
                    .save_setting(UPDATE_LAST_NOTIFIED_KEY, &latest)
                    .map_err(store_error)?;
            }
        }
    }
    Ok(status)
}

/// Opens the release page in the user's browser. The URL must be HTTPS and sit on
/// the same host as the configured manifest, so a tampered manifest cannot turn
/// this into a launcher for arbitrary sites. No shell is involved.
#[tauri::command]
fn open_release_url(url: String) -> Result<(), String> {
    let manifest_url = update::manifest_url().ok_or_else(|| {
        "Update checking is not configured in this build, so there is no release page to open."
            .to_string()
    })?;
    if !update::release_url_allowed(&url, &manifest_url) {
        return Err("Only the official release page can be opened.".to_string());
    }
    std::process::Command::new("xdg-open")
        .arg(&url)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|_| "The release page could not be opened in a browser.".to_string())
}

// ----- Default application -----

/// Reads whether LiNote currently opens text and Markdown documents. Read-only.
#[tauri::command]
fn default_app_status() -> default_app::DefaultAppStatus {
    default_app::status(&default_app::SystemDesktop)
}

/// Makes LiNote the handler for both text types at the user's request. The
/// package never claims the default on install (D-061).
#[tauri::command]
fn default_app_make_default() -> default_app::MakeDefaultOutcome {
    default_app::make_default(&default_app::SystemDesktop)
}

// ----- Spell checking -----

#[tauri::command]
fn spell_languages(state: State<'_, AppState>) -> Result<spell::SpellLanguages, String> {
    state.spell.languages()
}

#[tauri::command]
fn spell_set_language(
    state: State<'_, AppState>,
    language: String,
) -> Result<spell::SpellStatus, String> {
    state.spell.set_language(&language)
}

#[tauri::command]
fn spell_check(state: State<'_, AppState>, words: Vec<String>) -> Result<Vec<String>, String> {
    state.spell.check(&words)
}

#[tauri::command]
fn spell_suggest(state: State<'_, AppState>, word: String) -> Result<Vec<String>, String> {
    state.spell.suggest(&word)
}

// ----- External TXT/Markdown files -----

fn dialog_name_for(name: &str, format: FileFormat) -> String {
    let candidate = Path::new(name)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("Untitled note")
        .trim()
        .trim_start_matches('.');
    let stem = candidate
        .strip_suffix(".txt")
        .or_else(|| candidate.strip_suffix(".md"))
        .unwrap_or(candidate)
        .trim();
    let stem = if stem.is_empty() {
        "Untitled note"
    } else {
        stem
    };
    format!("{stem}.{}", format.extension())
}

fn dialog_failure() -> FileError {
    FileError::new("dialog-failed", "The file dialog could not be opened.")
}

/// Drains the files named on the command line, for the frontend to open once it has
/// a workspace and once per `open-paths` event from a second launch.
#[tauri::command]
fn take_pending_opens(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let mut pending = state
        .pending_open
        .lock()
        .map_err(|_| "The pending file list was poisoned by an earlier failure".to_string())?;
    Ok(std::mem::take(&mut *pending))
}

#[tauri::command]
async fn file_pick_open(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<String>, FileError> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Open a text or Markdown file")
            .add_filter("Text and Markdown", &["txt", "md"])
            .add_filter("Text files", &["txt"])
            .add_filter("Markdown files", &["md"])
            .blocking_pick_file()
            .and_then(|file| file.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|_| dialog_failure())?;
    if let Some(path) = &picked {
        remember_file(&state, path)?;
    }
    Ok(picked)
}

#[tauri::command]
async fn file_pick_save(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    suggested_name: String,
    format: String,
) -> Result<Option<String>, FileError> {
    let format = FileFormat::parse(&format).ok_or_else(|| {
        FileError::new(
            "unsupported-format",
            "Choose TXT or Markdown to save the file.",
        )
    })?;
    let name = dialog_name_for(&suggested_name, format);
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let label = match format {
            FileFormat::Txt => "Text files (*.txt)",
            FileFormat::Md => "Markdown files (*.md)",
        };
        app.dialog()
            .file()
            .set_title("Save document")
            .set_file_name(name)
            .add_filter(label, &[format.extension()])
            .add_filter("Text and Markdown", &["txt", "md"])
            .blocking_save_file()
            .and_then(|file| file.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|_| dialog_failure())?;
    if let Some(path) = &picked {
        remember_file(&state, path)?;
    }
    Ok(picked)
}

#[tauri::command]
async fn file_read(state: State<'_, AppState>, path: String) -> Result<ReadFileResult, FileError> {
    ensure_file_selected(&state, &path)?;
    tauri::async_runtime::spawn_blocking(move || file_io::read_file(&path))
        .await
        .map_err(|_| FileError::new("write-failed", "The file could not be read."))?
}

#[tauri::command]
async fn file_stat(
    state: State<'_, AppState>,
    path: String,
) -> Result<Option<file_io::FileMetadata>, FileError> {
    ensure_file_selected(&state, &path)?;
    tauri::async_runtime::spawn_blocking(move || file_io::stat_file(&path))
        .await
        .map_err(|_| FileError::new("write-failed", "The file could not be inspected."))?
}

#[tauri::command]
async fn file_write(
    state: State<'_, AppState>,
    path: String,
    contents: String,
    expectation: WriteExpectation,
) -> Result<file_io::FileMetadata, FileError> {
    ensure_file_selected(&state, &path)?;
    tauri::async_runtime::spawn_blocking(move || {
        file_io::write_file(&path, &contents, &expectation)
    })
    .await
    .map_err(|_| FileError::new("write-failed", "The file could not be written."))?
}

// ----- Printing and PDF export -----

#[tauri::command]
async fn print_document(window: tauri::WebviewWindow) -> Result<(), printing::PrintError> {
    printing::print_document(&window)
}

#[tauri::command]
async fn pdf_pick_save(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    suggested_name: String,
) -> Result<Option<String>, printing::PrintError> {
    let name = if suggested_name.to_ascii_lowercase().ends_with(".pdf") {
        suggested_name
    } else {
        format!("{suggested_name}.pdf")
    };
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Export to PDF")
            .set_file_name(name)
            .add_filter("PDF document", &["pdf"])
            .blocking_save_file()
            .and_then(|file| file.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|_| {
        printing::PrintError::new("dialog-failed", "The PDF save dialog could not be opened.")
    })?;
    let picked = picked.map(|path| with_extension_if_missing(path, "pdf"));
    if let Some(path) = &picked {
        remember_file(&state, path)
            .map_err(|_| printing::PrintError::new("invalid-path", "The PDF path is not valid."))?;
    }
    Ok(picked)
}

#[tauri::command]
async fn pdf_export(
    window: tauri::WebviewWindow,
    state: State<'_, AppState>,
    path: String,
) -> Result<(), printing::PrintError> {
    ensure_file_selected(&state, &path).map_err(|_| {
        printing::PrintError::new("invalid-path", "Choose the PDF path with Save As.")
    })?;
    let target = printing::validate_pdf_path(&path)?;
    printing::export_pdf(window, &target).await
}

// ----- Local backup and restore -----

fn backup_dialog_failure() -> backup::BackupError {
    backup::BackupError::new("dialog-failed", "The backup dialog could not be opened.")
}

fn with_extension_if_missing(path: String, extension: &str) -> String {
    if Path::new(&path).extension().is_none() {
        format!("{path}.{extension}")
    } else {
        path
    }
}

fn backup_file_name(name: &str) -> String {
    let candidate = Path::new(name)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("LiNote backup")
        .trim()
        .trim_start_matches('.');
    let stem = candidate
        .strip_suffix(".linote-backup")
        .unwrap_or(candidate)
        .trim();
    let stem = if stem.is_empty() {
        "LiNote backup"
    } else {
        stem
    };
    format!("{stem}.{}", backup::BACKUP_EXTENSION)
}

#[tauri::command]
async fn backup_pick_save(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    suggested_name: String,
) -> Result<Option<String>, backup::BackupError> {
    let name = backup_file_name(&suggested_name);
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Save LiNote backup")
            .set_file_name(name)
            .add_filter("LiNote backup", &[backup::BACKUP_EXTENSION])
            .blocking_save_file()
            .and_then(|file| file.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|_| backup_dialog_failure())?;
    let picked = picked.map(|path| with_extension_if_missing(path, backup::BACKUP_EXTENSION));
    if let Some(path) = &picked {
        remember_file(&state, path).map_err(|_| {
            backup::BackupError::new("invalid-path", "The backup path is not valid.")
        })?;
    }
    Ok(picked)
}

#[tauri::command]
async fn backup_pick_restore(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<String>, backup::BackupError> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Choose a LiNote backup")
            .add_filter("LiNote backup", &[backup::BACKUP_EXTENSION])
            .blocking_pick_file()
            .and_then(|file| file.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|_| backup_dialog_failure())?;
    if let Some(path) = &picked {
        remember_file(&state, path).map_err(|_| {
            backup::BackupError::new("invalid-path", "The backup path is not valid.")
        })?;
    }
    Ok(picked)
}

#[tauri::command]
async fn backup_create(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<backup::BackupSummary, backup::BackupError> {
    ensure_file_selected(&state, &path).map_err(|_| {
        backup::BackupError::new("invalid-path", "Choose the backup with Save As first.")
    })?;
    let target = backup::validate_backup_path(&path)?;
    let staging = app.path().app_data_dir().map_err(|error| {
        backup::BackupError::new("io", format!("Could not find app data: {error}"))
    })?;
    let version = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let store =
            lock_store(&state).map_err(|error| backup::BackupError::new("database", error))?;
        backup::create_backup(&store, &target, &version, &staging)
    })
    .await
    .map_err(|_| backup::BackupError::new("io", "Backup creation stopped unexpectedly."))?
}

#[tauri::command]
async fn backup_validate(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<backup::BackupSummary, backup::BackupError> {
    ensure_file_selected(&state, &path).map_err(|_| {
        backup::BackupError::new(
            "invalid-path",
            "Choose the backup with the Restore dialog first.",
        )
    })?;
    let source = backup::validate_backup_path(&path)?;
    let staging = app.path().app_data_dir().map_err(|error| {
        backup::BackupError::new("io", format!("Could not find app data: {error}"))
    })?;
    tauri::async_runtime::spawn_blocking(move || {
        let validated = backup::validate_backup(&source, &staging)?;
        Ok(validated.summary)
    })
    .await
    .map_err(|_| backup::BackupError::new("io", "Backup validation stopped unexpectedly."))?
}

#[tauri::command]
async fn backup_restore(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<backup::BackupSummary, backup::BackupError> {
    ensure_file_selected(&state, &path).map_err(|_| {
        backup::BackupError::new(
            "invalid-path",
            "Choose the backup with the Restore dialog first.",
        )
    })?;
    let source = backup::validate_backup_path(&path)?;
    let database =
        database_path(&app).map_err(|error| backup::BackupError::new("database", error))?;
    let staging = app.path().app_data_dir().map_err(|error| {
        backup::BackupError::new("io", format!("Could not find app data: {error}"))
    })?;
    tauri::async_runtime::spawn_blocking(move || {
        let validated = backup::validate_backup(&source, &staging)?;
        let safety = database
            .parent()
            .map(|directory| directory.join("linote.db.pre-restore"))
            .ok_or_else(|| backup::BackupError::new("database", "The database path is invalid."))?;
        let state = app.state::<AppState>();
        let mut store =
            lock_store(&state).map_err(|error| backup::BackupError::new("database", error))?;
        backup::write_marker(&database)?;
        match backup::apply_restore(&mut store, &validated.database_path, &safety) {
            Ok(()) => {
                backup::clear_marker(&database);
                Ok(validated.summary)
            }
            Err(error) => {
                if store.integrity_check().is_ok() {
                    backup::clear_marker(&database);
                }
                Err(error)
            }
        }
    })
    .await
    .map_err(|_| backup::BackupError::new("io", "Restore stopped unexpectedly."))?
}

// ----- Lifecycle -----

#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

// ----- developer prototype -----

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
    mark_process_start();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            // A second launch must focus the existing workspace, never open a second
            // independent database/session. Files it names are queued for the
            // running window instead.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            let paths = open_paths::collect(args.iter().skip(1), Path::new(&cwd));
            let Some(state) = app.try_state::<AppState>() else {
                return;
            };
            if queue_open_paths(&state, &paths).unwrap_or(0) > 0 {
                let _ = app.emit("open-paths", ());
            }
        }))
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            // Notes are unencrypted by product decision (D-008); restrict access to
            // the OS account through filesystem permissions instead.
            restrict_permissions(&directory, 0o700)?;

            let database = directory.join(DATABASE_FILE);
            backup::recover_interrupted_restore(&database);
            let store = Store::open(&database)?;
            let allowed_files = store
                .list_external_paths()?
                .into_iter()
                .map(PathBuf::from)
                .collect::<HashSet<_>>();
            for suffix in ["", "-wal", "-shm"] {
                let path = directory.join(format!("{DATABASE_FILE}{suffix}"));
                if path.exists() {
                    restrict_permissions(&path, 0o600)?;
                }
            }

            app.manage(AppState {
                store: Mutex::new(store),
                allowed_files: Mutex::new(allowed_files),
                spell: spell::SpellService::new(),
                pending_open: Mutex::new(Vec::new()),
            });

            // `linote note.txt` from a terminal or a file manager; a second launch
            // with a path is queued by the single-instance callback above.
            let startup_files = open_paths::collect(
                std::env::args_os().skip(1),
                &std::env::current_dir().unwrap_or_default(),
            );
            let _ = queue_open_paths(&app.state::<AppState>(), &startup_files);
            schedule_window_reveal(app.handle().clone());
            trace_startup("backend_ready");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            workspace_load,
            create_note_tab,
            create_file_note_tab,
            associate_note_file,
            record_external_save,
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
            check_for_update,
            open_release_url,
            default_app_status,
            default_app_make_default,
            spell_languages,
            spell_set_language,
            spell_check,
            spell_suggest,
            take_pending_opens,
            file_pick_open,
            file_pick_save,
            file_read,
            file_stat,
            file_write,
            print_document,
            pdf_pick_save,
            pdf_export,
            backup_pick_save,
            backup_pick_restore,
            backup_create,
            backup_validate,
            backup_restore,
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
