import * as vscode from 'vscode';
import * as crypto from 'crypto';

export function getWebviewContent(webview: vscode.Webview, scriptUri: vscode.Uri, document: vscode.TextDocument) {
  const nonce = crypto.randomBytes(16).toString('base64');
  // Escape '<' so YAML containing "</script>" cannot break out of the inline script.
  const initialData = JSON.stringify({
    yamlContent: document.getText(),
    documentUri: document.uri.toString()
  }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: data:; script-src 'nonce-${nonce}' ${webview.cspSource}; style-src 'unsafe-inline' ${webview.cspSource};">
    <title>YAML Preview</title>
    <style>
      body {
        padding: 0;
        margin: 0;
        font-family: var(--vscode-editor-font-family);
        background-color: var(--vscode-editor-background);
        color: var(--vscode-editor-foreground);
      }
      .yaml-preview-container {
        padding: 16px;
      }
      .error-message {
        padding: 10px;
        margin-bottom: 10px;
        background-color: var(--vscode-inputValidation-errorBackground);
        border: 1px solid var(--vscode-inputValidation-errorBorder);
        color: var(--vscode-inputValidation-errorForeground);
      }
      .mode-toggle {
        margin-bottom: 16px;
      }
      button {
        background-color: var(--vscode-button-background);
        color: var(--vscode-button-foreground);
        border: none;
        padding: 6px 12px;
        cursor: pointer;
      }
      button:hover {
        background-color: var(--vscode-button-hoverBackground);
      }
      textarea {
        background-color: var(--vscode-input-background);
        color: var(--vscode-input-foreground);
        border: 1px solid var(--vscode-input-border);
        padding: 8px;
      }
      .yaml-format-info {
        display: flex;
        align-items: center;
        margin-bottom: 12px;
        font-size: 14px;
        padding: 6px 10px;
        background-color: var(--vscode-badge-background);
        color: var(--vscode-badge-foreground);
        border-radius: 4px;
        max-width: fit-content;
      }
      .yaml-format-icon {
        margin-right: 8px;
        font-size: 16px;
      }
      .yaml-format-name {
        font-weight: 500;
      }
      .specialized-preview {
        margin-top: 20px;
        padding: 10px;
        border: 1px solid var(--vscode-editor-lineHighlightBorder);
        border-radius: 4px;
      }
    </style>
</head>
<body>
    <div id="root">Loading YAML Preview...</div>
    <script nonce="${nonce}">
      window.initialData = ${initialData};
    </script>
    <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
