# OpenCode 2.6.0 兼容性报告

2026-12-17，macOS arm64。兼容性检查基于 0.1.2 加本次修复的本地包。修复随 0.1.3 发布，发布流程会重新验证正式包。

## 结论和验证范围

| 功能 | v2.5.1 | v2.6.0 | 是否需要适配 | 实际验证方式 |
|---|---|---|---|---|
| Clickable Labels | 通过 | 通过 | 放行 2.6.x，修复内部间隔号 | PTY 检查模型和 Variant 原生选择器、Build → Plan、无 Variant 模型、内部空格、中文宽字符、截断、缩放和拖选。间隔号及组合字符另有单测 |
| Context Menu | 通过 | 通过 | 无额外改动 | PTY 检查三类菜单、悬停背景、最近模型、切换、选区抑制、原生标签页菜单及快捷键。边界另有单测 |
| Context Details | 通过 | 通过 | 扩展底部状态文本匹配 | 本地流式服务、底部和侧栏整块点击、进度条、滚动、实时刷新、外部单击后立即输入或打开选择器、退场后画面恢复 |
| Soft Glow | 通过 | 通过 | 无额外改动 | 深浅主题 PTY 采样左右键、双击叠加、文字前景和残留。单测检查时间线、半径、亮度及资源释放 |
| Mouse Event Manager | 通过 | 通过 | 仅版本门控 | PTY 事件探针、拖选、滚轮、点击穿透。单测检查原函数调用次数、接收者、参数、返回值、异常、偏移、后装包装器及实例隔离 |
| 插件生命周期 | 通过 | 通过 | 无额外改动 | PTY 重复 setup、过期清理、菜单和气泡打开时卸载、恢复原监听器、禁用光效。模块重载另有单测 |
| 多插件共存 | 通过 | 通过 | 无额外改动 | 单独加载、测试探针、与 @chenlongapps/opencode-token-usage 0.5.45 一起加载，验证侧栏标题、Estimated 六项及分段条 |

表中通过仅指列出的检查。两版均使用 npm 的 `@opencode/cli-darwin-arm64` 真实二进制。每个场景独立设置 HOME、XDG、临时目录和工作目录，离线安装本地 tarball，使用 standalone 和回环 HTTP 服务。通过 POSIX PTY 发送 SGR 鼠标序列并用 pyte 检查单元格、颜色、文本和事件日志。120×40 首页为深色、会话为浅色，动态调整到 80×24、180×50，另测 40×24 截断和 38×11 气泡滚动。没有穷举所有尺寸、主题和插件的笛卡尔积。

## OpenCode 源码核对

