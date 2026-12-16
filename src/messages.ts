import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import { buildExport, generateExportFilename } from './export';

export async function handleWebviewMessage(panel: vscode.WebviewPanel, message: any) {
  switch (message.command) {
    case 'updateYaml':
      // Apply edits one at a time, in the order the webview sent them.
      updateQueue = updateQueue
        .then(() => updateDocument(panel, message))
        .catch(err => console.error('Failed to update YAML:', err));
      await updateQueue;
      break;
    case 'exportAs':
      await exportData(panel, message.format, message.content);
      break;
    case 'error':
      console.error('Error in webview:', message.message);
      vscode.window.showErrorMessage('YAML Preview error: ' + message.message);
      break;
  }
}

let updateQueue: Promise<void> = Promise.resolve();

// Write an edit from the webview. The edit names the document it was made
// against and the text it was built from; it is applied only if that document
// still holds exactly that text, so it can never land on another file or undo
// a change made in the meantime.
async function updateDocument(panel: vscode.WebviewPanel, message: any): Promise<void> {
  const fail = (error: string) => {
    vscode.window.showErrorMessage('Failed to update YAML: ' + error);
    panel.webview.postMessage({ command: 'saveComplete', success: false, error });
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
    panel.webview.postMessage({ command: 'saveComplete', success: true });
  } catch (err) {
    console.error('Failed to update YAML:', err);
    fail(String(err));
  }
}

async function exportData(panel: vscode.WebviewPanel, format: string, content: unknown) {
  try {
    if (content === undefined || content === null) {
      throw new Error('No data to export');
    }
    const exported = buildExport(format, content);
    await saveExport(panel, format, exported.extension, exported.data);
  } catch (err) {
    console.error(`Exception during ${format} export:`, err);
    vscode.window.showErrorMessage(`Failed to export ${format}: ${String(err)}`);
    panel.webview.postMessage({
      command: 'exportComplete',
      success: false,
      error: `Export error: ${String(err)}`,
      format
    });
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
    panel.webview.postMessage({
      command: 'exportComplete',
      success: false,
      error: 'Export cancelled by user',
      format
    });
    return;
  }

  await vscode.workspace.fs.writeFile(fileUri, typeof data === 'string' ? Buffer.from(data, 'utf8') : data);
  vscode.window.showInformationMessage(`${label} file exported successfully: ${fileUri.fsPath}`);
  panel.webview.postMessage({
    command: 'exportComplete',
    success: true,
    filePath: fileUri.fsPath,
    format
  });
}

function getWorkspaceDirectory(): string | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (folders && folders.length > 0) {
    return folders[0].uri.fsPath;
  }
  const activeEditor = vscode.window.activeTextEditor;
  return activeEditor ? path.dirname(activeEditor.document.uri.fsPath) : undefined;
}
