// Offline checks: transpile only dictionary modules; never import the app or call APIs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();
function load(relative) {
  let file = path.resolve(root, relative);
  if (!fs.existsSync(file) && file.endsWith('.ts')) file = path.join(file.slice(0, -3), 'index.ts');
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} };
  cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(code.diagnostics?.length ?? 0, 0, file);
  vm.runInNewContext(code.outputText, { module, exports: module.exports, require: (id) => {
    assert.ok(id.startsWith('.'), `Unexpected dependency: ${id}`);
    return load(path.relative(root, path.resolve(path.dirname(file), id + '.ts')));
  } }, { filename: file });
  return module.exports;
}
function flatten(value, prefix = '', result = {}) {
  if (typeof value === 'string') result[prefix] = value;
  else for (const [key, item] of Object.entries(value)) flatten(item, prefix ? `${prefix}.${key}` : key, result);
  return result;
}
const { SUPPORTED_LANGUAGES } = load('src/i18n/types.ts');
const languages = SUPPORTED_LANGUAGES.map(({ code }) => code);
assert.deepEqual([...languages].sort(), ['en', 'zh', 'hi', 'es', 'fr', 'ar', 'bn', 'pt', 'ru', 'ja', 'de', 'uk', 'be'].sort());
for (const { code, dir } of SUPPORTED_LANGUAGES) assert.equal(dir, code === 'ar' ? 'rtl' : 'ltr');
const basic = Object.fromEntries(languages.map(lang => [lang, flatten(load(`src/i18n/translations/${lang}.ts`)[lang])]));
for (const lang of languages) {
  assert.deepEqual(Object.keys(basic[lang]).sort(), Object.keys(basic.en).sort(), `${lang}: basic key parity`);
  for (const key of ['nav.judge', 'nav.compression', 'nav.modules', 'login.defaultCredentialsNotice']) {
    assert.ok(basic[lang][key]?.trim(), `${lang}: ${key}`);
    if (lang !== 'en' && key !== 'nav.modules') assert.notEqual(basic[lang][key], basic.en[key], `${lang}: untranslated ${key}`);
  }
}
const { uiMessages, translateUi } = load('src/i18n/ui.ts');
const tokens = value => [...value.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(match => match[1]).sort();
for (const [source, row] of Object.entries(uiMessages)) {
  assert.deepEqual(Object.keys(row).sort(), [...languages].sort(), `${source}: languages`);
  for (const lang of languages) {
    assert.ok(row[lang].trim(), `${lang}: empty ${source}`);
    assert.deepEqual(tokens(row[lang]), tokens(source), `${lang}: placeholders in ${source}`);
    assert.equal(translateUi(lang, source), row[lang]);
    const aliases = Object.entries(uiMessages).filter(([, value]) => value.ru === row.ru);
    if (aliases.length === 1 && !Object.hasOwn(uiMessages, row.ru)) {
      assert.equal(translateUi(lang, row.ru), row[lang], `${source}: Russian alias`);
    }
  }
}
for (const lang of languages) {
  // Unknown strings (including user content and credentials) must never be rewritten.
  const unknown = 'unknown sk-test-DO-NOT-TRANSLATE {name}';
  assert.equal(translateUi(lang, unknown, { name: 'private' }), unknown);
  assert.equal(translateUi(lang, '__proto__'), '__proto__');
  assert.equal(translateUi(lang, 'toString'), 'toString');
  const privateName = '<b>API-secret-{count}</b>';
  assert.equal(translateUi(lang, 'Delete {name}?', { name: privateName }), uiMessages['Delete {name}?'][lang].replace('{name}', privateName));
  assert.equal(translateUi(lang, 'Сохранение…'), uiMessages['Saving...'][lang]);
  assert.equal(translateUi(lang, 'Selected models: {count}', { count: 3 }), uiMessages['Selected models: {count}'][lang].replace('{count}', '3'));
  assert.equal(translateUi(lang, 'Selected models: {count}'), uiMessages['Selected models: {count}'][lang]);
  const docs = flatten(load(`src/i18n/docs/${lang}.ts`)[lang]);
  const enDocs = flatten(load('src/i18n/docs/en.ts').en);
  assert.deepEqual(Object.keys(docs).sort(), Object.keys(enDocs).sort(), `${lang}: docs leaf parity`);
  for (const [key, value] of Object.entries(enDocs)) {
    if (/\.(content|id|group|lang)$/.test(key) || value.startsWith('/') || value.startsWith('thinking:')) {
      assert.equal(docs[key], value, `${lang}: preserve code/identifier ${key}`);
    }
    if (lang !== 'en' && !/\.(content|id|group|lang)$/.test(key) && /^[A-Za-z]/.test(value) && value.split(/\s+/).length >= 6) {
      assert.notEqual(docs[key], value, `${lang}: untranslated English prose ${key}`);
    }
  }
  for (const key of [
    'sections.3.subsections.1.table.rows.0.2', // Ollama instruction
    'sections.5.subsections.0.table.rows.0.3', // quota handling
    'sections.19.subsections.0.table.rows.0.3', // error resolution
  ]) {
    assert.ok(docs[key]?.trim(), `${lang}: docs ${key}`);
    if (lang !== 'en') assert.notEqual(docs[key], enDocs[key], `${lang}: English docs ${key}`);
  }
}
// Count exact visible literals only; dynamic expressions and markup-split sentences need manual review.
let visibleCount = 0;
let knownCount = 0;
const unknownCalls = [];
for (const dir of ['pages', 'components']) {
  for (const file of fs.readdirSync(path.join(root, 'src', dir)).filter(name => name.endsWith('.tsx'))) {
    const sourceFile = ts.createSourceFile(file, fs.readFileSync(path.join(root, 'src', dir, file), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node) {
      const literal = ts.isJsxText(node) ? node.text.trim() : ts.isStringLiteral(node) && ts.isJsxAttribute(node.parent) && ['title', 'placeholder', 'aria-label'].includes(node.parent.name.getText(sourceFile)) ? node.text : '';
      if (literal && /[A-Za-zА-Яа-я]{2}/.test(literal)) {
        visibleCount++;
        if (Object.hasOwn(uiMessages, literal) || Object.values(uiMessages).some(row => row.ru === literal)) knownCount++;
      }
      if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === 'tr' && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        const key = node.arguments[0].text;
        if (!Object.hasOwn(uiMessages, key) && !Object.values(uiMessages).some(row => row.ru === key)) unknownCalls.push(`${dir}/${file}: ${key}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(sourceFile);
  }
}
if (process.argv.includes('--catalog')) console.log(JSON.stringify(Object.keys(uiMessages), null, 2));
console.log(`Literal inventory (not wiring proof): ${knownCount}/${visibleCount} remaining static JSX text/attribute occurrences match EN/RU catalogue rows.`);
if (unknownCalls.length) console.log(`Unknown static tr() sources (${unknownCalls.length}):\n${unknownCalls.join('\n')}`);
console.log(`PASS: ${languages.length} languages; ${Object.keys(basic.en).length} basic keys; ${Object.keys(uiMessages).length} UI rows; docs parity, regression examples, aliases, placeholders and safe fallback.`);
console.log(`Docs: ${Object.keys(flatten(load('src/i18n/docs/en.ts').en)).length} leaves per language; executable code, identities and selected technical cells preserved.`);
console.log('Scope: dictionary structure and selected content regressions; not a claim of full JSX wiring or native-language review.');
