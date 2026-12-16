import * as vscode from 'vscode';
import * as path from 'path';
import { handleWebviewMessage } from './messages';
import { getWebviewContent } from './webviewHtml';

let currentPanel: vscode.WebviewPanel | undefined;
let currentEditor: vscode.TextEditor | undefined;

function isYamlDocument(document: vscode.TextDocument): boolean {
  return document.languageId === 'yaml' || document.fileName.endsWith('.yml');
}

// The URI travels with the content so that edits made in the webview are
// written back to the document they were made against.
function updateWebview(panel: vscode.WebviewPanel, document: vscode.TextDocument) {
  panel.webview.postMessage({
    command: 'updateContent',
    content: document.getText(),
    uri: document.uri.toString()
  });
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand('yaml-preview-ui.showPreview', () => showPreview(context)),

    vscode.workspace.onDidChangeTextDocument(event => {
      if (currentPanel && currentEditor && event.document === currentEditor.document) {
        updateWebview(currentPanel, event.document);
      }
    }),

    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (editor && isYamlDocument(editor.document)) {
        currentEditor = editor;
        if (currentPanel) {
          updateWebview(currentPanel, editor.document);
        }
      }
    })
  );
}

function showPreview(context: vscode.ExtensionContext) {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showErrorMessage('No active editor found');
    return;
  }
  if (!isYamlDocument(editor.document)) {
    vscode.window.showErrorMessage('Active editor does not contain YAML content');
    return;
  }

  currentEditor = editor;

  if (currentPanel) {
    currentPanel.reveal(vscode.ViewColumn.Beside);
    updateWebview(currentPanel, editor.document);
    return;
  }

  try {
    currentPanel = createPanel(context, editor.document);
  } catch (error) {
    console.error('Error creating panel:', error);
    vscode.window.showErrorMessage('Failed to create YAML Preview panel: ' + error);
  }
}

function createPanel(context: vscode.ExtensionContext, document: vscode.TextDocument): vscode.WebviewPanel {
  const panel = vscode.window.createWebviewPanel(
    'yamlPreview',
    'YAML Preview',
    vscode.ViewColumn.Beside,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [
        vscode.Uri.file(path.join(context.extensionPath, 'out')),
        vscode.Uri.file(context.extensionPath)
      ]
    }
  );

  const scriptUri = panel.webview.asWebviewUri(
    vscode.Uri.file(path.join(context.extensionPath, 'out', 'webview.js'))
  );
  panel.webview.html = getWebviewContent(panel.webview, scriptUri, document);

  const panelDisposables: vscode.Disposable[] = [];
  panel.webview.onDidReceiveMessage(
    message => handleWebviewMessage(panel, message),
    undefined,
    panelDisposables
  );
  panel.onDidDispose(
    () => {
      currentPanel = undefined;
      panelDisposables.forEach(d => d.dispose());
    },
    undefined,
    panelDisposables
  );

  return panel;
}

export function deactivate() {}
