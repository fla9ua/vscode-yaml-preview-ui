import { describe, expect, it } from 'vitest';
import { parseEditedScalar, parseYamlForDisplay, renameYamlKey, setYamlValue } from '../src/webview/utils/yamlEdit';

const src = `# top comment
name: app # inline
version: "1.0"
servers:
  - host: a.example.com # first
    port: 80
  - host: b.example.com
    port: 443
1: numeric key
base: &b
  x: 1
long: ${'x'.repeat(120)}
`;

describe('setYamlValue', () => {
  it('changes only the edited value, keeping comments, quotes, anchors and long lines', () => {
    expect(setYamlValue(src, ['servers', '1', 'port'], 8443)).toBe(src.replace('port: 443', 'port: 8443'));
  });

  it('keeps spacing before inline comments', () => {
    expect(setYamlValue('a: 1   # c\n', ['a'], 2)).toBe('a: 2   # c\n');
  });

  it('leaves the rest of the file byte-for-byte unchanged', () => {
    const styled = 'a: 1\nitems:\n- x\ntags: [a, b]\n\n\nhex: 0x1F\nfolded: >-\n  aa\n  bb\nlit: |\n  l1\n  l2\nnext: 1\n';
    expect(setYamlValue(styled, ['a'], 5)).toBe(styled.replace('a: 1', 'a: 5'));
    expect(setYamlValue(styled, ['next'], 2)).toBe(styled.replace('next: 1', 'next: 2'));
    expect(setYamlValue(styled, ['lit'], 'one')).toBe(styled.replace('lit: |\n  l1\n  l2\n', 'lit: one\n'));
  });

  it('fills an empty value and keeps a following comment', () => {
    expect(setYamlValue('color:\nn: # c\n', ['color'], '#ff0000')).toBe('color: "#ff0000"\nn: # c\n');
    expect(setYamlValue('color:\nn: # c\n', ['n'], 3)).toBe('color:\nn: 3 # c\n');
  });

  it('keeps the quote style of the edited string', () => {
    expect(setYamlValue("a: 'x'\n", ['a'], 'y')).toBe("a: 'y'\n");
  });

  it('writes multi-line strings as valid YAML, keeping sequence indentation', () => {
    const out = setYamlValue('s: x\nitems:\n- a\n', ['s'], 'l1\nl2');
    expect(parseYamlForDisplay(out)).toEqual({ s: 'l1\nl2', items: ['a'] });
    expect(out).toContain('items:\n- a');
  });

  it('quotes a string with a comma inside a flow collection', () => {
    const out = setYamlValue('t: [a, b]\n', ['t', '0'], 'x, y');
    expect(parseYamlForDisplay(out)).toEqual({ t: ['x, y', 'b'] });
  });

  it('edits values under date-like keys', () => {
    expect(setYamlValue('2024-01-01:\n  note: a\n', ['2024-01-01', 'note'], 'b')).toBe('2024-01-01:\n  note: b\n');
  });

  it('edits a mapping whose key is not a string', () => {
    expect(setYamlValue(src, ['1'], 'changed')).toContain('1: changed');
  });

  it('quotes a string that would otherwise read as a number', () => {
    expect(setYamlValue(src, ['name'], '123')).toContain('name: "123" # inline');
  });

  it('rejects a path that does not exist instead of creating it', () => {
    expect(() => setYamlValue(src, ['nope', 'x'], 1)).toThrow('Path not found');
    expect(() => setYamlValue(src, ['servers', '5', 'port'], 1)).toThrow('Path not found');
  });

  it('rejects keys merged in with <<, which have no line of their own', () => {
    const merged = 'defaults: &d\n  timeout: 30\nprod:\n  <<: *d\n  replicas: 3\n';
    expect(() => setYamlValue(merged, ['prod', 'timeout'], 60)).toThrow('comes from a << merge');
  });

  it('explains that aliased values must be edited at the anchor', () => {
    const aliased = 'base: &b\n  x: 1\nc: *b\n';
    expect(() => setYamlValue(aliased, ['c', 'x'], 2)).toThrow('alias of &b');
    expect(setYamlValue(aliased, ['base', 'x'], 2)).toBe(aliased.replace('x: 1', 'x: 2'));
  });

  it('rejects invalid YAML rather than overwriting it', () => {
    expect(() => setYamlValue('a: [1, 2\n', ['a'], 1)).toThrow();
  });
});

