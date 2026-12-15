# opencode-clickable

让 OpenCode 原生 TUI 输入框中的标签可以点击。直接切换模型、思考程度和 Agent，无需新增界面。

[English](README.md)

| 左键单击可见文字 | 原生操作 | 默认快捷键 |
| --- | --- | --- |
| 模型名称 | 打开模型选择器 | Ctrl+X 后按 M |
| 思考程度 | 循环切换 variant | Ctrl+T |
| Agent 名称 | 循环切换 Agent | Shift+Tab |

请在支持鼠标的终端中使用无修饰键的左键单击。拖动仍可选取文字，所有原生快捷键均保留。默认 variant 没有可见文字时无法点击，可先按 Ctrl+T 显示模型支持的选项。

## 安装和卸载

已验证 **macOS arm64 上的 OpenCode 2.5.1**。其他版本可能不兼容，默认停用。请确保宿主已启用鼠标支持。

从项目目录构建并安装到本地独立目录。

```sh
npm ci --ignore-scripts
npm pack --pack-destination .
npm install --prefix .local-install --cache .npm-cache --offline --ignore-scripts --no-audit --no-fund ./opencode-clickable-0.1.0.tgz
```

将 `.local-install/node_modules/opencode-clickable` 的绝对路径加入 OpenCode **cli.json** 的 `plugins` 数组。保留已有配置。也可使用相对于该配置文件的路径，例如安装在配置文件旁时可写成以下形式。

```json
{ "plugins": ["./node_modules/opencode-clickable"] }
```

正式发布后可把目录替换为 `"opencode-clickable@0.1.0"`。只选一种方式，重启 OpenCode 即可，无需插件参数。参见[官方 CLI 插件文档](https://opencode.ai/docs/cli/plugins)。

卸载时移除对应条目并重启。使用本地安装方式时，再执行以下命令。

```sh
npm uninstall --prefix .local-install --cache .npm-cache --offline --ignore-scripts --no-audit --no-fund opencode-clickable
```

## 实现与限制

插件只导出 `./tui`，使用[官方 TUI 插件接口](https://opencode.ai/docs/build/plugins/cli/)管理生命周期，读取当前路由、模型和可达命令，再派发原生命令。宿主依赖仅用于类型检查。正式入口没有运行时依赖、后台请求、遥测、轮询或日志。

**实验性依赖**包括焦点编辑器附近的渲染树、根节点鼠标监听器和 OpenTUI 私有帧读取方法。按下和松开时分别核对布局、命中编号和实际字符格。命中不唯一、命令不可达、弹窗遮挡、空白、供应商或标签过度裁剪时可能无动作。帧解析开销随终端面积增加。后加载的插件若替换监听器，点击可能失效，卸载时会保留后装监听器。

## 开发

插件入口为 `src/tui.ts`。`src/core/` 负责解析终端字符格，`src/ui/` 负责识别 OpenCode 布局和处理鼠标事件。`tests/` 使用模拟宿主进行测试。

建议使用 Node.js 26.4+ 以满足 OpenTUI 开发依赖要求，另需 npm。

```sh
npm ci --ignore-scripts
npm test
npm run check
npm run build
npm run check:package
```

`npm pack` 会先执行构建。`npm run check:package` 通过 `scripts/check-package.mjs` 核对发布包内容，并在临时目录中加载编译后的入口。新增运行时模块时，请同步更新 `package.json` 的 `files` 清单。

## 许可证

[MIT](LICENSE)
