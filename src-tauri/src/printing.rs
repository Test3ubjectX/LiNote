//! Document printing and PDF export.
//!
//! Printing uses the WebView's print dialog. PDF export drives WebKitGTK's
//! print operation with an output URI and the same print-only DOM used for
//! printing, so both paths share one clean document layout. No application UI
//! or editor decoration is part of the print DOM.

use std::path::{Component, Path, PathBuf};

#[cfg(target_os = "linux")]
use std::cell::RefCell;
#[cfg(target_os = "linux")]
use std::rc::Rc;
#[cfg(target_os = "linux")]
use std::sync::mpsc;
#[cfg(target_os = "linux")]
use std::time::Duration;

use serde::Serialize;

const MAX_PDF_BYTES: u64 = 256 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintError {
    pub code: &'static str,
    pub message: String,
}

impl PrintError {
    pub(crate) fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for PrintError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}", self.message)
    }
}

impl std::error::Error for PrintError {}

pub fn validate_pdf_path(path: &str) -> Result<PathBuf, PrintError> {
    if path.is_empty() || path.len() > 4096 || path.contains('\0') {
        return Err(PrintError::new(
            "invalid-path",
            "The PDF file path is not valid.",
        ));
    }
    let candidate = PathBuf::from(path);
    if !candidate.is_absolute()
        || candidate
            .components()
            .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(PrintError::new(
            "invalid-path",
            "Choose an absolute PDF path without '..'.",
        ));
    }
    if candidate
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .as_deref()
        != Some("pdf")
    {
        return Err(PrintError::new(
            "invalid-path",
            "PDF export requires a .pdf file name.",
        ));
    }
    if let Ok(metadata) = std::fs::symlink_metadata(&candidate) {
        if metadata.file_type().is_symlink() {
            return Err(PrintError::new(
                "invalid-path",
                "Symbolic links are not supported for PDF export.",
            ));
        }
        if metadata.is_dir() {
            return Err(PrintError::new(
                "invalid-path",
                "The PDF path is a directory.",
            ));
        }
        if metadata.permissions().readonly() {
            return Err(PrintError::new(
                "permission-denied",
                "The PDF file is read-only. Choose another location.",
            ));
        }
    }
    let parent = candidate
        .parent()
        .ok_or_else(|| PrintError::new("invalid-path", "The PDF folder is not valid."))?;
    if !parent.is_dir() {
        return Err(PrintError::new(
            "invalid-path",
            "The PDF folder does not exist.",
        ));
    }
    Ok(candidate)
}

pub fn print_document(window: &tauri::WebviewWindow) -> Result<(), PrintError> {
    window
        .print()
        .map_err(|error| PrintError::new("print-failed", format!("Printing failed: {error}")))
}

#[cfg(target_os = "linux")]
fn pdf_temporary_path(target: &Path) -> Result<PathBuf, PrintError> {
    let parent = target
        .parent()
        .ok_or_else(|| PrintError::new("invalid-path", "The PDF folder is not valid."))?;
    let name = target
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("document.pdf");
    Ok(parent.join(format!(
        ".{name}.linote-{}-{}.tmp",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or_default()
    )))
}

