// Run with: node scripts/check_docs.mjs (no browser, server, or API calls).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const origin = 'https://router.example:8443';
let language = 'en';
let copyText;
let state = [];
let slot = 0;
const jsx = (type, props) => ({ ...props, type });
const stubs = {
  react: {
    useState: (initial) => {
      const i = slot++;
      return [state[i] ?? initial, (value) => { state[i] = value; }];
    },
    useMemo: (fn) => fn(), useRef: () => ({}), useEffect: () => {},
  },
  'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
  'lucide-react': new Proxy({}, { get: (_, name) => name }),
  '../i18n': { useI18n: () => ({ language, tr: (text) => text }) },
};
function load(relative) {
  const url = new URL(relative, import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(url, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports, window: { location: { origin } },
    navigator: { clipboard: { writeText: (text) => copyText(text) } },
    require: (name) => stubs[name] ?? load(new URL(name + (name.endsWith('/docs') ? '/index.ts' : '.ts'), url)),
  });
  return exports;
}
function* nodes(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) for (const item of node) yield* nodes(item);
  else { yield node; yield* nodes(node.children); }
}
const render = (component, props) => { slot = 0; return [...nodes(component(props))]; };
const { DocsPage } = load('../src/pages/DocsPage.tsx');
const { docsTranslations } = load('../src/i18n/docs/index.ts');
assert.equal(Object.keys(docsTranslations).length, 13);
for (const [locale, docs] of Object.entries(docsTranslations)) {
  const data = JSON.stringify(docs);
  const stale = data.match(/localhost:8000|\/api\/v1\/(?:credentials|models|routes|fusion|system)|\/api\/chat\b/);
  assert.ok(!stale, `${locale}: stale ${stale?.[0]}`);
  const reference = docs.sections.find(({ id }) => id === 'api-reference');
  const paths = reference.subsections[0].table.rows.map((row) => row[1]);
  for (const endpoint of ['/v1/audio/speech', '/v1/audio/transcriptions', '/api/admin/credentials', '/api/admin/backup/export']) {
    assert.ok(paths.includes(endpoint), `${locale}: missing ${endpoint}`);
  }
}
language = 'ar';
const search = render(DocsPage).find(({ type }) => type === 'input');
assert.match(search.className, /\bps-9\b/);
assert.ok(render(DocsPage).some(({ type, className }) => type === 'Search' && /\bstart-3\b/.test(className)));
search.onChange({ target: { value: '  Ollama  ' } });
assert.ok(render(DocsPage).some(({ onClick, children }) => onClick && JSON.stringify(children)?.includes('Ollama')));
language = 'en';
state = ['quickstart'];
const block = render(DocsPage).find(({ type }) => type.name === 'CodeBlock');
state = [];
const controls = () => render(block.type, block);
const displayed = controls().find(({ type }) => type === 'code').children;
assert.ok(displayed.includes(`${origin}/v1/chat/completions`));
let finish, reject;
copyText = (text) => {
  assert.equal(text, displayed);
  return new Promise((resolve, fail) => { finish = resolve; reject = fail; });
};
const click = () => controls().find(({ type }) => type === 'button').onClick();
const first = click();
assert.ok(!controls().some(({ children }) => children === docsTranslations.en.ui.copied));
reject(new Error('Clipboard permission denied'));
await first;
assert.ok(controls().some(({ children }) => children === 'Could not copy to clipboard.'));
const second = click();
finish();
await second;
assert.ok(controls().some(({ children }) => children === docsTranslations.en.ui.copied));
console.log('Docs: 13 locale contracts; search, rendered origin, and clipboard handlers passed.');
