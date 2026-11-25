use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EditingMode {
    Rich,
    Plain,
}

/// The only external document formats LiNote supports.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExternalFormat {
    Txt,
    Md,
}

impl ExternalFormat {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Txt => "txt",
            Self::Md => "md",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "txt" => Some(Self::Txt),
            "md" => Some(Self::Md),
            _ => None,
        }
    }
}

/// Validated result of reading or writing an external document file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalFileRecord {
    pub path: String,
    pub format: ExternalFormat,
    pub fingerprint: String,
    pub mtime_ms: i64,
    pub size_bytes: i64,
}

impl EditingMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Rich => "rich",
            Self::Plain => "plain",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "rich" => Some(Self::Rich),
            "plain" => Some(Self::Plain),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteRecord {
    pub id: String,
    pub title: String,
    pub document_json: String,
    pub document_schema_version: i32,
    pub mode: EditingMode,
    pub revision: i64,
    pub created_at_ms: i64,
    pub updated_at_ms: i64,
    pub last_accessed_at_ms: i64,
    pub is_temporary: bool,
    pub external_path: Option<String>,
    pub external_format: Option<ExternalFormat>,
    pub external_fingerprint: Option<String>,
    pub external_mtime_ms: Option<i64>,
    pub external_size_bytes: Option<i64>,
    pub external_saved_at_ms: Option<i64>,
    /// Canonical note revision that the external file reflects.
    pub external_saved_revision: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewState {
    pub cursor_anchor: i64,
    pub cursor_head: i64,
    pub scroll_top: f64,
}

impl ViewState {
    pub fn normalized(self) -> Self {
        Self {
            cursor_anchor: self.cursor_anchor.max(0),
            cursor_head: self.cursor_head.max(0),
            scroll_top: if self.scroll_top.is_finite() {
                self.scroll_top.max(0.0)
            } else {
                0.0
            },
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTabRecord {
    pub note_id: String,
    pub position: i64,
    pub cursor_anchor: i64,
    pub cursor_head: i64,
    pub scroll_top: f64,
    pub note: NoteRecord,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingCloseRecord {
    pub id: String,
    pub note_id: String,
    pub title: String,
    pub position: i64,
    pub cursor_anchor: i64,
    pub cursor_head: i64,
    pub scroll_top: f64,
    pub closed_at_ms: i64,
    pub expires_at_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshot {
    pub active_note_id: Option<String>,
    pub tabs: Vec<WorkspaceTabRecord>,
    pub pending_closes: Vec<PendingCloseRecord>,
    pub close_retention_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedTab {
    pub note: NoteRecord,
    pub position: i64,
    pub active_note_id: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceMeta {
    pub active_note_id: Option<String>,
    pub tab_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloseResult {
    pub active_note_id: Option<String>,
    pub tab_ids: Vec<String>,
    pub pending_closes: Vec<PendingCloseRecord>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredTab {
    pub note: NoteRecord,
    pub position: i64,
    pub cursor_anchor: i64,
    pub cursor_head: i64,
    pub scroll_top: f64,
    pub active_note_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupResult {
    pub removed_pending: usize,
    pub removed_notes: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationRecord {
    pub id: i64,
    pub label: String,
    pub value: String,
    pub updated_at: String,
}
