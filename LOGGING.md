# Logging Policy

LiNote processes private note content locally. Logs must never become a second, unmanaged copy of user data.

## Rules

1. **Never log note content.** This includes text, rich document JSON, selections, titles, file names, saved paths, and database rows.
2. **Never log credentials or secrets**, including future signing keys, tokens, or session identifiers.
3. **Avoid filesystem paths in user-facing errors and logs** where a generic location is enough. The database path shown in the developer prototype is an explicit diagnostic exception, not a production logging pattern.
4. **No remote logging or telemetry.** The application makes no network calls in Phase 1; do not add analytics, crash uploaders, or external log sinks.
5. **Prefer user-facing error surfaces over console output.** A failed save or load belongs in the interface with a recoverable action, not only in a console.

## Frontend

- No `console.log` in production code. `console.warn` and `console.error` are acceptable for unexpected programming failures during development; linting already restricts other console methods.
- Do not log component props, document objects, backend payloads, or storage contents.
- Surface recoverable errors through the UI. The appearance settings storage fallback is intentionally silent because preferences are non-critical; database and document failures must be visible.
- The Phase 1 shell has no general frontend logger. Revisit this when async persistence arrives in Phase 3.

## Rust backend

- The Phase 1 backend returns typed errors to the frontend and does not initialise a logging framework.
- Do not print SQL statements, bound parameters, note payloads, or file paths. Store errors may describe the failure class; they must not include row values.
- The Phase 5 spell, print/PDF, and backup services never log document text, candidate words, dictionary contents, archive entries, PDF contents, backup paths, or file names. Errors are returned as stable codes/messages to the UI.
- If structured logging is introduced (for example the `log` crate), use levels (`error`, `warn`, `info`, `debug`) with `debug` limited to development builds, and apply the redaction rules above.
- Development diagnostics may go to stderr. Release builds must not emit noisy per-operation output.

## Verification

- Code review checks for accidental logging of note/document data.
- Frontend linting forbids arbitrary `console` calls (`console.warn`/`console.error` remain allowed).
- Tests must not print note content; use assertions instead.
- A future logging implementation needs a redaction test and an explicit review in [SECURITY.md](SECURITY.md) before release.
