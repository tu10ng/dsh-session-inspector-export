import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function loadClient(environment = {}) {
  let definition;
  const sandbox = {
    ...environment,
    window: {
      __ModuleLoader__: {
        load(value) { definition = value; },
      },
    },
  };
  vm.runInNewContext(source, sandbox, { filename: 'client.js' });
  assert.equal(definition?.id, 'dsh-session-inspector-export');
  const React = { createElement: (type, props, ...children) => ({ type, props, children }) };
  return definition.factory(name => {
    assert.equal(name, 'react');
    return React;
  });
}

function createBrowserStub() {
  const downloads = [];
  const revoked = [];
  const anchors = [];
  const blobs = new Map();
  let nextUrl = 1;
  class BlobStub {
    constructor(parts, options) {
      this.parts = parts;
      this.type = options?.type ?? '';
    }
  }
  const environment = {
    Blob: BlobStub,
    URL: {
      createObjectURL(blob) {
        const url = `blob:test-${nextUrl++}`;
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL(url) { revoked.push(url); },
    },
    document: {
      createElement(tag) {
        assert.equal(tag, 'a');
        const link = {
          click() {
            const blob = blobs.get(link.href);
            assert.ok(blob);
            downloads.push({
              filename: link.download,
              href: link.href,
              text: blob.parts.join(''),
              type: blob.type,
            });
          },
        };
        anchors.push(link);
        return link;
      },
    },
    setTimeout(callback) { callback(); return 1; },
  };
  return { environment, downloads, revoked, anchors };
}

function createPluginContext(options = {}) {
  const state = {
    snapshot: options.snapshot ?? { entries: [], hasMore: false, revision: 0 },
    available: options.available ?? true,
    contribution: undefined,
    icon: undefined,
    notifications: [],
    cleanups: [],
  };
  const ctx = {
    locale: {
      register() { return () => {}; },
      bind() { return (key, params) => params === undefined ? key : { key, params }; },
    },
    sessions: {
      binding() {
        return state.available
          ? { eventSource: { getSnapshot: () => state.snapshot } }
          : undefined;
      },
    },
    contextMenus: {
      register(value) { state.contribution = value; return () => {}; },
      notify(text, success) { state.notifications.push({ text, success }); },
    },
    slots: {
      inject(_name, callback) { return callback(); },
      register(options, component) { state.icon = { options, component }; return () => {}; },
    },
    effect(callback) {
      const cleanup = callback();
      if (typeof cleanup === 'function') state.cleanups.push(cleanup);
    },
  };
  return { ctx, state };
}

const inspectorTarget = sessionId => ({
  sessionId, tab: { kind: 'session-inspector-log' },
});

test('serializes event and transient entries with explicit window metadata', () => {
  const client = loadClient();
  const entries = [
    {
      type: 'event',
      event: {
        type: 'user/message', seq: 1, time: 100,
        data: { message: { content: [{ type: 'text', text: 'hello' }] }, large: 7n },
      },
    },
    {
      type: 'transient',
      event: {
        type: 'assistant/live-chunk', seq: 2, time: 101,
        data: {
          attemptId: 'attempt-1', turn: 1, step: 1,
          chunk: { type: 'text-delta', index: 0, text: 'Hello' },
        },
      },
    },
  ];
  const text = client.serializeInspectorSnapshot('session-1', {
    entries, hasMore: true, revision: 42,
  }, '2026-12-04T00:00:00.000Z');
  const output = JSON.parse(text);
  assert.equal(output.format, 'dsh-session-inspector-export');
  assert.equal(output.version, 1);
  assert.equal(output.sessionId, 'session-1');
  assert.equal(output.exportedAt, '2026-12-04T00:00:00.000Z');
  assert.equal(output.revision, 42);
  assert.equal(output.hasMore, true);
  assert.deepEqual(output.counts, { entries: 2, events: 1, transient: 1 });
  assert.equal(output.entries[0].event.data.large, '7n');
  assert.equal(output.entries[1].event.data.chunk.text, 'Hello');
});

test('marks ancestor cycles while retaining repeated sibling data', () => {
  const client = loadClient();
  const shared = { value: 'ok' };
  const data = { first: shared, second: shared };
  data.self = data;
  const output = JSON.parse(client.serializeInspectorSnapshot('session-2', {
    entries: [{ type: 'event', event: { type: 'example', seq: 1, time: 1, data } }],
    hasMore: false,
    revision: 1,
  }, '2026-12-04T00:00:00.000Z'));
  const exported = output.entries[0].event.data;
  assert.equal(exported.self, '[Circular]');
  assert.deepEqual(exported.first, { value: 'ok' });
  assert.deepEqual(exported.second, { value: 'ok' });
});

test('registers a native tab action only for the Session Inspector', () => {
  const client = loadClient();
  const { ctx, state } = createPluginContext();
  client.apply(ctx);
  assert.equal(state.contribution.target, 'tab');
  assert.equal(state.contribution.order, 40);
  assert.equal(state.contribution.resolve({
    sessionId: 'session-1', tab: { kind: 'conversation' },
  }).length, 0);
  let actions = state.contribution.resolve(inspectorTarget('session-1'));
  assert.equal(actions.length, 1);
  assert.equal(actions[0].label, 'action');
  assert.equal(actions[0].disabled, undefined);
  state.snapshot = {
    entries: [{ type: 'transient', event: { type: 'assistant/live-chunk' } }],
    hasMore: true,
    revision: 2,
  };
  actions = state.contribution.resolve(inspectorTarget('session-1'));
  assert.equal(actions[0].label, 'actionPartial');
  assert.equal(actions[0].icon.key, 'session-inspector-export.download');
  assert.equal(state.icon.options.key, 'session-inspector-export.download');
  assert.equal(typeof actions[0].run, 'function');
  assert.equal(state.cleanups.length, 3);
  state.available = false;
  assert.equal(state.contribution.resolve(inspectorTarget('session-1')).length, 0);
});

test('runs against the newest snapshot and cleans up the object URL', () => {
  const browser = createBrowserStub();
  const client = loadClient(browser.environment);
  const { ctx, state } = createPluginContext({
    snapshot: {
      entries: [{
        type: 'transient',
        event: {
          type: 'assistant/live-chunk', seq: 1, time: 1,
          data: { chunk: { type: 'text-delta', text: 'old' } },
        },
      }],
      hasMore: false,
      revision: 1,
    },
  });
  client.apply(ctx);
  const action = state.contribution.resolve(inspectorTarget('session/1'))[0];
  state.snapshot = {
    entries: [{
      type: 'transient',
      event: {
        type: 'assistant/live-chunk', seq: 2, time: 2,
        data: { chunk: { type: 'text-delta', text: 'fresh' } },
      },
    }],
    hasMore: true,
    revision: 9,
  };
  action.run();
  assert.equal(browser.downloads.length, 1);
  assert.equal(browser.downloads[0].filename, 'dsh-inspector-session_1-r9.json');
  assert.equal(browser.downloads[0].type, 'application/json;charset=utf-8');
  const output = JSON.parse(browser.downloads[0].text);
  assert.equal(output.sessionId, 'session/1');
  assert.equal(output.revision, 9);
  assert.equal(output.hasMore, true);
  assert.equal(output.entries[0].event.data.chunk.text, 'fresh');
  assert.deepEqual(browser.revoked, ['blob:test-1']);
  assert.equal(browser.anchors[0].rel, 'noopener');
  assert.equal(state.notifications.length, 1);
  assert.equal(state.notifications[0].success, true);
  assert.equal(state.notifications[0].text.key, 'successPartial');
  assert.equal(state.notifications[0].text.params.count, 1);
  assert.equal(state.notifications[0].text.params.filename, 'dsh-inspector-session_1-r9.json');
});

test('explains empty and unavailable states without starting a download', () => {
  const browser = createBrowserStub();
  const client = loadClient(browser.environment);
  const { ctx, state } = createPluginContext();
  client.apply(ctx);
  const emptyAction = state.contribution.resolve(inspectorTarget('session-1'))[0];
  emptyAction.run();
  assert.equal(browser.downloads.length, 0);
  assert.equal(state.notifications[0].text, 'empty');
  assert.equal(state.notifications[0].success, undefined);

  state.snapshot = {
    entries: [{ type: 'event', event: { type: 'example', seq: 1, time: 1, data: {} } }],
    hasMore: false,
    revision: 1,
  };
  const action = state.contribution.resolve(inspectorTarget('session-1'))[0];
  state.available = false;
  action.run();
  assert.equal(browser.downloads.length, 0);
  assert.equal(state.notifications[1].text, 'unavailable');
});

test('does not import Harness Client packages as runtime modules', () => {
  assert.doesNotMatch(source, /require\(['"]@deepseek-ai\//);
});
