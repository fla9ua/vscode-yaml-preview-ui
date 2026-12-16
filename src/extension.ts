import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

import * as convert from 'xml-js';

// Variable to hold reference to the Webview panel
let currentPanel: vscode.WebviewPanel | undefined = undefined;
// Reference to the currently open editor
let currentEditor: vscode.TextEditor | undefined = undefined;

export function activate(context: vscode.ExtensionContext) {
  // Log when extension is activated
  console.log('YAML Preview UI is now active');

  // Register command: Show YAML Preview
  let disposable = vscode.commands.registerCommand('yaml-preview-ui.showPreview', () => {
    // Add debug log
    console.log('YAML Preview command triggered');
    
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showErrorMessage('No active editor found');
      console.log('No active editor found');
      return;
    }

    // Only target YAML files
    if (editor.document.languageId !== 'yaml' && !editor.document.fileName.endsWith('.yml')) {
      vscode.window.showErrorMessage('Active editor does not contain YAML content');
      console.log('Active editor does not contain YAML content: ' + editor.document.languageId);
      return;
    }

    // Save current editor
    currentEditor = editor;
    
    const yamlContent = editor.document.getText();
    console.log('YAML content length: ' + yamlContent.length);
    
    // Reuse existing panel if available, otherwise create a new one
    if (currentPanel) {
      console.log('Reusing existing panel');
      currentPanel.reveal(vscode.ViewColumn.Beside);
      updateWebview(currentPanel, editor.document);
    } else {
      // Create a new Webview panel
      console.log('Creating new panel');
      try {
        currentPanel = vscode.window.createWebviewPanel(
          'yamlPreview',
          'YAML Preview',
          vscode.ViewColumn.Beside,
          {
            enableScripts: true,
            retainContextWhenHidden: true, // Retain context
            localResourceRoots: [
              vscode.Uri.file(path.join(context.extensionPath, 'out')),
              vscode.Uri.file(context.extensionPath)
            ]
          }
        );
        
        console.log('Panel created successfully');

        // Set Webview content
        setupWebview(currentPanel, context, editor.document);

        // Handle panel close event
        currentPanel.onDidDispose(
          () => {
            console.log('Panel disposed');
            currentPanel = undefined;
          },
          null,
          context.subscriptions
        );
      } catch (error) {
        console.error('Error creating panel:', error);
        vscode.window.showErrorMessage('Failed to create YAML Preview panel: ' + error);
      }
    }
  });

  // Update preview when editor content changes
  vscode.workspace.onDidChangeTextDocument(event => {
    if (currentPanel && currentEditor && event.document === currentEditor.document) {
      console.log('Document changed, updating preview');
      updateWebview(currentPanel, event.document);
    }
  });

  // Handle editor switching
  vscode.window.onDidChangeActiveTextEditor(editor => {
    if (editor && (editor.document.languageId === 'yaml' || editor.document.fileName.endsWith('.yml'))) {
      console.log('Editor changed to YAML file');
      currentEditor = editor;
      if (currentPanel) {
        updateWebview(currentPanel, editor.document);
      }
    }
  });

  context.subscriptions.push(disposable);
}

// Initialize Webview
function setupWebview(panel: vscode.WebviewPanel, context: vscode.ExtensionContext, document: vscode.TextDocument) {
  // Get path to webview.js
  try {
    const scriptPath = panel.webview.asWebviewUri(
      vscode.Uri.file(path.join(context.extensionPath, 'out', 'webview.js'))
    );
    console.log('Script path:', scriptPath.toString());

    // Generate HTML
    panel.webview.html = getWebviewContent(panel.webview, scriptPath, document);
    console.log('Webview HTML has been set');

    // Register event handler to process messages from Webview
    panel.webview.onDidReceiveMessage(
      message => {
        handleWebviewMessage(panel, message);
      },
      undefined,
      context.subscriptions
    );
  } catch (error) {
    console.error('Error setting up webview:', error);
    vscode.window.showErrorMessage('Failed to setup YAML Preview: ' + error);
  }
}

