import { describe, expect, it } from 'vitest';
import { parseEditedScalar, renameYamlKey, setYamlValue } from '../src/webview/utils/yamlEdit';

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

  it('normalizes spacing before inline comments but keeps the comment', () => {
    expect(setYamlValue('a: 1   # c\n', ['a'], 2)).toBe('a: 2 # c\n');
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
    expect(() => setYamlValue(merged, ['prod', 'timeout'], 60)).toThrow('Path not found');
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

  it('keeps text that would parse as a collection or is invalid YAML', () => {
    expect(parseEditedScalar('a: b', 1)).toBe('a: b');
    expect(parseEditedScalar('[x', 1)).toBe('[x');
  });
});
