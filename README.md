# YAML Preview UI
[![VS Code Marketplace Version](https://img.shields.io/visual-studio-marketplace/v/fla9ua.yaml-preview-ui?logo=visualstudiocode&label=YAML%20Preview%20UI)](https://marketplace.visualstudio.com/items?itemName=fla9ua.yaml-preview-ui)
[![VS Code Marketplace Installs](https://img.shields.io/visual-studio-marketplace/i/fla9ua.yaml-preview-ui)](https://marketplace.visualstudio.com/items?itemName=fla9ua.yaml-preview-ui)
[![VS Code Marketplace Rating](https://img.shields.io/visual-studio-marketplace/r/fla9ua.yaml-preview-ui)](https://marketplace.visualstudio.com/items?itemName=fla9ua.yaml-preview-ui)
[![GitHub Repository](https://img.shields.io/badge/GitHub-Repository-black?style=flat-square&logo=github)](https://github.com/fla9ua/vscode-yaml-preview-ui)
[![GitHub Stars](https://img.shields.io/github/stars/fla9ua/vscode-yaml-preview-ui?style=social)](https://github.com/fla9ua/vscode-yaml-preview-ui)  

A Visual Studio Code extension that provides visualization and editing capabilities for YAML files.

## Features

- Shows YAML files as nested, interactive tables
- Edit keys and values in place by double-clicking; comments, anchors and quoting in the file are kept
- Detects common formats: Kubernetes, Docker Compose, OpenAPI, AWS CloudFormation and GitHub Actions
- Export to JSON, Markdown, HTML, XML and PNG

![sample](https://github.com/user-attachments/assets/f67fdddf-07a8-42f6-9afa-4a511050703a)

## Usage

### Opening the Preview

1. Open a YAML file (`.yaml` or `.yml` extension)
2. Use one of the following methods to display the preview:
   - Select "Show YAML Preview" from the command palette (Ctrl+Shift+P / Cmd+Shift+P)
   - Right-click in the editor and select "Show YAML Preview" from the context menu

### Navigation

- Nested mappings appear as nested tables, and lists of strings as bullet lists
- The preview updates as you type in the editor, and follows you when you switch to another YAML file
- The colors follow your VS Code light or dark theme

### Editing

- Double-click any key or value to edit it
- Press Enter or click elsewhere to save, or press Escape to cancel. Multi-line strings open in a text area; save them with Ctrl+Enter (Cmd+Enter on macOS)
- Changes are written to the YAML file and saved right away. Only the edited value changes; comments, anchors, quoting, indentation and blank lines elsewhere are left as they are
- `true`, `false`, numbers, `null`/`~`, `.nan`/`.inf` and empty input are read as YAML values; anything else, such as `#fff`, is saved as text. A value that was a string stays a string
- Values that come from an alias (`*anchor`) or a merge key (`<<: *anchor`) cannot be edited from the preview; edit the anchored value instead
- If the file changes before an edit is saved, the edit is not applied and you are asked to try again

### Exporting

1. Click the "Export" button in the preview
2. Select a format:
   - JSON: Structured data format
   - Markdown: For documentation
   - HTML: For web display
   - XML: For data interchange (lists become `<item>` elements; keys that are not valid XML names go in a `key` attribute)
   - PNG: An image of the whole table, including columns scrolled out of view
3. Choose where to save the file

## Release notes

See [CHANGELOG.md](CHANGELOG.md).