// Update Webview content
// The URI travels with the content so that edits made in the webview are
// written back to the document they were made against.
function updateWebview(panel: vscode.WebviewPanel, document: vscode.TextDocument) {
  console.log('Posting message to update webview content');
  panel.webview.postMessage({
    command: 'updateContent',
    content: document.getText(),
    uri: document.uri.toString()
  });
}

// Helper function to confirm message sending to Webview
function sendMessageToWebview(panel: vscode.WebviewPanel, message: any) {
  console.log('Sending message to webview:', message.command);
  panel.webview.postMessage(message);
  // Log to check if message was delivered
  console.log('Message posted to webview');
}

// Function to get current workspace directory
function getWorkspaceDirectory(): string | undefined {
  // Check if there's at least one workspace folder
  if (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
    // Get path of the first workspace folder
    return vscode.workspace.workspaceFolders[0].uri.fsPath;
  }
  // If no workspace folder, use directory of the file being edited
  if (vscode.window.activeTextEditor) {
    const activeFile = vscode.window.activeTextEditor.document.uri;
    return path.dirname(activeFile.fsPath);
  }
  // Return undefined if neither can be obtained
  return undefined;
}

// Function to generate filename with current date and time
function generateExportFilename(extension: string): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  
  return `${year}${month}${day}_${hours}${minutes}${seconds}_export.${extension}`;
}

let updateQueue: Promise<void> = Promise.resolve();

// Write an edit from the webview. The edit names the document it was made
// against and the text it was built from; it is applied only if that document
// still holds exactly that text, so it can never land on another file or undo
// a change made in the meantime.
async function applyYamlUpdate(panel: vscode.WebviewPanel, message: any): Promise<void> {
  const fail = (error: string) => {
    vscode.window.showErrorMessage('Failed to update YAML: ' + error);
    sendMessageToWebview(panel, { command: 'saveComplete', success: false, error });
  };

  if (typeof message.content !== 'string' || typeof message.base !== 'string' || typeof message.uri !== 'string') {
    fail('invalid update message.');
    return;
  }
  const document = vscode.workspace.textDocuments.find(d => d.uri.toString() === message.uri);
  if (!document || document.isClosed) {
    fail('the edited document is no longer open.');
    return;
  }
  if (document.getText() !== message.base) {
    fail('the file changed before the edit could be saved. The edit was not applied; please try again.');
    return;
  }

  try {
    const fullRange = new vscode.Range(
      new vscode.Position(0, 0),
      document.lineAt(document.lineCount - 1).range.end
    );
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, fullRange, message.content);
    if (!(await vscode.workspace.applyEdit(edit))) {
      throw new Error('Edit was rejected');
    }
    if (!(await document.save())) {
      throw new Error('Save failed');
    }
    sendMessageToWebview(panel, { command: 'saveComplete', success: true });
  } catch (err) {
    console.error('Failed to update YAML:', err);
    fail(String(err));
  }
}

// Event handler to process messages from Webview
async function handleWebviewMessage(panel: vscode.WebviewPanel, message: any) {
  console.log('Received message from webview:', message.command);
  switch (message.command) {
    case 'ready':
      // Webview ready notification only
      console.log('Webview ready notification received');
      break;
    
    case 'updateYaml':
      // Apply edits one at a time, in the order the webview sent them.
      updateQueue = updateQueue
        .then(() => applyYamlUpdate(panel, message))
        .catch(err => console.error('Failed to update YAML:', err));
      await updateQueue;
      break;

    case 'exportAs': {
      const format = message.format as string;
      try {
        if (message.content === undefined || message.content === null) {
          throw new Error('No data to export');
        }
        const exported = buildExport(format, message.content);
        await saveExport(panel, format, exported.extension, exported.data);
      } catch (err) {
        console.error(`Exception during ${format} export:`, err);
        vscode.window.showErrorMessage(`Failed to export ${format}: ${String(err)}`);
        sendMessageToWebview(panel, {
          command: 'exportComplete',
          success: false,
          error: `Export error: ${String(err)}`,
          format
        });
      }
      break;
    }
    case 'error':
      // Webview error notification
      console.error('Error in webview:', message.message);
      vscode.window.showErrorMessage('YAML Preview error: ' + message.message);
      break;
  }
}

