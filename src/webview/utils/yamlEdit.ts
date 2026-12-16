import { Document, isMap, isScalar, isSeq, parseDocument } from 'yaml';

// Paths from the table are stringified keys/indices; map them back to the
// document's real key nodes so non-string keys (e.g. `1: foo`) still match.
function toNodePath(doc: Document, path: string[]): unknown[] {
  const nodePath: unknown[] = [];
  let node: unknown = doc.contents;
  for (const segment of path) {
    if (isMap(node)) {
      const pair = node.items.find(p => String(isScalar(p.key) ? p.key.value : p.key) === segment);
      if (!pair) {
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

function dump(doc: Document): string {
  return doc.toString({ lineWidth: 0 });
}

export function setYamlValue(yamlText: string, path: string[], value: unknown): string {
  const doc = load(yamlText);
  doc.setIn(toNodePath(doc, path), value);
  return dump(doc);
}

export function renameYamlKey(yamlText: string, parentPath: string[], oldKey: string, newKey: string): string {
  const doc = load(yamlText);
  const parent = parentPath.length === 0 ? doc.contents : doc.getIn(toNodePath(doc, parentPath), true);
  if (!isMap(parent)) {
    throw new Error(`Not a mapping: ${parentPath.join('.')}`);
  }
  const keyText = (p: (typeof parent.items)[number]) => String(isScalar(p.key) ? p.key.value : p.key);
  if (parent.items.some(p => keyText(p) === newKey)) {
    throw new Error(`Key already exists: ${newKey}`);
  }
  const pair = parent.items.find(p => keyText(p) === oldKey);
  if (!pair) {
    throw new Error(`Key not found: ${oldKey}`);
  }
  if (isScalar(pair.key)) {
    pair.key.value = newKey;
  } else {
    pair.key = doc.createNode(newKey);
  }
  return dump(doc);
}

// Interpret edited text the way YAML would, but never turn a string into
// another type or swallow non-scalar input.
export function parseEditedScalar(text: string, original: unknown): unknown {
  if (typeof original === 'string') {
    return text;
  }
  const doc = parseDocument(text);
  if (doc.errors.length > 0) {
    return text;
  }
  const parsed = doc.toJS();
  return parsed !== null && typeof parsed === 'object' ? text : parsed;
}
