<h1 align="center">opencode-clickable</h1>

<p align="center">在 OpenCode 终端中，直接点击上下文占比、模型、推理深度和 Agent 标签。</p>

<p align="center">
  <a href="https://www.npmjs.com/package/opencode-clickable" target="_blank" rel="noopener noreferrer"><img alt="npm" src="https://img.shields.io/npm/v/opencode-clickable?style=flat-square&logo=npm" /></a>
  <a href="https://www.npmjs.com/package/opencode-clickable" target="_blank" rel="noopener noreferrer"><img alt="npm 月下载量" src="https://img.shields.io/npm/dm/opencode-clickable?style=flat-square" /></a>
  <a href="https://github.com/chenlongapps/opencode-clickable/actions/workflows/ci.yml" target="_blank" rel="noopener noreferrer"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/chenlongapps/opencode-clickable/ci.yml?style=flat-square&branch=main&label=ci" /></a>
  <a href="https://github.com/chenlongapps/opencode-clickable/blob/main/LICENSE" target="_blank" rel="noopener noreferrer"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-yellow?style=flat-square" /></a>
</p>

<p align="center">
  <a href="https://github.com/chenlongapps/opencode-clickable/blob/main/README.md">English</a> | <strong>简体中文</strong>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/chenlongapps/opencode-clickable/main/assets/demo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/chenlongapps/opencode-clickable/main/assets/demo-light.svg">
  <img alt="在 OpenCode 中查看上下文用量与分类明细，切换模型、思考深度和 Agent，使用右键菜单并查看点击柔光" src="https://raw.githubusercontent.com/chenlongapps/opencode-clickable/main/assets/demo-light.svg" width="100%">
</picture>

### 安装

需要 **OpenCode 2.5.x 或 2.6.x 稳定版**，并启用鼠标输入。终端须能转发鼠标事件。

```bash
opencode plugin add opencode-clickable@latest
```

重启 OpenCode 即可使用。该命令会将插件写入全局 `cli.json`。

### 概览

**opencode-clickable** 让你在首页和会话页用鼠标操作输入框下方的标签，保留 OpenCode 原有的布局、视觉风格和快捷键。

### 功能

- **上下文详情** 可从输入框底部或会话侧栏的上下文使用占比打开。
- **可点击标签** 让你用左键打开模型或推理深度选择器，或轮换 Agent。
- **原生风格右键菜单** 根据标签提供相应操作。
- **点击柔光** 覆盖整个终端界面，左键显示实心柔光，右键显示空心光环。
- **主题适配** 让菜单和柔光跟随当前 OpenCode 主题。
- **保留快捷键**，也可照常拖动选择文本。
- **轻量与隐私**　插件无第三方运行时依赖，不收集遥测数据。

---

### 快速上手

松开修饰键，在可见标签的同一字符格内按下并松开鼠标。

| 标签 | 左键 | 右键 |
| --- | --- | --- |
| 上下文用量 | 打开 Context Details | 保留原生行为 |
| 模型 | 打开模型选择器 | 切换模型、复制原始模型 ID 或选择最近用过且当前可用的模型 |
| 推理深度 | 打开推理深度选择器 | 选择默认值或模型支持的深度 |
| Agent | 轮换 Agent | 选择可见的主 Agent，包括自定义 Agent |

悬停后单击左键选择，长菜单可用滚轮浏览。点击菜单外部、在菜单内单击右键，或按 Esc、Ctrl+C 即可关闭。

### 上下文详情

左键点击原生底部状态中的 Token 用量、数字或 `%`，或点击侧栏 Context 区块的任意一行。分隔符与费用不参与命中。气泡优先显示在底部入口上方或侧栏入口左侧。再次点击同一区块、按 Esc、开始输入或点击外部即可关闭。外部点击仍会触发原有操作。小窗口中可在气泡内滚动。

