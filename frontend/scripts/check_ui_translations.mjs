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
const tokens = value => [...value.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(match => match[1]).sort();
const { translations } = load('src/i18n/translations/index.ts');
const { quotaTranslations, credentialQuotaTranslations } = load('src/i18n/quotaTranslations.ts');
const { subscriptionTranslations } = load('src/i18n/subscriptionTranslations.ts');
for (const [name, catalog] of Object.entries({ translations, quotaTranslations, credentialQuotaTranslations, subscriptionTranslations })) {
  const baseline = flatten(catalog.en);
  assert.deepEqual(Object.keys(catalog).sort(), [...languages].sort(), name);
  for (const lang of languages) {
    const strings = flatten(catalog[lang]);
    assert.deepEqual(Object.keys(strings).sort(), Object.keys(baseline).sort(), `${lang}: ${name} keys`);
    for (const [key, value] of Object.entries(strings)) {
      assert.ok(value.trim(), `${lang}: ${name}.${key} is empty`);
      assert.deepEqual(tokens(value), tokens(baseline[key]), `${lang}: ${name}.${key} placeholders`);
      if (lang !== 'en' && baseline[key].split(/\s+/).length >= 6) {
        assert.notEqual(value, baseline[key], `${lang}: untranslated ${name}.${key}`);
      }
    }
  }
  console.log(`${name}: ${Object.keys(baseline).length} strings per language`);
}
const basic = Object.fromEntries(languages.map(lang => [lang, flatten(translations[lang])]));
for (const lang of languages) {
  for (const key of ['nav.judge', 'nav.compression', 'nav.modules', 'login.defaultCredentialsNotice']) {
    assert.ok(basic[lang][key]?.trim(), `${lang}: ${key}`);
    if (lang !== 'en' && key !== 'nav.modules') assert.notEqual(basic[lang][key], basic.en[key], `${lang}: untranslated ${key}`);
  }
}
const { uiMessages, translateUi } = load('src/i18n/ui.ts');
const russianCounts = new Map();
for (const { ru } of Object.values(uiMessages)) russianCounts.set(ru, (russianCounts.get(ru) ?? 0) + 1);
for (const [source, row] of Object.entries(uiMessages)) {
  assert.deepEqual(Object.keys(row).sort(), [...languages].sort(), `${source}: languages`);
  for (const lang of languages) {
    assert.ok(row[lang].trim(), `${lang}: empty ${source}`);
    assert.deepEqual(tokens(row[lang]), tokens(source), `${lang}: placeholders in ${source}`);
    assert.equal(translateUi(lang, source), row[lang]);
    if (russianCounts.get(row.ru) === 1 && !Object.hasOwn(uiMessages, row.ru)) {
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
    assert.ok(docs[key].trim(), `${lang}: empty documentation ${key}`);
    assert.deepEqual(tokens(docs[key]), tokens(value), `${lang}: documentation placeholders ${key}`);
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
const inventory = process.argv.includes('--inventory');
const src = path.join(root, 'src');
for (const file of fs.readdirSync(src, { recursive: true }).sort()) {
  if (!/\.tsx?$/.test(file) || file.startsWith('i18n' + path.sep)) continue;
  const sourceFile = ts.createSourceFile(file, fs.readFileSync(path.join(src, file), 'utf8'), ts.ScriptTarget.Latest, true);
  function visit(node) {
    const literal = ts.isJsxText(node) ? node.text.trim() : ts.isStringLiteral(node) && ts.isJsxAttribute(node.parent) && ['title', 'placeholder', 'aria-label'].includes(node.parent.name.getText(sourceFile)) ? node.text : '';
    if (literal && /[A-Za-zА-Яа-я]{2}/.test(literal)) {
      visibleCount++;
      const known = Object.hasOwn(uiMessages, literal) || russianCounts.has(literal);
      if (known) knownCount++;
      if (inventory) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        console.log(`src/${file}:${line}\t${known ? 'catalog' : 'review'}\t${literal.replace(/\s+/g, ' ')}`);
      }
    }
    if (ts.isCallExpression(node) && node.expression.getText(sourceFile) === 'tr' && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      const key = node.arguments[0].text;
      if (!Object.hasOwn(uiMessages, key) && !russianCounts.has(key)) unknownCalls.push(`${file}: ${key}`);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
}
if (process.argv.includes('--catalog')) console.log(JSON.stringify(Object.keys(uiMessages), null, 2));
console.log(`Literal inventory (not wiring proof): ${knownCount}/${visibleCount} remaining static JSX text/attribute occurrences match EN/RU catalogue rows.`);
assert.deepEqual(unknownCalls, [], `Unknown static tr() sources:\n${unknownCalls.join('\n')}`);
console.log(`PASS: ${languages.length} languages; ${Object.keys(basic.en).length} basic keys; ${Object.keys(uiMessages).length} UI rows; docs parity, regression examples, aliases, placeholders and safe fallback.`);
console.log(`Docs: ${Object.keys(flatten(load('src/i18n/docs/en.ts').en)).length} leaves per language; executable code, identities and selected technical cells preserved.`);
console.log('Scope: dictionary structure and selected content regressions; not a claim of full JSX wiring or native-language review.');
