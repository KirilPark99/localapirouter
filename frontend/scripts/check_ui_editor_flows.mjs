#!/usr/bin/env node
// Run: node scripts/check_ui_editor_flows.mjs [--baseline]
// Offline logic regression: real TSX/hooks/handlers; no server, browser or network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';

const pages = new URL('../src/pages/', import.meta.url);
const noop = () => {};
const flush = () => new Promise(setImmediate);
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const translation = new Proxy(() => '', { get: (_, key) => key === Symbol.toPrimitive ? () => '' : translation });
const jsx = (type, props, ...children) => ({ type, props: { ...props, children } });
function harness(name) {
  const filename = `${name}Page.tsx`;
  const text = process.argv.includes('--baseline')
    ? execFileSync('git', ['show', `HEAD:frontend/src/pages/${filename}`], { cwd: pages, encoding: 'utf8' })
    : readFileSync(new URL(filename, pages), 'utf8');
  const source = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let component;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === `${name}Page`) component = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(source);
  const body = component.body;
  const lastReturn = body.statements.find(ts.isReturnStatement);
  const names = [];
  for (const statement of body.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text);
      else for (const element of declaration.name.elements) names.push(element.name.getText(source));
    }
  }
  const instrumented = text.slice(0, lastReturn.getStart(source)) +
    `return {${names.join(',')}, view: () => (${lastReturn.expression.getText(source)})};` + text.slice(lastReturn.end);
  let cursor = 0;
  const cells = [];
  const effects = [];
  const react = {
    createElement: jsx,
    useState(initial) {
      const i = cursor++;
      if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
      return [cells[i], value => { cells[i] = typeof value === 'function' ? value(cells[i]) : value; }];
    },
    useRef(initial) { const i = cursor++; return cells[i] ??= { current: initial }; },
    useMemo: fn => fn(),
    useEffect(fn) { effects.push(fn); },
  };
  const h = { api: async () => { throw new Error('Unexpected offline request'); }, alerts: [] };
  const shared = {
    useI18n: () => ({ t: translation, language: 'en', tr: source => source }),
    apiRequest: (...args) => h.api(...args),
    contextPresetFor: () => 'auto',
    credentialQuotaTranslations: { en: translation, ru: translation },
  };
  const exports = {};
  const context = vm.createContext({ exports, console: { ...console, error: noop },
    require: id => id === 'react' ? react : id.endsWith('/utils/models') ? modelsUtils : new Proxy(shared, { get: (o, k) => o[k] ?? k }),
    localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null },
    window: { location: { search: '' } }, URLSearchParams, AbortController, AbortSignal,
    setTimeout, clearTimeout, alert: text => h.alerts.push(text), confirm: () => true,
  });
  vm.runInContext(ts.transpileModule(instrumented, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  h.render = () => { cursor = 0; effects.length = 0; h.state = exports[`${name}Page`](); return h.state; };
  h.effect = word => { const matches = effects.filter(fn => fn.toString().includes(word)); assert.equal(matches.length, 1, `one effect containing ${word}`); return matches[0](); };
  h.render();
  return h;
}
const modelExports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/utils/models.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: modelExports, localStorage: { getItem: () => null } });
const modelsUtils = modelExports;
const plain = value => JSON.parse(JSON.stringify(value));
const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...(node.props?.children || []).flat(Infinity).flatMap(nodes)];
const candidates = [11, 22, 33].map((id, index) => ({ id, candidate_type: 'profile', target_profile_id: id, label: `Candidate ${id}`, task_types: [], complexity_level: 'all', priority_order: index, is_active: id !== 22 }));
const moduleItem = id => ({ manifest: { id, name: id, fields: [] }, status: 'ready', profiles_count: 1 });
const cases = [
  ['F07 failed security load blocks save; retry preserves unknown payload', async () => {
    const h = harness('Settings');
    let fail = true;
    const writes = [];
    h.api = async (path, options) => {
      if (options) { writes.push(JSON.parse(options.body)); return {}; }
      if (path.endsWith('/security/settings')) { if (fail) throw new Error('Security unavailable'); return { injection_guard_enabled: false, oidc_allowed_emails: ['a@example.test'], future_field: { keep: true } }; }
      return path.endsWith('/providers') ? [] : { log_request_content: false };
    };
    await h.state.loadSettings(); h.render();
    await h.state.handleSaveSecurity(); h.render();
    assert.equal(writes.length, 0, 'unknown security configuration must not be written');
    const controls = nodes(h.state.view());
    assert.ok(controls.some(node => node.props?.role === 'alert'), 'visible security load error');
    const retry = controls.find(node => node.type === 'button' && node.props.children.flat().includes('Retry'));
    assert.ok(retry, 'explicit retry control');
    fail = false; await retry.props.onClick(); h.render();
    await h.state.handleSaveSecurity();
    assert.deepEqual(writes[0].future_field, { keep: true });
    assert.deepEqual(writes[0].oidc_allowed_emails, ['a@example.test']);
    await flush(); h.render();
    const pending = [];
    h.api = () => { const gate = deferred(); pending.push(gate); return gate.promise; };
    const old = h.state.loadSecurity(); h.render();
    const current = h.state.loadSecurity(); h.render();
    pending[1].reject(new Error('Current load failed')); await current; h.render();
    pending[0].resolve({ future_field: 'stale' }); await old; h.render();
    assert.equal(h.state.secConfig, null, 'late successful load cannot revive stale configuration');
    assert.equal(h.state.securityError, 'Current load failed');
    await h.state.handleSaveSecurity();
    assert.equal(pending.length, 2, 'failed reload cannot save a previously loaded configuration');
  }],
  ['F08 edit/update/cancel/order/save guard and candidate identity', async () => {
    const h = harness('JudgeRouting');
    h.state.setFormCandidates(candidates.map(c => ({ ...c }))); h.render();
    h.state.handleEditCandidate(1); h.render();
    assert.deepEqual(plain(h.state.formCandidates), candidates, 'edit must not remove the candidate');
    h.state.setCandLabel('Updated'); h.render();
    h.api = async () => { throw new Error('Save must be blocked during candidate edit'); };
    await h.state.handleSaveProfile();
    assert.ok(h.alerts.at(-1)?.includes('Update'), 'save explicitly asks to Update or Cancel');
    h.state.handleMoveCandidate(1, 'up'); h.render();
    h.state.handleAddCandidate(); h.render();
    assert.deepEqual(plain(h.state.formCandidates.map(c => c.id)), [22, 11, 33]);
    assert.equal(h.state.formCandidates[0].label, 'Updated');
    assert.equal(h.state.formCandidates[0].is_active, false);
    h.state.handleEditCandidate(1); h.render();
    h.state.handleCancelCandidateEdit(); h.render();
    assert.equal(h.state.editingCandidateIndex, null);
    h.state.handleEditCandidate(2); h.render();
    h.state.handleRemoveCandidate(0); h.render();
    assert.equal(h.state.editingCandidateIndex, 1);
    h.state.handleRemoveCandidate(1); h.render();
    assert.equal(h.state.editingCandidateIndex, null);
    h.state.handleEditCandidate(0); h.render(); h.state.openCreateModal(); h.render();
    assert.equal(h.state.editingCandidateIndex, null);
    assert.equal(h.state.candLabel, '');
  }],
  ['F09 module identity, failed loads, late loads, create/cancel', async () => {
    const h = harness('Modules');
    const pending = [];
    h.api = path => { const gate = deferred(); pending.push({ path, ...gate }); return gate.promise; };
    h.state.openProfileDrawer(moduleItem('A')); h.render();
    pending[0].resolve([{ id: 1, module_id: 'A' }]); await flush(); h.render();
    h.state.openCreateModal(moduleItem('B')); h.render();
    assert.equal(h.state.profiles.length, 0, 'B must not inherit A profiles');
    const editor = nodes(h.state.view()).find(node => node.type === 'Modal' && node.props.isOpen && node.props.onClose === h.state.closeProfileModal);
    const cancel = nodes(editor).find(node => node.type === 'button' && node.props.onClick === h.state.closeProfileModal);
    assert.ok(cancel); cancel.props.onClick(); h.render();
    assert.equal(h.state.selectedModule, null, 'cancel from card must not auto-open a drawer');
    h.state.openProfileDrawer(moduleItem('A')); h.render();
    h.state.openProfileDrawer(moduleItem('B')); h.render();
    const latest = pending.at(-1); latest.resolve([{ id: 2, module_id: 'B' }]);
    await flush(); h.render();
    pending.at(-2).resolve([{ id: 1, module_id: 'A' }]);
    await flush(); h.render();
    assert.equal(h.state.selectedModule.manifest.id, 'B');
    assert.equal(h.state.profiles[0].module_id, 'B', 'late A response must not replace B');
    h.state.openProfileDrawer(moduleItem('C')); h.render();
    pending.at(-1).reject(new Error('Load failed')); await flush(); h.render();
    assert.equal(h.state.profiles.length, 0);
    assert.equal(h.state.loadingProfiles, false);
    assert.equal(h.state.profilesError, 'Load failed');
    assert.ok(nodes(h.state.view()).some(node => node.props?.role === 'alert'));
    h.state.openProfileDrawer(moduleItem('D')); h.render();
    const profileRequest = pending.at(-1);
    const refresh = h.state.fetchModules();
    const moduleRequest = pending.at(-1);
    h.state.selectModule(null); h.render();
    profileRequest.resolve([{ id: 4, module_id: 'D' }]);
    moduleRequest.resolve([moduleItem('D')]); await refresh; await flush(); h.render();
    assert.equal(h.state.selectedModule, null, 'late module refresh cannot reopen a closed drawer');
    assert.equal(h.state.profiles.length, 0, 'late profile load cannot repopulate a closed drawer');
  }],
  ['F10 filters preserve selection; catalog/mode synchronize; STT stays direct audio', async () => {
    const h = harness('Playground');
    h.state.setProviders([{ id: 1, name: 'Provider' }]);
    h.state.setModels(['one', 'two', 'audio'].map((id, i) => ({ id: i + 1, provider_id: 1, provider_model_id: id, canonical_slug: id, available: true, is_visible: true, enabled: true, model_type: id === 'audio' ? 'audio' : 'chat' })));
    h.state.setTargetA('two'); h.state.setTargetB('one'); h.render();
    for (const [search, category] of [['one', 'all'], ['nothing', 'all'], ['', 'routes'], ['', 'models']]) {
      h.state.setTargetSearch(search); h.state.setTargetTypeFilter(category); h.render();
      h.effect('setTargetA(allTargets'); h.effect('setTargetB'); h.render();
      assert.equal(h.state.targetA, 'two', 'search/category must not silently replace chosen model');
      assert.equal(h.state.targetB, 'one');
      assert.ok(nodes(h.state.view()).some(node => node.type === 'option' && node.props.value === 'two'), 'chosen hidden model remains selectable');
    }
    h.state.setRoutes([{ slug: 'route-test', enabled: true, candidates: [] }]);
    h.state.setFusions([{ slug: 'fusion-test', enabled: true }]);
    h.state.setJudges([{ slug: 'judge-test', enabled: true, candidates: [] }]);
    h.render();
    const categoryButtons = nodes(h.state.view()).filter(node => node.type === 'button' && node.props.onClick?.toString().includes('setTargetTypeFilter') && !node.props.onClick.toString().includes('setMode'));
    assert.equal(categoryButtons.length, 5, 'exercise every actual category click handler');
    for (const button of categoryButtons) {
      button.props.onClick(); h.render(); h.effect('setTargetA(allTargets'); h.effect('setTargetB'); h.render();
      assert.equal(h.state.targetA, 'two', 'category button must filter choices, not choose a different target');
      assert.equal(h.state.targetB, 'one');
    }
    h.state.setRoutes([]); h.state.setFusions([]); h.state.setJudges([]); h.render();
    h.state.setMode('audio'); h.render(); h.effect('setTargetA(allTargets'); h.render();
    assert.equal(h.state.targetA, 'audio');
    assert.ok(h.state.allTargets.every(item => item.type === 'model' && item.id === 'audio'));
    h.state.setMode('chat'); h.render(); h.effect('setTargetA(allTargets'); h.render();
    assert.equal(h.state.targetA, 'one');
    h.state.setModels([]); h.render(); h.effect('setTargetA(allTargets'); h.render();
    assert.equal(h.state.targetA, '');
  }],
];
let failed = 0;
for (const [name, run] of cases) {
  try { await run(); console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}: ${error.stack}`); }
}
console.log(`${cases.length - failed}/${cases.length} offline editor flows passed`);
process.exitCode = failed ? 1 : 0;
