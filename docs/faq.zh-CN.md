# 常见问题

[English](faq.md) | **简体中文** · [返回首页](../README.zh-CN.md)

### 如何确认安装成功？

运行 `opencode plugin add opencode-clickable@latest` 并重启 OpenCode。在 `/plugins` 查看加载情况，确认 `~/.config/opencode/cli.json`（设置了 `$XDG_CONFIG_HOME` 时以该目录为准）只有一个对应条目。版本 `0.1.0` 已包含 TUI 入口。如果仍固定使用旧占位包 `0.0.0-stage`，请更新配置。

### 能否直接加载源码？

```bash
git clone https://github.com/chenlongapps/opencode-clickable.git
cd opencode-clickable
pwd
```

按 [JSON 安装说明](../README.zh-CN.md#其他安装方式)填入本地地址。全局 `cli.json` 加载的是包含 `package.json` 的目录。请保留源码目录，使用绝对文件 URL，把空格写成 `%20`，并将条目合并到现有的 `plugins` 数组。无需构建或安装依赖。重启后可用 `/plugins` 查看加载情况。

<a id="project"></a>

### 如何只在一个项目中安装？

在插件源码目录中使用 npm 和兼容 POSIX 的 shell 执行以下命令，请替换目标项目路径。此方式离线安装一份本地副本，无需再配置全局插件。更新时重新打包并安装即可。

```bash
archive="$PWD/$(npm pack --silent)"
cd /path/to/project
npm install --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund "$archive"
mkdir -p .opencode/plugins
ln -s ../local/node_modules/opencode-clickable .opencode/plugins/opencode-clickable
```

在目标项目中重启 OpenCode。符号链接只需创建一次。

<a id="uninstall"></a>

### 如何卸载？

使用命令或 JSON 安装时，只需从 `plugins` 中移除本插件的条目。使用上述项目级安装时，在目标项目中执行以下命令。两种方式都需要重启 OpenCode。

```bash
unlink .opencode/plugins/opencode-clickable
npm uninstall --prefix .opencode/local --offline --ignore-scripts --no-audit --no-fund opencode-clickable
```

### 为什么点击没反应？

关闭弹窗，让输入框获得焦点。松开修饰键，点击可见文字或标签内部的空格，在 1.5 秒内于同一字符格松开鼠标。拖动仍会选择文字，OpenTUI 也可能将快速连击识别为选词。标签被裁切时可尝试加宽窗口。

默认情况下，按 Ctrl+X 后按 M 可打开模型选择器，Shift+Tab 可轮换 Agent。推理深度选择器没有默认快捷键。如果默认深度下标签不可见，且模型支持多种深度，可先按 Ctrl+T。

### 为什么弹出的是终端自己的菜单？

VS Code 集成终端、iTerm2 或中间的终端复用器可能拦截鼠标事件。请检查鼠标事件转发和右键设置。出现光环只能说明收到了按下事件，菜单还需要松开事件。重试前请清除文本选区。

原生标签页保留自己的菜单。输入框、消息、代码和空白处没有插件菜单。请用鼠标选择菜单项，暂不支持方向键导航。勾号表示当前项。调整窗口大小、失焦、切换页面或会话、卸载插件时，菜单会关闭。

### 为什么部分菜单操作没有显示？

最近使用的模型必须在当前位置可用。菜单不显示隐藏的 Agent 和子 Agent。宿主服务缺失或无法唯一确认时，相关操作会隐藏。复制的模型 ID 不含提供商前缀，能否写入剪贴板取决于宿主和终端。

### 能否只关闭柔光，保留点击功能？

可以。参见[配置](../README.zh-CN.md#配置)。将 `clickGlow` 设为 `false`，或将环境变量值设为 `0`，任一设置都会关闭柔光。移除两处设置并重启即可恢复。按住修饰键点击时仍可显示柔光，但不会触发标签操作。弹窗和空白处也有柔光反馈。
