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

// Characters XML 1.0 does not allow anywhere in a document.
const INVALID_XML_CHARS = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
// Element names written as-is. Anything else (spaces, `/`, a leading digit,
// a `:` that would read as a namespace prefix) goes in a key attribute.
const PLAIN_XML_NAME = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

function escapeXml(value: string, quote = false): string {
  const text = value
    .replace(INVALID_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return quote ? text.replace(/"/g, '&quot;') : text;
}

function xmlElement(name: string, attrs: string, value: unknown, indent: string): string {
  const open = `${indent}<${name}${attrs}`;
  if (value === null || value === undefined) {
    return `${open}/>`;
  }
  if (typeof value !== 'object') {
    return `${open}>${escapeXml(String(value))}</${name}>`;
  }
  const children = Array.isArray(value)
    ? value.map(item => xmlElement('item', '', item, indent + '  '))
    : Object.entries(value as Record<string, unknown>).map(([key, child]) =>
        PLAIN_XML_NAME.test(key)
          ? xmlElement(key, '', child, indent + '  ')
          : xmlElement('item', ` key="${escapeXml(key, true)}"`, child, indent + '  ')
      );
  if (children.length === 0) {
    return `${open}/>`;
  }
  return `${open}>\n${children.join('\n')}\n${indent}</${name}>`;
}

// Convert JSON to XML: a single <root>, sequences as <item> elements.
function convertToXml(jsonData: unknown): string {
  return xmlElement('root', '', jsonData, '');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Text for one Markdown table cell: pipes escaped, line breaks as <br>.
function markdownCell(value: unknown): string {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function summarize(value: unknown): string {
  if (Array.isArray(value)) {
    return `Array(${value.length})`;
  }
  if (isPlainObject(value)) {
    return `Object(${Object.keys(value).length} properties)`;
  }
  return markdownCell(value);
}

// Convert JSON to Markdown
function convertToMarkdown(jsonData: unknown): string {
  let markdown = '# YAML Data Export\n\n';

  markdown += '```json\n';
  markdown += JSON.stringify(jsonData, null, 2);
  markdown += '\n```\n\n';

  if (Array.isArray(jsonData)) {
    markdown += '## Data Structure\n\n### Array Items\n\n';
    // Show the first 10 items as a sample.
    const sample = jsonData.slice(0, 10);
    const objects = sample.filter(isPlainObject);
    if (objects.length > 0 && objects.length === sample.length) {
      // Columns are the union of the sampled objects' keys.
      const keys = Array.from(new Set(objects.flatMap(item => Object.keys(item))));
      markdown += '| ' + keys.map(markdownCell).join(' | ') + ' |\n';
      markdown += '| ' + keys.map(() => '---').join(' | ') + ' |\n';
      objects.forEach(item => {
        markdown += '| ' + keys.map(key => summarize(item[key])).join(' | ') + ' |\n';
      });
    } else {
      sample.forEach(item => {
        markdown += `- ${summarize(item)}\n`;
      });
    }
    if (jsonData.length > 10) {
      markdown += '\n*... and more items*\n';
    }
  } else if (isPlainObject(jsonData)) {
    markdown += '## Data Structure\n\n### Object Properties\n\n';
    markdown += '| Key | Value |\n';
    markdown += '| --- | ----- |\n';
    Object.entries(jsonData).forEach(([key, value]) => {
      markdown += `| ${markdownCell(key)} | ${summarize(value)} |\n`;
    });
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

