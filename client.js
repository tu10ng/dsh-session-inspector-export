window.__ModuleLoader__.load({
  id: 'dsh-session-inspector-export',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'session-inspector-export';
    const INSPECTOR_KIND = 'session-inspector-log';
    const ICON_KEY = 'session-inspector-export.download';
    const dictionaries = {
      en: {
        action: 'Export loaded diagnostic JSON',
        actionPartial: 'Export loaded JSON (earlier history omitted)',
        success: 'Started {filename} with {count} loaded records.',
        successPartial: 'Started {filename} with {count} loaded records; earlier history is omitted.',
        empty: 'There are no loaded diagnostic records to export.',
        unavailable: 'The diagnostic Session is no longer available. Reopen the tab and try again.',
        failure: 'Could not export diagnostic data. Reopen the Session data diagnostics tab and try again.',
      },
      zh: {
        action: '导出已加载诊断 JSON',
        actionPartial: '导出已加载 JSON（不含更早历史）',
        success: '已开始下载 {filename}，包含 {count} 条已加载记录。',
        successPartial: '已开始下载 {filename}，包含 {count} 条已加载记录；未包含更早历史。',
        empty: '没有可导出的已加载诊断记录。',
        unavailable: '诊断会话已不可用。请重新打开标签页后重试。',
        failure: '无法导出诊断数据。请重新打开“会话数据诊断”标签页后重试。',
      },
    };

    /**
     * Serialize the same rich values accepted by the Inspector detail view.
     * Bigints become n-suffixed strings, Maps/Sets become objects/arrays, and
     * only ancestor cycles are replaced with "[Circular]".
     */
    function stringifyInspectorJson(value) {
      const ancestors = [];
      const containers = new WeakMap();
      const result = JSON.stringify(value, function (_key, item) {
        if (typeof item === 'bigint') return `${item}n`;
        if (item === null || typeof item !== 'object') return item;
        while (ancestors.length > 0 && ancestors.at(-1) !== this) ancestors.pop();
        let rendered = item;
        if (item instanceof Map || item instanceof Set) {
          let container = containers.get(item);
          if (container === undefined) {
            container = item instanceof Map ? Object.fromEntries(item) : [...item];
            containers.set(item, container);
          }
          rendered = container;
        }
        if (ancestors.includes(rendered)) return '[Circular]';
        ancestors.push(rendered);
        return rendered;
      }, 2);
      return typeof result === 'string' ? result : '';
    }

    /** Export loaded Inspector entries plus revision/hasMore; window.change is not exported. */
    function serializeInspectorSnapshot(sessionId, snapshot, exportedAt = new Date().toISOString()) {
      if (snapshot === null || typeof snapshot !== 'object' || !Array.isArray(snapshot.entries)) {
        throw new TypeError('Invalid SessionEventWindow snapshot');
      }
      const entries = snapshot.entries;
      const events = entries.filter(entry => entry?.type === 'event').length;
      const transient = entries.filter(entry => entry?.type === 'transient').length;
      return stringifyInspectorJson({
        format: 'dsh-session-inspector-export',
        version: 1,
        sessionId: String(sessionId),
        exportedAt,
        revision: snapshot.revision,
        hasMore: snapshot.hasMore === true,
        counts: { entries: entries.length, events, transient },
        entries,
      });
    }

    function safeFilePart(value) {
      return String(value).replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'session';
    }

    function downloadJson(text, filename) {
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.rel = 'noopener';
        link.click();
      } finally {
        setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
      }
    }

    function DownloadIcon() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 36 36', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
      },
      h('path', { d: 'M9 4h11l6 6v14a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4Z' }),
      h('path', { d: 'M20 4v7h6M10 15h8M10 19h6' }),
      h('path', { d: 'M26 20v10m-4-4 4 4 4-4M20 32h12' }));
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'contextMenus'],
      // Public pure helper for consumers and unit tests; the Host never invokes it.
      serializeInspectorSnapshot,
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries), 'session-inspector-export: dictionaries');
        const t = ctx.locale.bind(NS);
        ctx.effect(() => ctx.contextMenus.register({
          id: 'session-inspector-export',
          target: 'tab',
          order: 40,
          resolve: ({ sessionId, tab }) => {
            if (tab.kind !== INSPECTOR_KIND) return [];
            const binding = ctx.sessions.binding(sessionId);
            if (binding === undefined) return [];
            const hasMore = binding.eventSource.getSnapshot().hasMore === true;
            return [{
              id: 'export-json',
              label: t(hasMore ? 'actionPartial' : 'action'),
              icon: { key: ICON_KEY },
              failureLabel: t('failure'),
              run: () => {
                const currentBinding = ctx.sessions.binding(sessionId);
                if (currentBinding === undefined) {
                  ctx.contextMenus.notify(t('unavailable'));
                  return;
                }
                // Read at action time, not menu-open time, so live chunks are current.
                const current = currentBinding.eventSource.getSnapshot();
                if (current.entries.length === 0) {
                  ctx.contextMenus.notify(t('empty'));
                  return;
                }
                const json = serializeInspectorSnapshot(sessionId, current);
                const filename = `dsh-inspector-${safeFilePart(sessionId)}-r${current.revision}.json`;
                downloadJson(json, filename);
                ctx.contextMenus.notify(t(current.hasMore ? 'successPartial' : 'success', {
                  count: current.entries.length,
                  filename,
                }), true);
              },
            }];
          },
        }), 'session-inspector-export: tab action');
        ctx.effect(() => ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({
          name: 'contextMenu.icon', key: ICON_KEY,
        }, DownloadIcon)), 'session-inspector-export: icon');
      },
    };
  },
});
