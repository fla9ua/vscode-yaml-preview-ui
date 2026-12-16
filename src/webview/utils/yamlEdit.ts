import { Document, isAlias, isMap, isPair, isScalar, isSeq, parseDocument, Scalar, visit } from 'yaml';

// Parse YAML for display. Uses the same library and schema as the editing
// helpers below, so every path shown in the table can be found again when the
// user edits it (js-yaml, for example, turns `2024-01-01:` keys into Dates).
export function parseYamlForDisplay(yamlText: string): unknown {
  const doc = parseDocument(yamlText, { merge: true });
  if (doc.errors.length > 0) {
    throw doc.errors[0];
  }
  return doc.toJS();
}

function keyText(key: unknown): string {
  return String(isScalar(key) ? key.value : key);
}

// Paths from the table are stringified keys/indices; map them back to the
// document's real key nodes so non-string keys (e.g. `1: foo`) still match.
function toNodePath(doc: Document, path: string[]): unknown[] {
  const nodePath: unknown[] = [];
  let node: unknown = doc.contents;
  path.forEach((segment, depth) => {
    const where = path.slice(0, depth).join('.') || '(root)';
    if (isAlias(node)) {
      throw new Error(`${where} is an alias of &${node.source}; edit the anchored value instead`);
    }
    if (isMap(node)) {
      const pair = node.items.find(p => keyText(p.key) === segment);
      if (!pair) {
        if (node.items.some(p => keyText(p.key) === '<<')) {
          throw new Error(`${path.join('.')} comes from a << merge; edit the merged mapping instead`);
        }
        throw new Error(`Path not found: ${path.join('.')}`);
      }
      nodePath.push(pair.key);
      node = pair.value;
    } else if (isSeq(node)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= node.items.length) {
        throw new Error(`Path not found: ${path.join('.')}`);
      }
      nodePath.push(index);
      node = node.items[index];
    } else {
      throw new Error(`Path not found: ${path.join('.')}`);
    }
  });
  if (isAlias(node)) {
    throw new Error(`${path.join('.')} is an alias of &${node.source}; edit the anchored value instead`);
  }
  return nodePath;
}

function load(yamlText: string): Document {
  const doc = parseDocument(yamlText);
  if (doc.errors.length > 0) {
    throw doc.errors[0];
  }
  return doc;
}

// Whether block sequences under a key are indented (`key:\n  - x`) or not
// (`key:\n- x`), judged from the first one in the document.
function detectIndentSeq(doc: Document, text: string): boolean {
  const column = (offset: number) => offset - (text.lastIndexOf('\n', offset - 1) + 1);
  let indented = true;
  visit(doc, {
    Pair(_, pair) {
      const { key, value } = pair as { key: any; value: any };
      if (isSeq(value) && !value.flow && key?.range && value.range) {
        indented = column(value.range[0]) > column(key.range[0]);
        return visit.BREAK;
      }
      return undefined;
    }
  });
  return indented;
}

// Fallback when a minimal patch is not possible: re-serialize the whole
// document, keeping as much of the source style as yaml allows.
function dump(doc: Document, text: string): string {
  return doc.toString({
    lineWidth: 0,
    indentSeq: detectIndentSeq(doc, text),
    flowCollectionPadding: false
  });
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a as object);
    const kb = Object.keys(b as object);
    return ka.length === kb.length && ka.every(k => sameValue((a as any)[k], (b as any)[k]));
  }
  return false;
}

// Render a scalar as it would appear inline, keeping the original quote style
// where it is still valid. Returns null for values that need several lines.
function renderScalar(value: unknown, original: Scalar): string | null {
  const node = new Scalar(value);
  if (typeof value === 'string' && (original.type === Scalar.QUOTE_DOUBLE || original.type === Scalar.QUOTE_SINGLE)) {
    node.type = original.type;
  }
  const doc = new Document();
  doc.contents = node;
  const out = doc.toString({ lineWidth: 0 }).replace(/\n$/, '');
  return out.includes('\n') ? null : out;
}

// Replace only the source text of one scalar node. The result is used only if
// it parses to exactly what the edited document holds; otherwise null.
function patchScalar(text: string, original: unknown, value: unknown, expected: unknown): string | null {
  if (!isScalar(original) || !original.range) {
    return null;
  }
  const rendered = renderScalar(value, original);
  if (rendered === null) {
    return null;
  }
  const [start, end] = original.range;
  let replacement = rendered;
  if (start === end) {
    // Empty value (`key:`): keep a space after the colon and before a comment.
    if (text[start - 1] === ':') {
      replacement = ' ' + replacement;
    }
    if (text[start] !== undefined && text[start] !== '\n' && text[start] !== '\r') {
      replacement = replacement + ' ';
    }
  } else if (text.slice(start, end).endsWith('\n')) {
    // Block scalars own their trailing line break.
    replacement += '\n';
  }
  const patched = text.slice(0, start) + replacement + text.slice(end);
  const check = parseDocument(patched);
  if (check.errors.length > 0 || !sameValue(check.toJS(), expected)) {
    return null;
  }
  return patched;
}

export function setYamlValue(yamlText: string, path: string[], value: unknown): string {
  const doc = load(yamlText);
  const nodePath = toNodePath(doc, path);
  const original = doc.getIn(nodePath, true);
  doc.setIn(nodePath, value);
  return patchScalar(yamlText, original, value, doc.toJS()) ?? dump(doc, yamlText);
}

export function renameYamlKey(yamlText: string, parentPath: string[], oldKey: string, newKey: string): string {
  const doc = load(yamlText);
  const parent = parentPath.length === 0 ? doc.contents : doc.getIn(toNodePath(doc, parentPath), true);
  if (!isMap(parent)) {
    throw new Error(`Not a mapping: ${parentPath.join('.')}`);
  }
  if (parent.items.some(p => keyText(p.key) === newKey)) {
    throw new Error(`Key already exists: ${newKey}`);
  }
  const pair = parent.items.find(p => isPair(p) && keyText(p.key) === oldKey);
  if (!pair) {
    throw new Error(`Key not found: ${oldKey}`);
  }
  if (!isScalar(pair.key)) {
    pair.key = doc.createNode(newKey);
    return dump(doc, yamlText);
  }
  // Keep the key's type: renaming `1:` to `2` gives the integer key 2.
  const originalKey = pair.key;
  const newValue = parseEditedScalar(newKey, originalKey.value);
  const keyClone = originalKey.clone() as Scalar;
  pair.key = new Scalar(newValue);
  const expected = doc.toJS();
  return patchScalar(yamlText, keyClone, newValue, expected) ?? dump(doc, yamlText);
}

const NULL_TEXT = /^(~|null|Null|NULL)?$/;

// Interpret edited text the way YAML would, but never turn a string into
// another type, and only accept a single plain or quoted scalar: anything with
// a comment, anchor, tag or collection is kept as the literal text.
export function parseEditedScalar(text: string, original: unknown): unknown {
  if (typeof original === 'string') {
    return text;
  }
  const doc = parseDocument(text);
  const node = doc.contents;
  if (doc.errors.length > 0 || doc.comment || doc.commentBefore) {
    return text;
  }
  if (node === null) {
    return text.trim() === '' ? null : text;
  }
  if (!isScalar(node) || node.anchor || node.tag || node.comment || node.commentBefore) {
    return text;
  }
  const value = node.value;
  if (value === null && !NULL_TEXT.test(text.trim())) {
    return text;
  }
  return value;
}
