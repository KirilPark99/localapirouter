import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const ts = require('typescript');
const text = new Proxy({}, { get: (_, key) => key === 'then' ? undefined : text });
const translate = (s, values = {}) => s.replace(/\{(\w+)\}/g, (m, key) => String(values[key] ?? m));
let checks = 0;
function load(page, names, overrides = {}) {
  const source = fs.readFileSync(path.join(root, 'src/pages', page + '.tsx'), 'utf8');
  const ast = ts.createSourceFile(page + '.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const snippets = [], found = new Set();
  function visit(n) {
    if (ts.isVariableDeclaration(n) && names.includes(n.name.getText(ast))) {
      snippets.push('var ' + n.getText(ast) + ';'); found.add(n.name.getText(ast));
    }
    ts.forEachChild(n, visit);
  }
  visit(ast);
  assert.equal(found.size, names.length, `${page}: real handlers must be found`);
  const state = {
    console: { error() {}, warn() {} }, Promise, JSON, Number, String, Object, Set, Error,
    t: text, tr: translate, language: 'en', useCallback: f => f,
    loading: false, loadError: null, models: [], providers: [], keys: [], credentials: [], proxies: [],
    stats: null, recentLogs: [], logs: [], summary: null, totalCount: 0,
    data: { period: 'old' }, granularity: undefined, manualProviderId: 1, formProviderId: 1,
    statusMessage: null, newlyDiscoveredModels: [], customFolders: {},
    statsLoadSequence: { current: 0 }, logsLoadSequence: { current: 0 },
    buildQueryString: () => '', localStorage: { getItem: () => null, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    apiRequest: async () => { throw new Error('fixture offline'); },
    apiRequestWithMeta: async () => { throw new Error('fixture offline'); },
    ...overrides,
  };
  for (const setter of new Set(snippets.join('\n').match(/\bset[A-Z]\w*/g))) {
    const name = setter[3].toLowerCase() + setter.slice(4);
    state[setter] = value => { state[name] = typeof value === 'function' ? value(state[name]) : value; };
  }
  vm.createContext(state);
  vm.runInContext(ts.transpileModule(snippets.join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText, state);
  return state;
}

for (const [page, method] of [
  ['DashboardPage', 'loadData'], ['ApiKeysPage', 'loadKeys'], ['CredentialsPage', 'loadData'],
  ['ProxiesPage', 'loadData'], ['ModelsPage', 'loadModels'], ['LogsPage', 'loadLogs'], ['AnalyticsPage', 'loadStats'],
]) {
  const s = load(page, [method]);
  await s[method]('24h');
  assert.ok(s.loadError?.includes('fixture offline'), `${page}: failed GET must be explicit, never healthy/empty data`);
  assert.equal(s.loading, false);
  checks++;
  s.apiRequest = async p => p.includes('detailed-stats') ? { period: '24h', granularity: 'hour' } : p.endsWith('/stats') ? { total_providers: 2 } : [];
  s.apiRequestWithMeta = async () => ({ data: [], headers: new Map([['x-total-count', '0']]) });
  await s[method]('24h');
  assert.equal(s.loadError, null, `${page}: successful retry clears the error`);
  assert.equal(s.loading, false);
  checks++;
}

for (const method of ['handleFetchAll', 'handleFetchProvider']) {
  for (const response of [{ success: 0, failed: 2, errors: { a: 'fixture', b: 'fixture' } }, { success: 1, failed: 1, errors: { a: 'fixture' } }]) {
    const s = load('ModelsPage', ['loadModels', method], {
      apiRequest: async (_p, options) => options?.method === 'POST' ? response : [],
    });
    await s[method](1, 'Fixture', { stopPropagation() {} });
    assert.equal(s.statusMessage?.ok, false, `${method}: failed/partial model discovery must not be green success`);
    checks++;
  }
}

const analytics = load('AnalyticsPage', ['loadStats'], {
  apiRequest: () => new Promise(resolve => analytics.pending.push(resolve)), pending: [],
});
const old = analytics.loadStats('old');
const fresh = analytics.loadStats('new');
analytics.pending[1]({ period: 'new' }); await fresh;
analytics.pending[0]({ period: 'old' }); await old;
assert.equal(analytics.data.period, 'new', 'Late analytics response must not replace current filter data');
checks++;

const proxySource = fs.readFileSync(path.join(root, 'src/pages/ProxiesPage.tsx'), 'utf8');
const proxyAst = ts.createSourceFile('ProxiesPage.tsx', proxySource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let change;
function findHost(n) {
  if (ts.isJsxAttribute(n) && n.name.getText(proxyAst) === 'value' && n.initializer?.expression?.getText(proxyAst) === 'formHost') {
    change = n.parent.properties.find(a => a.name?.getText(proxyAst) === 'onChange')?.initializer?.expression?.getText(proxyAst);
  }
  ts.forEachChild(n, findHost);
}
findHost(proxyAst); assert.ok(change, 'Real proxy host input handler must be found');
for (const input of ['2001:db8::1', '[2001:db8::1]', '2001:1234', 'proxy.example.invalid', '192.0.2.1']) {
  const s = { input, setFormHost: value => { s.host = value; }, setFormPort() {} };
  vm.createContext(s);
  vm.runInContext(ts.transpileModule(`(${change})({target:{value:input}});`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, s);
  assert.equal(s.host, input, 'Host text must not be destructively parsed while typing'); checks++;
}
console.log(`PASS: ${checks} offline data/error/sync/race/IPv6 cases; actual production handlers, no network.`);
