# opencode-clickable

在支持鼠标的终端里，直接点击 OpenCode 输入框下方的原生标签。插件保留原布局和快捷键。

[English](README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/demo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="assets/demo-light.svg">
  <img alt="在 OpenCode 中左键点击或使用右键菜单切换模型、思考深度和 Agent。实心柔光和空心光环分别表示左键和右键。" src="assets/demo-light.svg" width="100%">
</picture>

| 左键点击 | 原生命令 | 默认快捷键 |
| --- | --- | --- |
| 模型名 | `model.list` 打开模型选择器 | Ctrl+X 后按 M |
| 思考深度 | `variant.list` 打开思考深度选择弹窗 | 未绑定 |
| Agent 名称 | `agent.cycle` 切换 Agent | Shift+Tab |

点击可见文字时请松开修饰键。如果模型支持思考深度但当前标签不可见，可先按 Ctrl+T。拖动仍可选择文字。OpenTUI 可能把快速连击识别为选词。

## 右键菜单

在可见标签的同一字符格按下并松开右键，标签内部空格也有效。终端需要转发按下和释放事件。原生标签页保留自己的菜单。输入框、消息、代码和空白处不会弹出插件菜单。

| 右键点击 | 操作 |
| --- | --- |
| 模型名 | 打开原生选择器、复制不含提供商前缀的模型 ID，或直接选择当前位置可用的最近模型 |
| 思考深度 | 选择默认值或模型实际提供的任一深度 |
| Agent 名称 | 直接选择可见的主 Agent，包括自定义 Agent |

当前项用勾号标记。悬停后左键选择，长列表支持滚动。点击外部、在菜单内单击右键、按 Esc 或 Ctrl+C 均可关闭。与原生标签页菜单一致，不提供方向键导航。调整窗口大小、失焦、切换页面或会话、卸载插件时菜单会关闭。

[2.5.1 原生标签页菜单](https://github.com/anomalyco/opencode/blob/v2.5.1/packages/tui/src/component/session-tabs.tsx) 未公开导出。插件沿用相同的 OpenTUI 容器、滚动列表、主题色和字符格尺寸规则。模型选择器调用 `model.list`，思考深度使用公开 API。最近模型、Agent 直切和剪贴板依赖 `menu-host.ts` 从宿主快捷键层的 Solid 上下文识别内部服务。缺失或无法唯一确认时隐藏对应操作。剪贴板能否写入取决于宿主和终端。

## 项目内安装

最低支持 OpenCode **2.5.0**，目前限 2.5 系列稳定版。请启用鼠标。在本仓库运行以下命令，将项目路径换成实际目录。安装本地压缩包无需访问 npm 仓库。

```sh
archive="$PWD/$(npm pack --silent)"
cd /path/to/project
npm install --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund "$archive"
mkdir -p .opencode/plugins
ln -s ../local/node_modules/opencode-clickable .opencode/plugins/opencode-clickable
```

在目标项目中重启 OpenCode，只保留一处安装。卸载时在目标项目执行以下命令，然后重启 OpenCode。

```sh
unlink .opencode/plugins/opencode-clickable
npm uninstall --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund opencode-clickable
```

## 点击柔光（Soft Glow）

在空白处、输入框、文本和弹窗等任意位置按下左键会出现实心柔光，右键则显示中心透明的光环。两者仅改变背景，半径从 2 列扩展到 5 列，在 500 毫秒内淡出。光晕跟随当前主题文字色，对比度不足时会调整明暗。按住修饰键点击也有反馈。右键反馈需要终端将事件传给 OpenTUI。

柔光默认开启。使用 `OPENCODE_CLICKABLE_GLOW=0 opencode` 可在本次启动时关闭柔光，保留标签点击功能。要长期关闭，可在 shell 配置文件中加入 `export OPENCODE_CLICKABLE_GLOW=0`。支持传入插件选项的宿主也可将 `clickGlow` 设为 `false`。

## 兼容性与限制

已在 macOS arm64、Linux arm64 容器实测 OpenCode 2.5.0 和 2.5.1。其他 2.5 稳定补丁版仍须通过能力和布局检查。其他版本系列和预发布版暂不启用。未测试低于最低支持版本的宿主。

[公开 TUI API](https://opencode.ai/docs/build/plugins/cli/) 提供生命周期、路由、模型状态和命令分发。OpenTUI 公开了 `currentFocusedEditor`、`hitTest`、`currentRenderBuffer` 和 `onMouse` 写入口。适配模块还依赖以下可能变化的实现细节。

- 读取私有字段 `_mouseListener`，串联并恢复原监听器。后加载的插件若覆盖监听器，则以后者为准。
- 根据当前编辑器的相邻节点、可见标签和模型信息识别内部 `PromptMetadataRow`。
- 用私有方法 `withResolvedChars` 读取单元格字节长度，处理宽字符和组合字符。窗口越大，读取帧的成本越高。
- 部分按下事件不会冒泡到根节点。柔光通过 OpenTUI 0.9.13 的私有方法 `processSingleMouseEvent` 观察输入，按 `renderOffset` 修正坐标，原事件只交给宿主处理一次。缺少相关输入或后处理接口时，仅停用柔光。

`src/ui/click-glow.ts` 用稀疏高斯遮罩仅混合背景色。优先按终端像素尺寸修正形状，无法获取时假定字符高度为宽度的两倍。最近最多 32 次按下共享一次连续渲染请求，即使在同一位置也各自扩散、淡出。重叠处按滤色公式叠加权重，总着色强度不超过 25%。遮罩更新上限为每秒 60 帧。失焦、窗口缩放或插件卸载时取消动画。

按下和释放须在 1.5 秒内命中相同的已绘制标签，坐标、编辑器、路由和命令均须一致。弹窗、过期帧、布局歧义和裁切可能使点击无效。截断的模型名需保留匹配前缀和省略号。

## 开发与发布

npm 通过 `./tui` 直接加载 `src/tui.ts`。无 Build、无 dist、无生命周期编译。菜单运行时加载宿主提供的 OpenTUI 和 Solid。插件没有第三方运行时依赖、网络请求、遥测、轮询或日志文件。

开发使用 Node 26.4+、npm、Python 3.11+ 和 OpenCode 2 可执行文件。在仓库内执行以下命令。

```sh
npm ci --ignore-scripts
npm run check
npm test
archive=$(npm pack --silent)
npm run check:package -- "$archive"
python3 -m venv .lab/venv
. .lab/venv/bin/activate
python3 -m pip install pyte==0.8.2
OPENCODE_BIN=/absolute/path/to/opencode npm run test:host -- "$archive"
```

私有访问集中在 `src/ui/host.ts` 和 `src/ui/menu-host.ts`。手势由 `mouse.ts` 处理，命中验证在 `hit.ts`，帧解码在 `src/core/frame.ts`，入口负责命令分发。新增运行时文件时同步更新 `scripts/check-package.mjs` 的包内容清单。TypeScript 仅做类型检查。Node 通过解包后的包名自引用验证入口。伪终端测试隔离安装 tarball，检查首页和会话页的真实屏幕输出。

CI 只打包一次，各宿主校验同一份 SHA-256。为 `release.yml` 配置 [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) 后，在 main 分支手动运行 Release，输入与包一致的新稳定版本号。工作流重新执行 CI，仅发布通过验证的原包。

[MIT](LICENSE)