直接比较了 [2.5.1](https://github.com/anomalyco/opencode/tree/v2.5.1/packages) 和 [2.6.0](https://github.com/anomalyco/opencode/tree/v2.6.0/packages) 标签。以下路径相对于 packages。

- `plugin/src/tui` 和 `tui/src/plugin` 目录内容一致。入口仍为 ./tui、Plugin.Definition 和 setup(context)，宿主管理返回的清理函数及 keymap.layer。renderer.root、keymap 命令、mode、ui.dialog、路由、模型选择、theme、data 的相关接口不变。未发现公开的元数据行引用、全局解析后按下钩子或可完整替代最近模型、Agent 设置和剪贴板探测的接口。桌面 GUI 的 Psychoscript 迁移不适用。
- [PromptMetadataRow](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/tui/src/component/prompt/metadata.tsx) 仅改变终端尺寸 hook 来源，同一 renderer 共享 resize 监听。仍按实测宽度排列 Agent、可选 auto、模型、可选 provider、Variant 和限额，间距一格，窄屏隐藏部分字段并截断模型。没有新增原生标签点击。仍分派 model.list、variant.list 和 agent.cycle。Dialog 新增 fit 和高度测量，短终端可上移。插件继续通过 mode、实际命中和已绘制文本排除遮挡，菜单和气泡沿用原有独立绝对定位层。
- [底部](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/tui/src/feature-plugins/prompt/footer.tsx) 会根据宽度先舍弃子 Agent 费用，再舍弃缓存率。两者与用量和总费用共用文本节点。原正则只接受可选总费用，新增字段会导致整个入口失效。现在识别原生顺序及小数缓存率，仍只响应金额之前的用量和百分比。[侧栏](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/tui/src/feature-plugins/sidebar/context.tsx) 将缓存、冷启动和子 Agent 费用置于原有三行之后，锚点不变。
- [原生用量](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/tui/src/util/session.ts) 和 client/src/solid/usage.ts 仍取本会话撤销边界之前、最近一次已完成压缩之后的最新有效助手报告。按 core/src/session/usage.ts 加总非缓存输入、可见输出、推理、缓存读取与缓存写入。缓存率分母仅为输入和缓存读写。子 Agent 费用来自根会话总费用减自身费用，不能再加入当前上下文。插件没有聚合会话树。
- [模型转换](https://github.com/anomalyco/opencode/blob/v2.6.0/packages/core/src/plugin/provider/openai-context-caps.ts) 将部分限制扩展到直连及其他供应商的阶梯价格模型，限制后的窗口受原始上限和输入加输出预算约束。插件继续使用会话 location 下报告模型的运行时 limit.context。压缩策略另按 inputWindow、预留空间和配置决定，后台摘要时机也有变化。无需复制上游模型常数。缺失报告或上限时不推算。原生使用整数，气泡保留一位小数。
- 实测首轮 1,200 输入含 600 缓存读取，另有 34 输出。原生显示 15%，气泡为 1,234 / 8,000 和 15.4%。2.6.0 底部和侧栏显示 50% 缓存率，点击缓存字段不触发气泡。第二轮更新为 2,234 / 8,000 和 27.9%，原生为 28%。可选 RPC 的 Messages、System Tools、System Prompt、Skills、MCP Tools、Other 为估算，仅在模型、时间范围和计数有效时按六项合计计算占比。

## OpenTUI 源码核对

对比 [0.9.13](https://github.com/anomalyco/opentui/blob/v0.9.13/packages/core/src/renderer.ts) 和 [0.9.18](https://github.com/anomalyco/opentui/blob/v0.9.18/packages/core/src/renderer.ts)。renderer.ts 增加 stdout 无尺寸时从 TTY stdin 取尺寸、终端恢复报告和主题查询错误处理。MouseEvent、processSingleMouseEvent、hitTest 相关逻辑未变。Renderable.ts、buffer.ts 文件一致。

分屏仍在原事件上扣除 renderOffset，选择、捕获、拖动、释放和滚动分支可能提前返回。原始按下观察器先换算坐标，再原样转发一次。root.onMouse 处理冒泡事件，保留前置监听，尊重 defaultPrevented 和 propagationStopped。普通左键释放也可能带 isDragging，仍以实际拖动取消手势。无需改写管理器。光效只在动画期间持有 live 请求，气泡跟随已有渲染帧，退出动画和重试有时间上限，未发现新增空闲轮询。

## 文件、检查与风险

- src/ui/mouse-events.ts 放行稳定 2.6.x，保留 2.5.x 和能力检查。src/ui/host.ts 适配统计后缀。src/core/frame.ts 将独立分隔符与名称内部的 · 区分。
- tests/tui.test.ts、tests/context.test.ts、tests/frame.test.ts 覆盖版本、动态后缀、窗口与输入上限及特殊字符。scripts/host.py 增加 solo、缓存和指定尺寸。.github/workflows/ci.yml 增加 2.6.0。README.md、README.zh-CN.md、docs/architecture.md、docs/verification.md 同步支持范围与复测方法。
- Node 26.15.0 下 npm run check、npm test（45/45）、npm pack、npm run check:package 和 git diff --check 通过。项目直接导出 TypeScript，没有独立 lint 或 build 脚本。保留 package.json 和锁文件的旧版开发基线，无新增运行时依赖。新版 @opencode/plugin 的可选 theme peer 对齐 2.6.0，OpenTUI core 和 solid 允许 >=0.8.0。隔离安装 2.6.0 与 0.9.18 后，自动解析的 @types/node 26.6.12 在 OpenTUI KeyHandler.d.ts 报 TS2416。使用项目锁定的 24.12.2 后严格类型检查通过，未跳过库检查。
- **仅源码或单测验证**包括真实计费子 Agent 后缀、99.9% 缓存格式、供应商窗口裁剪、自动压缩边界、推理和缓存写入的非零组合。**未验证**包括联网模型、实际系统剪贴板送达、实体终端逐帧闪烁、长时间堆内存与 CPU 曲线、其他系统和远程 CI。私有节点、Solid 服务和鼠标方法仍可能随未来补丁变化。后装且不转发事件的第三方包装器会阻断原始观察，插件不会覆盖它。
