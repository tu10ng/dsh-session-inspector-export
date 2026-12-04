# DSH 会话诊断数据导出

[English](README.md)

这是一个仅包含 Client 半包的 DeepSeek Harness Web Cordis 插件。它在 **“会话数据诊断”** 标签页菜单中添加 **“导出诊断 JSON”**，下载诊断面板所使用的同一份 `SessionEventWindow` 数据，包括实时 assistant 流式分片。

## 兼容环境

- 已针对 DeepSeek Harness `0.2.2-rc.5` 开发和检查。
- 需要 Web profile，以及官方 **“开发者工具”** 组合包提供的 `session-inspector-log` 标签页。
- 使用现有 Client `contextMenus`、`sessions`、`slots` 和 `locale` 服务，无额外依赖，无需构建。

## 安装

1. 克隆仓库：

   ```sh
   git clone https://github.com/tu10ng/dsh-session-inspector-export.git
   ```

2. 在 DSH 中打开 **“插件 → 添加插件”**，选择克隆下来的目录作为本地插件。
3. 如果尚未启用官方 **“开发者工具”**，请先启用。

## 使用

1. 打开目标会话的 **“会话数据诊断”** 侧边栏标签页。
2. 如果需要更早历史，先点击 **“加载更早”**，直到所需范围已加载。
3. 打开该标签页的 **“更多（…）”** 菜单，选择 **“导出诊断 JSON”**。
4. 浏览器会下载 `dsh-inspector-<会话ID>-r<revision>.json`。

点击操作时会重新读取最新快照。完成后会显示导出记录数；如果仍有未加载的更早历史，提示中会明确说明。

## 导出格式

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

`entries` 保留当前已加载的源记录。bigint 写成带 `n` 后缀的字符串，Map/Set 转为对象/数组，祖先循环引用标记为 `[Circular]`，与诊断面板的 JSON 展示行为一致。

## 范围与隐私

- 只导出**当前已加载窗口**；`hasMore: true` 表示还有更早记录未包含。
- 导出的是点击时的快照，文件之后不会自动更新。
- 不导出当前筛选条件、展开状态、扁平化表格行或“对话分组”的对象树。
- 不是 Session ZIP、HTTP 抓包或 HAR 文件。
- 不发起网络请求，不增加模型输入，不写入 Session 事件，也不保存插件状态。
- 导出内容不会脱敏，可能包含提示词、回复、路径及其他敏感信息。
- 禁用或移除插件后，其菜单操作和图标也会被移除。

## 开发检查

```sh
npm run check
npm pack --dry-run
```

测试覆盖 JSON 序列化和菜单注册，不模拟或替代运行中界面的视觉验证。

## 许可证

[MIT](LICENSE)
