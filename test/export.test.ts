import { describe, expect, it } from 'vitest';
import { buildExport, generateExportFilename } from '../src/export';

const data = { name: 'app', servers: [{ host: 'a', port: 80 }], tags: ['web', 'api'], empty: null };

describe('buildExport', () => {
  it('exports JSON as pretty-printed text', () => {
    expect(buildExport('json', data)).toEqual({ extension: 'json', data: JSON.stringify(data, null, 2) });
  });

  it('exports XML under a root element', () => {
    const { extension, data: xml } = buildExport('xml', { name: 'app' });
    expect(extension).toBe('xml');
    expect(xml).toBe('<root>\n  <name>app</name>\n</root>');
  });

  it('exports Markdown with the JSON block and a property table', () => {
    const { extension, data: md } = buildExport('markdown', data);
    expect(extension).toBe('md');
    expect(md).toContain('```json\n' + JSON.stringify(data, null, 2) + '\n```');
    expect(md).toContain('| servers | Array(1) |');
  });

  it('exports HTML with keys and values escaped', () => {
    const { extension, data: html } = buildExport('html', { '<k>': '</td><script>x</script>' });
    expect(extension).toBe('html');
    expect(html).toContain('&lt;k&gt;');
    expect(html).toContain('&lt;/td&gt;&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('decodes a PNG data URL into bytes', () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    const result = buildExport('png', `data:image/png;base64,${bytes.toString('base64')}`);
    expect(result.extension).toBe('png');
    expect(Buffer.compare(result.data as Buffer, bytes)).toBe(0);
  });

  it('rejects PNG content that is not a PNG data URL', () => {
    expect(() => buildExport('png', 'data:text/html;base64,PGI+')).toThrow('Invalid PNG data');
    expect(() => buildExport('png', { not: 'a url' })).toThrow('Invalid PNG data');
  });

  it('rejects formats that were removed or never existed', () => {
    expect(() => buildExport('pdf', data)).toThrow('Unsupported export format: pdf');
    expect(() => buildExport('csv', data)).toThrow('Unsupported export format: csv');
  });
});

describe('generateExportFilename', () => {
  it('stamps the local date and time with zero padding', () => {
    expect(generateExportFilename('png', new Date(2026, 0, 2, 3, 4, 5))).toBe('20260102_030405_export.png');
  });
});
