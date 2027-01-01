import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JSON_DOC_SECTIONS } from '../data/packDocsData';

test('packDocsData documents every property defined in public/schemas/lingoclub-pack.schema.json', () => {
  const schemaPath = path.join(process.cwd(), 'public', 'schemas', 'lingoclub-pack.schema.json');
  const raw = fs.readFileSync(schemaPath, 'utf8');
  const schema = JSON.parse(raw) as {
    properties: Record<string, unknown>;
    definitions: Record<string, { properties?: Record<string, unknown> }>;
  };

  const sectionById = new Map(JSON_DOC_SECTIONS.map((s) => [s.id, s]));

  // Check root envelope attributes
  const rootSec = sectionById.get('root');
  assert.ok(rootSec, 'Missing root section in packDocsData');
  const documentedRoot = new Set(rootSec.attributes.map((a) => a.name));
  for (const key of Object.keys(schema.properties)) {
    assert.ok(documentedRoot.has(key), `Undocumented root JSON attribute: ${key}`);
  }

  // Check every object definition in schema.definitions
  for (const [defName, defBody] of Object.entries(schema.definitions)) {
    if (!defBody.properties) continue;
    const sec = sectionById.get(defName as (typeof JSON_DOC_SECTIONS)[number]['id']);
    assert.ok(sec, `Missing documentation section for schema definition: ${defName}`);
    const documented = new Set(sec.attributes.map((a) => a.name));
    for (const key of Object.keys(defBody.properties)) {
      assert.ok(documented.has(key), `Undocumented attribute ${defName}.${key}`);
    }
  }
});
