# Changelog

## [0.1.0] - 2026-12-16

### Fixed

- Editing a value or key no longer strips comments, anchors or quoting from the file. Only the edited value changes; the rest of the file is left byte-for-byte as it was.
- Each edit is written and saved once, instead of twice.
- Edits are always written to the file they were made in, never to another YAML file that becomes active, and an edit is not applied if the file changed in the meantime. A quick second edit no longer undoes the first.
- Leaving a cell without changing it, or pressing Escape, no longer rewrites the file.
- Typing a space into a number field no longer turns it into `0`, and string values stay strings. Text such as `#fff` or `Issue #12` is no longer cut at the `#`.
- Multi-line strings keep their line breaks when edited, `.nan`/`.inf` values stay numbers, and renaming a numeric key keeps it a number.
- Values under date-like keys (`2024-01-01:`) can be edited.
- Renaming a key onto an existing key is refused instead of silently dropping one of them.
- Exporting to JSON, XML, Markdown, HTML and PNG failed for most files; it works again. XML output is always well-formed, Markdown export handles `null` items, and PNG export includes tables wider than the panel.
- YAML containing `</script>` can no longer run script in the preview, and the preview uses a stricter Content Security Policy.
- The preview follows VS Code theme changes without being reopened.

### Changed

- PNG export is rendered inside the preview and no longer needs Chromium/Puppeteer, so it works on a fresh install.
- The extension package is much smaller (the bundled extension code dropped from about 5.3 MB to under 50 KB).

### Removed

- PDF export, which depended on a Chromium download that a normal install does not have.

## [0.0.3] - 2025-05-31

- Updated the README.

## [0.0.2] - 2025-05-14

- Added the extension icon.

## [0.0.1] - 2025-05-14

- Initial release: table preview of YAML files, editing of keys and values, and export.
