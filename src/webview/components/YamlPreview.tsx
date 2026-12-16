import * as React from 'react';
import { useState, useEffect, useRef } from 'react';
import { toPng } from 'html-to-image';
import { TableView } from './TableView';
import { YamlDetector, YamlFormat } from '../../utils/yaml-detector';
import { parseYamlForDisplay } from '../utils/yamlEdit';

// Property type definition
interface YamlPreviewProps {
  initialContent: string;
  initialUri: string;
  vscodeApi: {
    postMessage: (message: any) => void;
    getState: () => any;
    setState: (state: any) => void;
  };
}

// Export format definition
type ExportFormat = 'json' | 'xml' | 'markdown' | 'html' | 'png';

// Component wrapped with theme
const YamlPreviewInner: React.FC<YamlPreviewProps> = ({ initialContent, initialUri, vscodeApi }) => {
  // YAML content state
  const [yamlContent, setYamlContent] = useState<string>(initialContent);
  // URI of the document being previewed; edits are written back to it
  const [documentUri, setDocumentUri] = useState<string>(initialUri);
  // Parsed JSON data
  const [jsonData, setJsonData] = useState<any>(null);
  // Error message
  const [error, setError] = useState<string | null>(null);
  // Detected YAML format
  const [yamlFormat, setYamlFormat] = useState<YamlFormat>(YamlFormat.Generic);
  // Communication status tracking
  const [communicationStatus, setCommunicationStatus] = useState<string | null>(null);
  // Ref to hold last processed YAML content
  const lastContentRef = useRef<string>(initialContent);
  // Export menu display state
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);

  // Convert YAML to JSON
  const parseYaml = (content: string) => {
    try {
      // Make sure this code runs in browser environment
      let data = null;
      try {
        data = parseYamlForDisplay(content);
      } catch (loadErr) {
        console.error('YAML load error:', loadErr);
        throw loadErr;
      }
      
      setJsonData(data);
      // Detect YAML format
      if (data && typeof data === 'object') {
        const format = YamlDetector.detectFormat(data);
        setYamlFormat(format);
      }
      setError(null);
      return data;
    } catch (err) {
      console.error('YAML parsing error:', err);
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Unknown error parsing YAML');
      }
      return null;
    }
  };

  // Process initial content
  useEffect(() => {
    parseYaml(initialContent);
    lastContentRef.current = initialContent;
  }, [initialContent]);

  // Set up VSCode API message handling
  useEffect(() => {
    const handleVSCodeMessage = (event: MessageEvent) => {
      const message = event.data;
      
      if (message.command === 'updateContent') {
        if (typeof message.uri === 'string') {
          setDocumentUri(message.uri);
        }
        if (message.content && message.content !== lastContentRef.current) {
          setYamlContent(message.content);
          parseYaml(message.content);
          lastContentRef.current = message.content;
        }
      } else if (message.command === 'saveComplete') {
        // Process save complete notification
        if (message.success) {
          setCommunicationStatus('Saved successfully');
          setTimeout(() => setCommunicationStatus(null), 2000);
        } else {
          setCommunicationStatus(`Error: ${message.error || 'Failed to save'}`);
          setTimeout(() => setCommunicationStatus(null), 5000);
        }
      } else if (message.command === 'exportComplete') {
        // Process export complete notification
        if (message.success) {
          setCommunicationStatus(`Exported ${message.format?.toUpperCase() || 'file'} successfully`);
          setTimeout(() => setCommunicationStatus(null), 2000);
        } else {
          setCommunicationStatus(`Error: ${message.error || 'Export failed'}`);
          setTimeout(() => setCommunicationStatus(null), 5000);
        }
      }
    };

    // Check for VS Code Webview API initialization
    if (window.addEventListener) {
      // Listen for messages from VS Code Webview API
      window.addEventListener('message', handleVSCodeMessage);

      // Send initialization complete message
      vscodeApi.postMessage({ command: 'ready' });
    } else {
      console.error('Window event listener is not available');
    }

    return () => {
      window.removeEventListener('message', handleVSCodeMessage);
    };
  }, [vscodeApi]);

  // Close export menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Element;
      if (showExportMenu && !target.closest('.export-menu-container')) {
        setShowExportMenu(false);
      }
    };

    document.addEventListener('click', handleClickOutside);
    
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, [showExportMenu]);

  const postExport = (format: ExportFormat, content: unknown) => {
    vscodeApi.postMessage({ command: 'exportAs', format, content });
    setCommunicationStatus(`Exporting as ${format.toUpperCase()}...`);
  };

  // Export in specified format
  const exportAs = async (format: ExportFormat) => {
    setShowExportMenu(false);

    if (!jsonData) {
      setCommunicationStatus('Error: No valid data to export');
      setTimeout(() => setCommunicationStatus(null), 3000);
      return;
    }

    if (format !== 'png') {
      postExport(format, jsonData);
      return;
    }

    const target = document.querySelector<HTMLElement>('.content-view');
    if (!target) {
      setCommunicationStatus('Error: Nothing to capture');
      setTimeout(() => setCommunicationStatus(null), 3000);
      return;
    }
    // Tables wider than the panel scroll horizontally; let them overflow while
    // capturing and size the image to the content, so nothing is cut off.
    const scrollers = Array.from(target.querySelectorAll<HTMLElement>('.table-view'));
    const savedOverflow = scrollers.map(el => el.style.overflow);
    scrollers.forEach(el => { el.style.overflow = 'visible'; });
    try {
      const dataUrl = await toPng(target, {
        // The capture target itself is transparent; use the preview's own background.
        backgroundColor: getComputedStyle(target.closest('.yaml-preview-container') ?? target).backgroundColor,
        pixelRatio: 2,
        width: target.scrollWidth,
        height: target.scrollHeight
      });
      postExport(format, dataUrl);
    } catch (err) {
      console.error('Failed to render PNG:', err);
      setCommunicationStatus(`Error: Failed to render PNG: ${String(err)}`);
      setTimeout(() => setCommunicationStatus(null), 5000);
    } finally {
      scrollers.forEach((el, i) => { el.style.overflow = savedOverflow[i]; });
    }
  };

  // Toggle export menu
  const toggleExportMenu = () => {
    setShowExportMenu(!showExportMenu);
  };

  return (
    <div className="yaml-preview-container">
      
      {error && (
        <div className="error-message">
          <p>YAML parsing error:</p>
          <pre>{error}</pre>
        </div>
      )}
      
      {communicationStatus && (
        <div className={`communication-status ${communicationStatus.includes('Error') ? 'error' : 'success'}`}>
          {communicationStatus}
        </div>
      )}

      {/* Editing guide */}
      <div className="editing-guide">
        <span className="info-icon">ℹ️</span> Double-click on any key or value to edit
      </div>

      {/* YAML format information display */}
      {!error && jsonData && (
        <div className="yaml-format-info">
          <span className="yaml-format-icon">📄</span>
          <span className="yaml-format-name">
            {yamlFormat === YamlFormat.Generic ? 'Generic YAML' : yamlFormat}
          </span>
        </div>
      )}
      
      {/* Export button and menu */}
      <div className="action-buttons">
        <button 
          className="export-button" 
          onClick={toggleExportMenu}
          title="Export"
        >
          Export ▾
        </button>
        
        {showExportMenu && (
          <div className="export-menu">
            <div className="export-menu-item" onClick={() => exportAs('json')}>
              Save as JSON
            </div>
            <div className="export-menu-item" onClick={() => exportAs('markdown')}>
              Save as Markdown
            </div>
            <div className="export-menu-item" onClick={() => exportAs('xml')}>
              Save as XML
            </div>
            <div className="export-menu-item" onClick={() => exportAs('html')}>
              Save as HTML
            </div>
            <div className="export-menu-item" onClick={() => exportAs('png')}>
              Save as PNG
            </div>
          </div>
        )}
      </div>
      
      {/* JSON display or table display */}
      {!error && jsonData && (
        <div className="content-view">
          <TableView data={jsonData} vscodeApi={vscodeApi} yamlContent={yamlContent} documentUri={documentUri} />
        </div>
      )}
    </div>
  );
};

// Main component (wrapped with ThemeProvider)
export const YamlPreview: React.FC<YamlPreviewProps> = (props) => {
  return <YamlPreviewInner {...props} />;
}; 