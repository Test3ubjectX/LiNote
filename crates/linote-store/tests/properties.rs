//! Property-based checks for the store's untrusted-input boundaries.
//!
//! These assert the two invariants that matter for data integrity: no input can
//! panic the store, and anything it accepts round-trips without silent change.

use linote_store::Store;
use proptest::prelude::*;

fn open_store() -> (tempfile::TempDir, Store) {
    let directory = tempfile::tempdir().expect("temp dir");
    let store = Store::open(directory.path().join("linote.db")).expect("open");
    (directory, store)
}

fn envelope(text: &str) -> String {
    serde_json::json!({
        "format": "linote-document",
        "formatVersion": 1,
        "schemaVersion": 2,
        "document": {
            "type": "doc",
            "content": [{
                "type": "paragraph",
                "content": [{ "type": "text", "text": text }]
            }]
        }
    })
    .to_string()
}

/// Printable Unicode without control characters, which the canonical model
/// rejects inside text nodes.
fn text_strategy() -> impl Strategy<Value = String> {
    proptest::collection::vec(proptest::char::any(), 0..120).prop_map(|characters| {
        characters
            .into_iter()
            .filter(|character| !character.is_control())
            .collect()
    })
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(96))]

    /// Any payload is either rejected or stored readably; nothing panics and a
    /// successful insert always yields exactly one restorable tab.
    #[test]
    fn arbitrary_document_payloads_never_panic(payload in ".{0,4096}") {
        let (_directory, mut store) = open_store();
        let outcome = store.create_note_tab("Note", &payload, "rich");
        if outcome.is_ok() {
            let workspace = store.load_workspace().expect("load");
            prop_assert_eq!(workspace.tabs.len(), 1);
            prop_assert_eq!(&workspace.tabs[0].note.document_json, &payload);
        }
    }

    /// Titles are trimmed or rejected; an accepted title is never empty or over
    /// the documented limit, and it is stored exactly as returned.
    #[test]
    fn titles_are_trimmed_or_rejected(title in ".{0,300}", document in text_strategy()) {
        let (_directory, mut store) = open_store();
        let payload = envelope(&document);
        if let Ok(created) = store.create_note_tab(&title, &payload, "rich") {
            prop_assert!(!created.note.title.is_empty());
            prop_assert!(created.note.title.len() <= 200);
            prop_assert_eq!(&created.note.title, &title.trim());
            let workspace = store.load_workspace().expect("load");
            prop_assert_eq!(&workspace.tabs[0].note.title, &created.note.title);
        }
    }

    /// A valid envelope is preserved byte for byte, including arbitrary Unicode.
    #[test]
    fn accepted_documents_round_trip_verbatim(text in text_strategy()) {
        let (_directory, mut store) = open_store();
        let payload = envelope(&text);
        store.create_note_tab("Round trip", &payload, "rich").expect("create");
        let workspace = store.load_workspace().expect("load");
        prop_assert_eq!(&workspace.tabs[0].note.document_json, &payload);
    }

    /// Settings either reject out-of-contract keys or persist the exact value.
    #[test]
    fn settings_persist_or_reject(key in ".{0,120}", value in ".{0,20000}") {
        let (_directory, mut store) = open_store();
        match store.save_setting(&key, &value) {
            Ok(()) => {
                let settings = store.load_settings().expect("load");
                prop_assert_eq!(settings.get(&key).map(String::as_str), Some(value.as_str()));
            }
            Err(_) => {
                prop_assert!(
                    key.is_empty()
                        || key.len() > 80
                        || !key.bytes().all(|byte| byte.is_ascii_alphanumeric()
                            || matches!(byte, b'.' | b'_' | b'-'))
                        || value.len() > 16 * 1024
                );
            }
        }
    }

    /// Identifiers that are not UUIDs are rejected rather than used in SQL.
    #[test]
    fn non_uuid_identifiers_are_rejected(id in ".{0,80}") {
        let (_directory, mut store) = open_store();
        if uuid::Uuid::parse_str(&id).is_err() {
            let view = linote_store::ViewState {
                cursor_anchor: 0,
                cursor_head: 0,
                scroll_top: 0.0,
            };
            let saved = store.save_tab_view(&id, view);
            prop_assert!(saved.is_err());
            prop_assert!(store.set_active_tab(&id).is_err());
            prop_assert!(store.rename_note(&id, "Other", 0).is_err());
        }
    }
}
