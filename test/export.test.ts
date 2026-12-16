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

  it('writes a single root for a top-level sequence, with items as <item>', () => {
    expect(buildExport('xml', [1, { a: 'x' }, null]).data).toBe(
      '<root>\n  <item>1</item>\n  <item>\n    <a>x</a>\n  </item>\n  <item/>\n</root>'
    );
  });

  it('puts keys that are not XML names in a key attribute and escapes text', () => {
    const xml = buildExport('xml', {
      labels: { 'app.kubernetes.io/name': 'web', '1': 'one', 'a b': '<&>', _text: 't' }
    }).data as string;
    expect(xml).toContain('<item key="app.kubernetes.io/name">web</item>');
    expect(xml).toContain('<item key="1">one</item>');
    expect(xml).toContain('<item key="a b">&lt;&amp;&gt;</item>');
    expect(xml).toContain('<_text>t</_text>');
  });

  it('drops characters XML cannot hold', () => {
    expect(buildExport('xml', { a: 'x\u0001y' }).data).toContain('<a>xy</a>');
  });

  it('exports Markdown with the JSON block and a property table', () => {
    const { extension, data: md } = buildExport('markdown', data);
    expect(extension).toBe('md');
    expect(md).toContain('```json\n' + JSON.stringify(data, null, 2) + '\n```');
    expect(md).toContain('| servers | Array(1) |');
  });

  it('handles null items in a top-level list and keeps 0 and false', () => {
    expect(() => buildExport('markdown', [null, { a: 1 }])).not.toThrow();
    const md = buildExport('markdown', [{ a: 0, b: false }, { a: 1, c: 'x' }]).data as string;
    expect(md).toContain('| a | b | c |');
    expect(md).toContain('| 0 | false |  |');
    expect(md).toContain('| 1 |  | x |');
  });

  it('escapes pipes and line breaks in Markdown cells', () => {
    expect(buildExport('markdown', { k: 'a|b\nc' }).data).toContain('| k | a\\|b<br>c |');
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