**Context Details** 显示上下文使用占比、已用 Token 数和容量上限，并用进度条呈现使用情况。用量来自最近一条有效的助手消息，包含推理及缓存读写。切换模型后，在新模型报告用量前仍显示上一条报告。容量上限取自宿主运行时模型目录中对应模型的上下文窗口。自动压缩阈值单独计算。原生缓存命中率和子 Agent 费用不属于气泡点击区域。OpenCode 隐藏占比时，插件不会另加入口。

同时安装 [opencode-token-usage](https://github.com/chenlongapps/opencode-token-usage) 后，气泡会尝试从 OpenCode 服务端读取最近一次请求的来源估算。**Breakdown · Estimated** 以六类估算值之和为分母，独立计算各类占比。堆叠条和图例使用相同的实心色块，黑白主题下用不同灰度区分各类来源。快照缺失、过期或模型不匹配时，自动隐藏该部分。Clickable 不注册请求捕获 Hook。

使用滚轮、上下方向键、Page Up/Down 或 Home/End 滚动，按 Esc 关闭。

### 配置

柔光**默认开启**。以下命令仅在本次启动时关闭柔光，标签仍可点击。

```bash
OPENCODE_CLICKABLE_GLOW=0 opencode
```

如需长期关闭，可在 shell 配置文件中加入 `export OPENCODE_CLICKABLE_GLOW=0`，或将 `cli.json` 的 `plugins` 数组中本插件的字符串替换为以下对象。

```json
{
  "package": "opencode-clickable@latest",
  "options": { "clickGlow": false }
}
```

### 其他安装方式

**JSON 配置**　将以下条目合并到 `~/.config/opencode/cli.json`（或 `$XDG_CONFIG_HOME/opencode/cli.json`），然后重启 OpenCode。

```json
{
  "plugins": ["opencode-clickable@latest"]
}
```

- **本地源码**　[克隆仓库](https://github.com/chenlongapps/opencode-clickable)，将包名字符串换成 `"file:///absolute/path/to/opencode-clickable"`，填入实际绝对路径并保留源码目录。
- **仅当前项目**　按[离线安装步骤](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/faq.zh-CN.md#project)用 npm 打包，并在 `.opencode/plugins/` 下链接本地副本。
- **卸载**　移除 JSON 条目，或[取消链接并卸载项目副本](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/faq.zh-CN.md#uninstall)，然后重启。请只启用一份插件。

### 兼容性

- 已在 macOS arm64 和 Linux arm64 容器中验证 OpenCode **2.5.0 和 2.5.1**。另在 macOS arm64 上验证了 **2.6.0** 与 OpenTUI 0.9.18。两个系列的其他稳定补丁版须通过宿主能力和布局检查。其他版本系列及预发布版不会启用插件。
- 上下文气泡已在 macOS arm64 的 2.5.1 和 2.6.0 上验证，需要原生底部或侧栏布局，以及宿主的 OpenTUI 和 Solid 支持。
- 终端须转发按下和松开事件。视设置而定，VS Code 集成终端和 iTerm2 可能拦截右键并显示自己的菜单。两者均未单独验证。
- 私有 API 变化可能导致标签、部分菜单操作或柔光失效。其他平台和终端组合尚未验证。

### 开发

准备 Node.js 26.4+、npm、Python 3.11+ 和 OpenCode 2.5.x 或 2.6.x 可执行文件。在仓库根目录运行以下命令。

```bash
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

### 文档

- [常见问题](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/faq.zh-CN.md)
- [技术架构](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/architecture.md)
- [兼容性验证](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/verification.md)
- [发布指南](https://github.com/chenlongapps/opencode-clickable/blob/main/docs/releasing.md)
- [OpenCode CLI 插件文档](https://opencode.ai/docs/cli/plugins) · [TUI 插件 API](https://opencode.ai/docs/build/plugins/cli/)

### 免责声明

本项目是独立的社区插件。OpenCode 官方团队未参与开发或维护，也未为本项目背书。

### 许可证

[MIT](LICENSE)
