//! Persistence performance baseline.
//!
//! These tests are ignored by default so the normal suite stays fast. Run them
//! against an optimised build for realistic SQLite numbers:
//!
//! ```text
//! cargo test -p linote-store --release --test perf -- --ignored --nocapture
//! ```
//!
//! They measure the same calls the application autosave path uses, with a
//! deterministic workspace, and print a table. No thresholds are asserted here:
//! a shared machine produces noisy timings, so thresholds would flake. The TS
//! harness and the documentation record the observed baselines.

use std::time::Instant;

use linote_store::{Store, ViewState};

fn document(words: usize) -> String {
    let vocabulary = [
        "notepad",
        "document",
        "editor",
        "paragraph",
        "writing",
        "local",
    ];
    let mut text = Vec::with_capacity(words);
    for index in 0..words {
        text.push(format!(
            "{}{}",
            vocabulary[index % vocabulary.len()],
            index % 97
        ));
    }
    format!(
        r#"{{"format":"linote-document","formatVersion":1,"schemaVersion":2,"document":{{"type":"doc","content":[{{"type":"paragraph","attrs":{{"align":"left"}},"content":[{{"type":"text","text":"{}"}}]}}]}}}}"#,
        text.join(" ")
    )
}

fn time<T>(label: &str, mut operation: impl FnMut() -> T) -> f64 {
    let start = Instant::now();
    let _ = operation();
    let elapsed = start.elapsed().as_secs_f64() * 1000.0;
    println!("{label:<44} {elapsed:>9.3} ms");
    elapsed
}

fn view() -> ViewState {
    ViewState {
        cursor_anchor: 0,
        cursor_head: 0,
        scroll_top: 0.0,
    }
}

#[test]
#[ignore = "performance baseline; run with --ignored"]
fn persistence_performance_baseline() {
    let directory = tempfile::tempdir().expect("temp dir");
    let path = directory.path().join("perf.db");
    let small = document(5_000);
    let large = document(50_000);

    let mut store = Store::open(&path).expect("open");

    println!("\nLiNote persistence baseline (release build)");

    let mut ids = Vec::new();
    // 20 notes of 5,000 words plus one 50,000-word note: a realistic busy workspace.
    let create_start = Instant::now();
    for index in 0..20 {
        let tab = store
            .create_note_tab(&format!("Note {index}"), &small, "rich")
            .expect("create");
        ids.push(tab.note.id);
    }
    let big = store
        .create_note_tab("Large note", &large, "rich")
        .expect("create large");
    println!(
        "{:<44} {:>9.3} ms total for 21 notes",
        "create 21 notes (20 x 5k words + 50k)",
        create_start.elapsed().as_secs_f64() * 1000.0
    );

    let first = ids[0].clone();
    time("save note, 5,000 words (revision 0)", || {
        store
            .save_note(&first, 0, &small, "rich", view())
            .expect("save small")
    });
    time("save note, 5,000 words (next revision)", || {
        store
            .save_note(&first, 1, &small, "rich", view())
            .expect("save small again")
    });
    time("save note, 50,000 words", || {
        store
            .save_note(&big.note.id, 0, &large, "rich", view())
            .expect("save large")
    });
    time("save tab view (cursor/scroll)", || {
        store.save_tab_view(&first, view()).expect("save view")
    });
    time("set active tab", || {
        store.set_active_tab(&first).expect("active")
    });
    time("load workspace (21 notes, 5k+50k words)", || {
        store.load_workspace().expect("load")
    });
    time("load settings", || store.load_settings().expect("settings"));
    time("save setting", || {
        store
            .save_setting("appearance", "{\"mode\":\"dark\"}")
            .expect("setting")
    });
    time("SQLite online backup snapshot", || {
        store
            .backup_to(&directory.path().join("snapshot.db"))
            .expect("backup")
    });

    drop(store);
    time("reopen existing database", || {
        let reopened = Store::open(&path).expect("reopen");
        reopened.integrity_check().expect("integrity")
    });

    let size = std::fs::metadata(&path)
        .map(|metadata| metadata.len())
        .unwrap_or(0);
    println!(
        "{:<44} {:>9} bytes",
        "database size (WAL checkpointed)", size
    );
}