// Convert JSON to XML
function convertToXml(jsonData: any): string {
  try {
    const options = {
      compact: true,
      ignoreComment: true,
      spaces: 2
    };
    return convert.js2xml({ root: jsonData }, options);
  } catch (err) {
    console.error('Error converting to XML:', err);
    throw new Error('Failed to convert to XML: ' + String(err));
  }
}

// Convert JSON to Markdown
function convertToMarkdown(jsonData: any): string {
  try {
    let markdown = '# YAML Data Export\n\n';
    
    // Format JSON and add
    markdown += '```json\n';
    markdown += JSON.stringify(jsonData, null, 2);
    markdown += '\n```\n\n';
    
    // Add data structure as table format (simplified implementation)
    if (typeof jsonData === 'object' && jsonData !== null) {
      markdown += '## Data Structure\n\n';
      
      if (Array.isArray(jsonData)) {
        markdown += '### Array Items\n\n';
        
        // If array, show first 10 items as sample
        const sample = jsonData.slice(0, 10);
        if (sample.length > 0 && typeof sample[0] === 'object') {
          // If object array, show properties in table
          const keys = Object.keys(sample[0]);
          markdown += '| ' + keys.join(' | ') + ' |\n';
          markdown += '| ' + keys.map(() => '---').join(' | ') + ' |\n';
          
          sample.forEach(item => {
            markdown += '| ' + keys.map(key => String(item[key] || '')).join(' | ') + ' |\n';
          });
        } else {
          // If primitive array, show simple list
          sample.forEach(item => {
            markdown += `- ${String(item)}\n`;
          });
        }
        
        if (jsonData.length > 10) {
          markdown += '\n*... and more items*\n';
        }
      } else {
        markdown += '### Object Properties\n\n';
        
        // If object, show key and value in table
        markdown += '| Key | Value |\n';
        markdown += '| --- | ----- |\n';
        
        Object.entries(jsonData).forEach(([key, value]) => {
          let valueStr: string;
          
          if (typeof value === 'object' && value !== null) {
            valueStr = Array.isArray(value) 
              ? `Array(${(value as any[]).length})` 
              : `Object(${Object.keys(value).length} properties)`;
          } else {
            valueStr = String(value);
          }
          
          markdown += `| ${key} | ${valueStr} |\n`;
        });
      }
    }
    
    return markdown;
  } catch (err) {
    console.error('Error converting to Markdown:', err);
    throw new Error('Failed to convert to Markdown: ' + String(err));
  }
}

