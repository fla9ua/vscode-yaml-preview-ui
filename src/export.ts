import * as convert from 'xml-js';

export function buildExport(format: string, content: unknown): { extension: string; data: string | Buffer } {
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

export function generateExportFilename(extension: string, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${date}_${time}_export.${extension}`;
}

// Convert JSON to XML
function convertToXml(jsonData: any): string {
  const options = {
    compact: true,
    ignoreComment: true,
    spaces: 2
  };
  return convert.js2xml({ root: jsonData }, options);
}

// Convert JSON to Markdown
function convertToMarkdown(jsonData: any): string {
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
}

// Convert JSON to HTML
function convertToHtml(jsonData: any): string {
  return `<!DOCTYPE html>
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

