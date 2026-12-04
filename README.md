# DSH Session Inspector Export

[中文说明](README.zh.md)

A client-only Cordis plugin for DeepSeek Harness Web. It adds **Export loaded diagnostic JSON** to the **Session data diagnostics** tab menu and downloads the loaded Inspector entries plus `revision` and `hasMore` metadata, including transient assistant stream chunks.

## Compatibility

- Tested against DeepSeek Harness `0.2.2-rc.5`.
- Requires the Web profile and the official **Developer tools** bundle's `session-inspector-log` tab.
- Uses the existing Client `contextMenus`, `sessions`, `slots`, and `locale` services. It has no package dependencies or build step.

## Install

1. Clone this repository:

   ```sh
   git clone https://github.com/tu10ng/dsh-session-inspector-export.git
   ```

2. In DSH, open **Plugins > Add plugin** and choose the cloned directory as a local plugin.
3. Enable the official **Developer tools** bundle if it is not already enabled.

## Use

1. Open the right sidebar's new-tab/guide menu and select **Session data diagnostics** for the target Session.
2. If you need earlier history, click **Load earlier** until the desired range is loaded.
3. Right-click the **Session data diagnostics** tab title at the top of the sidebar and choose **Export loaded diagnostic JSON**. When earlier history remains, the label instead warns **Export loaded JSON (earlier history omitted)**.
4. The browser downloads `dsh-inspector-<session-id>-r<revision>.json`.

The action reads a fresh snapshot when selected. A notification includes the filename and record count, and warns when earlier history remains unloaded. Empty and unavailable states produce explanatory notices instead of starting a download.

## Export format

```json
{
  "format": "dsh-session-inspector-export",
  "version": 1,
  "sessionId": "...",
  "exportedAt": "2026-12-04T00:00:00.000Z",
  "revision": 42,
  "hasMore": true,
  "counts": { "entries": 2, "events": 1, "transient": 1 },
  "entries": [
    { "type": "event", "event": {} },
    { "type": "transient", "event": {} }
  ]
}
```

`entries` preserves the loaded source records. Bigints are written as n-suffixed strings, Maps/Sets become objects/arrays, and ancestor cycles are marked `[Circular]`, matching the Inspector's JSON presentation behavior.

## Scope and privacy

- Exports only the **currently loaded window**; `hasMore: true` means earlier records are not included.
- Captures one point-in-time snapshot; the file does not update afterward.
- Does not export the window's transient `change` field, current filter, expansion state, flattened table rows, or Chat-node object tree.
- Is not a Session ZIP, HTTP archive, or HAR capture.
- Makes no network requests, adds no model input, writes no Session events, and stores no plugin state.
- Exported content is not redacted and can contain prompts, responses, paths, and other sensitive data.
- Disabling or removing the plugin removes its menu action and icon.

## Development

```sh
npm run check
npm pack --dry-run
```

The tests exercise JSON serialization, menu registration, and action execution with browser API stubs. They do not establish visual or real-browser download verification.

## License

[MIT](LICENSE)