// Convert JSON to HTML
function convertToHtml(jsonData: any): string {
  try {
    // Custom HTML generation
    let html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>YAML Data Export</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
      line-height: 1.6;
      color: #333;
      max-width: 1200px;
      margin: 0 auto;
      padding: 20px;
      background-color: white;
    }
    .yaml-data {
      margin-bottom: 20px;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 20px 0;
    }
    th, td {
      border: 1px solid #ddd;
      padding: 8px 12px;
      text-align: left;
    }
    th {
      background-color: #f2f2f2;
      font-weight: bold;
    }
    .key-cell {
      background-color: #f9f9f9;
      font-weight: 500;
    }
    .nested-table {
      margin-left: 20px;
      margin-top: 5px;
      margin-bottom: 5px;
    }
    .array-item {
      margin: 5px 0;
      padding: 5px;
      border-bottom: 1px solid #eee;
    }
    .container-type {
      color: #666;
      font-size: 12px;
      margin-left: 5px;
    }
    .null-value {
      color: #999;
      font-style: italic;
    }
  </style>
</head>
<body>
  <div class="yaml-data">
    ${renderObjectAsHtmlTable(jsonData)}
  </div>
</body>
</html>`;

    return html;
  } catch (err) {
    console.error('Error converting to HTML:', err);
    throw new Error('Failed to convert to HTML: ' + String(err));
  }
}

// Render object as HTML table recursively
function renderObjectAsHtmlTable(data: any, level: number = 0): string {
  if (data === null || data === undefined) {
    return '<span class="null-value">null</span>';
  }

  // If primitive value, simply text display
  if (typeof data !== 'object') {
    if (typeof data === 'string') {
      return escapeHtml(data);
    }
    return String(data);
  }

  // If array, show ordered list
  if (Array.isArray(data)) {
    let html = '<div class="array-container">';
    
    // Check array content (complex structure or not)
    const hasComplexItems = data.some(item => typeof item === 'object' && item !== null);
    
    if (hasComplexItems) {
      // If complex structure, show table format
      html += '<table class="array-table">';
      html += '<thead><tr><th>Index</th><th>Value</th></tr></thead>';
      html += '<tbody>';
      
      data.forEach((item, index) => {
        html += `<tr>
          <td class="key-cell">${index}</td>
          <td>${renderObjectAsHtmlTable(item, level + 1)}</td>
        </tr>`;
      });
      
      html += '</tbody></table>';
    } else {
      // Simple value array, show list format
      html += '<ol class="simple-array">';
      data.forEach(item => {
        html += `<li class="array-item">${typeof item === 'string' ? escapeHtml(item) : String(item)}</li>`;
      });
      html += '</ol>';
    }
    
    html += '</div>';
    return html;
  }

  // If object, show table format
  let html = `<table class="object-table${level > 0 ? ' nested-table' : ''}">`;
  
  // Show key and value as table row
  Object.entries(data).forEach(([key, value]) => {
    const isObject = typeof value === 'object' && value !== null;
    const isArray = Array.isArray(value);
    
    html += '<tr>';
    html += `<td class="key-cell">${escapeHtml(key)}${isObject ? 
      `<span class="container-type">${isArray ? `[${(value as any[]).length}]` : '{...}'}</span>` : ''}</td>`;
    html += `<td>${renderObjectAsHtmlTable(value, level + 1)}</td>`;
    html += '</tr>';
  });
  
  html += '</table>';
  return html;
}

// HTML special characters escaping function
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function buildExport(format: string, content: unknown): { extension: string; data: string | Buffer } {
  switch (format) {
    case 'json':
      return { extension: 'json', data: JSON.stringify(content, null, 2) };
    case 'xml':
      return { extension: 'xml', data: convertToXml(content) };
    case 'markdown':
      return { extension: 'md', data: convertToMarkdown(content) };
    case 'html':
      return { extension: 'html', data: convertToHtml(content) };
    case 'png': {
      // The webview renders the preview itself and sends it as a data URL.
      const match = /^data:image\/png;base64,(.+)$/.exec(String(content));
      if (!match) {
        throw new Error('Invalid PNG data');
      }
      return { extension: 'png', data: Buffer.from(match[1], 'base64') };
    }
    default:
      throw new Error(`Unsupported export format: ${format}`);
  }
}

async function saveExport(panel: vscode.WebviewPanel, format: string, extension: string, data: string | Buffer) {
  const defaultUri = vscode.Uri.file(
    path.join(getWorkspaceDirectory() ?? os.homedir(), generateExportFilename(extension))
  );
  const label = format.toUpperCase();
  const fileUri = await vscode.window.showSaveDialog({
    defaultUri,
    filters: { [`${label} Files`]: [extension] },
    title: `Export as ${label}`,
    saveLabel: `Export as ${label}`
  });

  if (!fileUri) {
    sendMessageToWebview(panel, {
      command: 'exportComplete',
      success: false,
      error: 'Export cancelled by user',
      format
    });
    return;
  }

  await vscode.workspace.fs.writeFile(fileUri, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
  vscode.window.showInformationMessage(`${label} file exported successfully: ${fileUri.fsPath}`);
  sendMessageToWebview(panel, {
    command: 'exportComplete',
    success: true,
    filePath: fileUri.fsPath,
    format
  });
}

// Generate HTML to display in Webview
function getWebviewContent(webview: vscode.Webview, scriptUri: vscode.Uri, document: vscode.TextDocument) {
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

// This method is called when the extension is deactivated
export function deactivate() {} 