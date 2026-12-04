import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function loadClient() {
  let definition;
  const sandbox = {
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
  let contribution;
  let icon;
  let snapshot = { entries: [], hasMore: false, revision: 0 };
  const cleanups = [];
  const ctx = {
    locale: {
      register() { return () => {}; },
      bind() { return key => key; },
    },
    sessions: {
      binding(sessionId) {
        assert.equal(sessionId, 'session-1');
        return { eventSource: { getSnapshot: () => snapshot } };
      },
    },
    contextMenus: {
      register(value) { contribution = value; return () => {}; },
      notify() {},
    },
    slots: {
      inject(_name, callback) { return callback(); },
      register(options, component) { icon = { options, component }; return () => {}; },
    },
    effect(callback) {
      const cleanup = callback();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
    },
  };
  client.apply(ctx);
  assert.equal(contribution.target, 'tab');
  assert.equal(contribution.order, 40);
  const unrelated = contribution.resolve({
    sessionId: 'session-1', tab: { kind: 'conversation' },
  });
  assert.equal(unrelated.length, 0);
  let actions = contribution.resolve({
    sessionId: 'session-1', tab: { kind: 'session-inspector-log' },
  });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].disabled, true);
  snapshot = {
    entries: [{ type: 'transient', event: { type: 'assistant/live-chunk' } }],
    hasMore: true,
    revision: 2,
  };
  actions = contribution.resolve({
    sessionId: 'session-1', tab: { kind: 'session-inspector-log' },
  });
  assert.equal(actions[0].disabled, false);
  assert.equal(actions[0].icon.key, 'session-inspector-export.download');
  assert.equal(icon.options.key, 'session-inspector-export.download');
  assert.equal(typeof actions[0].run, 'function');
  assert.equal(cleanups.length, 3);
});

test('does not import Harness Client packages as runtime modules', () => {
  assert.doesNotMatch(source, /require\(['"]@deepseek-ai\//);
});