describe('renameYamlKey', () => {
  it('renames a top-level key in place', () => {
    expect(renameYamlKey(src, [], 'name', 'title')).toBe(src.replace('name: app', 'title: app'));
  });

  it('renames a key inside a sequence item', () => {
    expect(renameYamlKey(src, ['servers', '0'], 'host', 'hostname')).toContain('- hostname: a.example.com # first');
  });

  it('keeps the type of a non-string key', () => {
    expect(renameYamlKey('1: a\n', [], '1', '2')).toBe('2: a\n');
    expect(parseYamlForDisplay(renameYamlKey('1: a\n', [], '1', 'x'))).toEqual({ x: 'a' });
  });

  it('refuses to rename onto an existing key', () => {
    expect(() => renameYamlKey(src, [], 'name', 'version')).toThrow('Key already exists');
  });

  it('refuses when the key or parent mapping is missing', () => {
    expect(() => renameYamlKey(src, [], 'missing', 'x')).toThrow('Key not found');
    expect(() => renameYamlKey(src, ['servers'], 'host', 'x')).toThrow('Not a mapping');
  });
});

describe('parseEditedScalar', () => {
  it.each([
    ['true', 1, true],
    ['42', null, 42],
    ['', 3, null],
    ['hello', 1, 'hello'],
  ])('reads %j over %j as %j', (text, original, expected) => {
    expect(parseEditedScalar(text, original)).toBe(expected);
  });

  it('keeps a string a string, even when it looks like a number or boolean', () => {
    expect(parseEditedScalar('42', 'str')).toBe('42');
    expect(parseEditedScalar('true', 'str')).toBe('true');
  });

  it('does not turn whitespace into 0', () => {
    expect(parseEditedScalar(' ', 3)).toBeNull();
  });

  it('keeps text with a # or YAML syntax as literal text', () => {
    expect(parseEditedScalar('#fff', null)).toBe('#fff');
    expect(parseEditedScalar('Issue #12', null)).toBe('Issue #12');
    expect(parseEditedScalar('#3', 3)).toBe('#3');
    expect(parseEditedScalar('&x 1', 3)).toBe('&x 1');
    expect(parseEditedScalar('!!str 1', 3)).toBe('!!str 1');
    expect(parseEditedScalar('---', 3)).toBe('---');
  });

  it('reads the YAML spellings of null and special floats', () => {
    expect(parseEditedScalar('~', 1)).toBeNull();
    expect(parseEditedScalar('null', 1)).toBeNull();
    expect(parseEditedScalar('.nan', 1)).toBeNaN();
    expect(parseEditedScalar('-.inf', 1)).toBe(-Infinity);
  });

  it('keeps text that would parse as a collection or is invalid YAML', () => {
    expect(parseEditedScalar('a: b', 1)).toBe('a: b');
    expect(parseEditedScalar('[x', 1)).toBe('[x');
  });
});

describe('parseYamlForDisplay', () => {
  it('keeps date-like keys and values as written', () => {
    expect(parseYamlForDisplay('2024-01-01: 2024-02-03\n')).toEqual({ '2024-01-01': '2024-02-03' });
  });

  it('expands aliases and << merges for display', () => {
    expect(parseYamlForDisplay('d: &d\n  t: 30\np:\n  <<: *d\n  r: 3\n')).toEqual({ d: { t: 30 }, p: { t: 30, r: 3 } });
  });
});
