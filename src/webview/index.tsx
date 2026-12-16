import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { YamlPreview } from './components/YamlPreview';
import { ThemeProvider } from './utils/themeContext';
import './utils/themeStyles.css';
import './styles/preview.css';
import './styles/table.css';

// グローバルオブジェクトのポリフィル - より堅牢な実装
if (typeof globalThis.process === 'undefined') {
  (globalThis as any).process = { 
    env: {}, 
    browser: true,
    // 最小限のNode.js processポリフィル
    nextTick: (cb: Function, ...args: any[]) => {
      setTimeout(() => cb(...args), 0);
    }
  };
}

// グローバルに定義されている初期データを取得
declare global {
  interface Window {
    initialData: {
      yamlContent: string;
      documentUri: string;
    };
    acquireVsCodeApi: () => {
      postMessage: (message: any) => void;
      getState: () => any;
      setState: (state: any) => void;
    };
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeApp);
} else {
  initializeApp();
}

// アプリケーション初期化関数
function initializeApp() {
  // エラーハンドリングを強化
  try {
    // 必要なオブジェクトがない場合は早期リターン
    if (typeof window.initialData === 'undefined') {
      console.error('initialData is not defined');
      document.getElementById('root')!.innerHTML = '<div class="error-message">初期データがロードできませんでした</div>';
      return;
    }

    if (typeof window.acquireVsCodeApi !== 'function') {
      console.error('acquireVsCodeApi is not available');
      document.getElementById('root')!.innerHTML = '<div class="error-message">VSCode APIにアクセスできません</div>';
      return;
    }

    try {
      // VSCode APIへのアクセス
      const vscode = window.acquireVsCodeApi();

      // acquireVsCodeApi() may only be called once, so error reporting lives here.
      window.addEventListener('error', event => {
        vscode.postMessage({ command: 'error', message: String(event.message) });
      });

      // rootエレメントの存在確認
      const rootElement = document.getElementById('root');
      if (!rootElement) {
        console.error('Root element not found');
        return;
      }

      
      // Reactコンポーネントのレンダリング
      ReactDOM.render(
        <React.StrictMode>
          <ThemeProvider>
          <YamlPreview
            initialContent={window.initialData.yamlContent}
            initialUri={window.initialData.documentUri}
            vscodeApi={vscode}
          />
          </ThemeProvider>
        </React.StrictMode>,
        rootElement
      );

    } catch (error) {
      console.error('Error initializing webview:', error);
      document.getElementById('root')!.innerHTML = `<div class="error-message">初期化エラー: ${error}</div>`;
    }
  } catch (outerError) {
    console.error('Critical error during initialization:', outerError);
    try {
      document.getElementById('root')!.innerHTML = `
        <div class="error-message">
          <h3>重大なエラーが発生しました</h3>
          <p>${outerError}</p>
          <p>詳細はコンソールログを確認してください</p>
        </div>
      `;
    } catch (e) {
      // 最終手段として、bodyに直接エラーを書き込む
      document.body.innerHTML = `<div style="color:red; padding: 20px;">Critical error: ${outerError}</div>`;
    }
  }
} 