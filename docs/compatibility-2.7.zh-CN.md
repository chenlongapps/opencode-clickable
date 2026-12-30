# OpenCode 2.7.0 兼容性报告

2026-12-30，macOS arm64。兼容性检查基于 0.1.3 加本次修复的本地包。修复随 0.1.4 发布，发布流程会重新验证正式包。

## 结论和验证范围

| 功能 | v2.6.0 | v2.7.0 | 是否需要适配 | 实际验证方式 |
|---|---|---|---|---|
| Clickable Labels | 通过 | 通过 | 移除版本门控 | PTY 检查模型和 Variant 原生选择器、Build → Plan、搜索框、中文宽字符、截断和拖选 |
| Context Menu | 通过 | 通过 | 无额外改动 | PTY 检查三类菜单、悬停背景、最近模型、切换、选区抑制和快捷键 |
| Context Details | 通过 | 通过 | 扩展测试脚本的底部判断 | 本地流式服务、底部和侧栏整块点击、进度条、滚动、缩放进 38×11 后气泡滚动、退场后画面恢复 |
| Soft Glow | 通过 | 通过 | 无额外改动 | 全套件含光效场景；另跑关闭光效的会话场景 |
| Mouse Event Manager | 通过 | 通过 | 仅能力检查 | PTY 事件探针、拖选、滚轮、点击穿透。单测检查原函数调用、接收者、参数、异常、后装包装器及实例隔离 |
| 插件生命周期 | 通过 | 通过 | 无额外改动 | PTY 重复 setup、菜单和气泡打开时卸载、恢复原监听器、禁用光效。模块重载另有单测 |
| 多插件共存 | 通过 | 通过 | 无额外改动 | 与 @chenlongapps/opencode-token-usage 0.5.45 一起加载，验证侧栏标题、Estimated 六项及分段条 |

表中通过仅指列出的检查。两版均使用 npm 的 `@opencode/cli-darwin-arm64` 真实二进制（2.7.0 本机、2.6.0 为此前记录）。每个场景独立设置 HOME、XDG、临时目录和工作目录，离线安装本地 tarball。通过 POSIX PTY 发送 SGR 鼠标序列并用 pyte 检查单元格、颜色、文本和事件日志。

## 本次改动

- **移除版本白名单。** 0.1.3 及更早在 `src/ui/mouse-events.ts` 用 `/^2\.[56]\.\d+$/` 校验宿主版本，2.7.0 因此完全静默。现在只保留运行时能力检查：`renderer.useMouse === true`，以及 `host.ts` 中逐项核对的 `currentRenderable`、`onMouse`、`root._mouseListener`、`router`、`model`、`keymap`、`data.location`、`hitTest`、`withResolvedChars` 等方法是否存在。缺少任一接口时安全降级，不改动原生监听器。
- `scripts/host.py` 原以 `"2.6." in version` 判断底部是否显示缓存率，改为按主次版本号比较，覆盖 2.7。
- `.github/workflows/ci.yml` 的 host matrix 增加 2.7.0，并移除 macOS：托管 macOS runner 经常长时间分配不到，导致 2.6.0 的 job 两次在 15 分钟后被取消。CI 现在只跑 `ubuntu-latest`，macOS arm64 的覆盖由本地 PTY 完整套件提供。

## OpenCode 源码核对

直接比较了 [2.6.0](https://github.com/anomalyco/opencode/tree/v2.6.0/packages) 和 [2.7.0](https://github.com/anomalyco/opencode/tree/v2.7.0/packages) 标签，`packages/plugin/src` 与 `packages/tui/src` 共 457 个路径，2.7.0 为 458，仅新增 `tui/src/feature-plugins/prompt/btw-threads.tsx`。

- **TUI 插件 API 只增不改。** `tui/src/plugin/context.tsx` 导出 `PluginContext` 并新增 `useOptionalPlugin()`；`render.tsx` 新增 `SlotRoot`。入口仍为 `./tui`、`Plugin.Definition` 和 `setup(context)`，`renderer.root`、`keymap`、`ui.dialog`、路由、模型选择、theme、data 均未改动。
- **[PromptMetadataRow](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/tui/src/component/prompt/metadata.tsx) 与 2.6.0 完全一致**，标签顺序、间距、窄屏舍弃规则和 `model.list` / `variant.list` / `agent.cycle` 分派不变。
- **[侧栏](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/tui/src/feature-plugins/sidebar/context.tsx) 与 [session.ts](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/tui/src/util/session.ts) 完全一致**，上下文计算和锚点不变。
- [底部](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/tui/src/feature-plugins/prompt/footer.tsx) 新增 `/btw` 旁支会话判断：`sideParent(sessionID)` 为真时隐藏快捷键行。普通会话的用量、缓存率和总费用文本不变。
- `context/data.tsx` 增加 `sideParent`、`syncSideParent`、`rememberSide`，`util/selection.ts` 增加主选区复制模式，`component/usage.tsx` 仅改文案。均为新增能力，插件未依赖其内部结构。
- 两版都锁定 OpenTUI **0.9.18**。`MouseEvent`、`processSingleMouseEvent`、`hitTest` 的用法不变，分屏仍由原生在拖动、选择、捕获分支提前返回。

## 文件、检查与风险

- Node 26.15.0 下 `npm run check`、`npm test`（45/45）、`npm pack`、`npm run check:package` 和 `git diff --check` 通过。`tests/tui.test.ts` 现在断言 2.4.9、2.5.0、2.6.1、2.7.0、3.0.0 及预发布版都走同一能力检查，并单独验证 `useMouse` 缺失或关闭、`hitTest` 与 `currentRenderBuffer` 缺失时保留原监听器。
- 2.7.0 上打包安装后跑完整 PTY 套件：home 47.6s、session 77.7s、关闭光效的 session 77.6s、solo 7.7s，全部通过。
- **未验证**包括联网模型、实际系统剪贴板送达、实体终端逐帧闪烁、长时间堆内存与 CPU 曲线、远程 macOS CI（已从工作流移除）、`/btw` 旁支会话内的点击行为。
- 移除版本门控后，未来版本若改动私有接口，插件可能部分静默失效而不是整体停用。能力检查覆盖用到的每个入口，遇到不匹配时只跳过对应功能。