#[cfg(target_os = "linux")]
pub async fn export_pdf(window: tauri::WebviewWindow, target: &Path) -> Result<(), PrintError> {
    use webkit2gtk::PrintOperationExt;

    let target = target.to_path_buf();
    let temporary = pdf_temporary_path(&target)?;
    let _ = std::fs::remove_file(&temporary);
    let temporary_for_print = temporary.clone();
    let (sender, receiver) = mpsc::channel::<Result<(), String>>();

    window
        .with_webview(move |platform| {
            let webview = platform.inner();
            let operation = webkit2gtk::PrintOperation::new(&webview);
            let settings = gtk::PrintSettings::new();
            let uri = match glib::filename_to_uri(&temporary_for_print, None) {
                Ok(uri) => uri,
                Err(error) => {
                    let _ = sender.send(Err(format!("Could not prepare the PDF path: {error}")));
                    return;
                }
            };
            settings.set("output-uri", Some(uri.as_str()));
            settings.set("output-file-format", Some("pdf"));
            settings.set("printer", Some("Print to File"));

            let page_setup = gtk::PageSetup::new();
            page_setup.set_paper_size(&gtk::PaperSize::new(Some("iso_a4")));
            page_setup.set_top_margin(18.0, gtk::Unit::Mm);
            page_setup.set_bottom_margin(18.0, gtk::Unit::Mm);
            page_setup.set_left_margin(16.0, gtk::Unit::Mm);
            page_setup.set_right_margin(16.0, gtk::Unit::Mm);
            operation.set_print_settings(&settings);
            operation.set_page_setup(&page_setup);

            // The signal closure holds the only guaranteed strong reference while
            // WebKit renders; taking it on completion breaks the cycle.
            let keep_alive = Rc::new(RefCell::new(Some(operation.clone())));
            let finished_ref = Rc::clone(&keep_alive);
            let finished_sender = sender.clone();
            operation.connect_finished(move |_| {
                finished_ref.borrow_mut().take();
                let _ = finished_sender.send(Ok(()));
            });
            let failed_ref = Rc::clone(&keep_alive);
            let failed_sender = sender.clone();
            operation.connect_failed(move |_, error| {
                failed_ref.borrow_mut().take();
                let _ = failed_sender.send(Err(error.to_string()));
            });
            operation.print();
            drop(operation);
        })
        .map_err(|error| {
            PrintError::new(
                "print-failed",
                format!("Could not start PDF export: {error}"),
            )
        })?;

    let result = tauri::async_runtime::spawn_blocking(move || {
        receiver
            .recv_timeout(Duration::from_secs(180))
            .map_err(|_| "PDF export timed out.".to_string())?
    })
    .await
    .map_err(|_| PrintError::new("print-failed", "PDF export stopped unexpectedly."))?
    .map_err(|error| PrintError::new("print-failed", error));

    if let Err(error) = result {
        let _ = std::fs::remove_file(&temporary);
        return Err(error);
    }

    let metadata = std::fs::metadata(&temporary).map_err(|_| {
        let _ = std::fs::remove_file(&temporary);
        PrintError::new(
            "print-failed",
            "The PDF was not created. Check that a print-to-file backend is available.",
        )
    })?;
    if metadata.len() == 0 || metadata.len() > MAX_PDF_BYTES {
        let _ = std::fs::remove_file(&temporary);
        return Err(PrintError::new(
            "print-failed",
            "The generated PDF is empty or too large.",
        ));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&temporary, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&temporary, &target).map_err(|error| {
        let _ = std::fs::remove_file(&temporary);
        PrintError::new("print-failed", format!("Could not save the PDF: {error}"))
    })?;
    Ok(())
}

#[cfg(not(target_os = "linux"))]
pub async fn export_pdf(_window: tauri::WebviewWindow, _target: &Path) -> Result<(), PrintError> {
    Err(PrintError::new(
        "unsupported",
        "PDF export is supported on the Linux desktop build.",
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    #[test]
    fn validates_pdf_paths_and_extensions() {
        let directory = tempfile::tempdir().expect("temp dir");
        let valid = directory.path().join("document.pdf");
        assert_eq!(
            validate_pdf_path(valid.to_str().expect("path")).expect("valid"),
            valid
        );
        assert_eq!(
            validate_pdf_path("relative.pdf")
                .expect_err("relative")
                .code,
            "invalid-path"
        );
        assert_eq!(
            validate_pdf_path(
                directory
                    .path()
                    .join("document.txt")
                    .to_str()
                    .expect("path")
            )
            .expect_err("extension")
            .code,
            "invalid-path"
        );
        assert_eq!(
            validate_pdf_path(
                directory
                    .path()
                    .join("../escape.pdf")
                    .to_str()
                    .expect("path")
            )
            .expect_err("traversal")
            .code,
            "invalid-path"
        );
    }

    proptest! {
        #![proptest_config(proptest::prelude::ProptestConfig::with_cases(128))]

        /// PDF targets are only ever absolute `.pdf` paths without traversal.
        #[test]
        fn pdf_path_validation_is_total_and_strict(path in ".{0,4096}") {
            match validate_pdf_path(&path) {
                Ok(accepted) => {
                    prop_assert!(accepted.is_absolute());
                    prop_assert!(!accepted
                        .components()
                        .any(|component| matches!(component, Component::ParentDir)));
                    prop_assert_eq!(
                        accepted
                            .extension()
                            .and_then(|value| value.to_str())
                            .map(str::to_ascii_lowercase),
                        Some("pdf".to_string())
                    );
                }
                Err(error) => {
                    prop_assert!(!error.code.is_empty());
                    prop_assert!(!error.message.is_empty());
                }
            }
        }
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symbolic_link_pdf_targets() {
        let directory = tempfile::tempdir().expect("temp dir");
        let target = directory.path().join("target.pdf");
        std::fs::write(&target, b"existing").expect("write");
        let link = directory.path().join("link.pdf");
        std::os::unix::fs::symlink(&target, &link).expect("symlink");
        assert_eq!(
            validate_pdf_path(link.to_str().expect("path"))
                .expect_err("symlink")
                .code,
            "invalid-path"
        );
    }
}
