# Git Bash Shell (Windows)

本地一键开关插件：在 Windows 下通过 `PreToolUse` Hook 将 Antigravity 的 `run_command` 工具自动转交给 **Git Bash** 执行，并配套注入 Bash 规则覆盖默认的 PowerShell 语法假设。

本版本为 **Node.js + `scripts\run.cmd` 实现**（冷启动快），同时兼容 `pwsh`（PowerShell 7）和旧版 Windows PowerShell 5.1（`powershell.exe`）。

## 默认状态

- `plugin.json` 中设置了 `"disabled": true`，默认**处于关闭状态**，不会影响现有的 PowerShell 工作流。
- 需要启用时，在 Antigravity 左侧 **Plugins → Installed** 中找到 **Git Bash Shell (Windows)** 打开开关即可；关闭开关后立刻恢复原生 PowerShell。

## 工作原理

1. **Hook 启动（`hooks.json` + `scripts/run.cmd`）**：
   - `hooks.json` 直接调用 `scripts\run.cmd` 启动 `scripts/wrap-git-bash.js`；
   - `scripts/run.cmd` 会清空 `NODE_OPTIONS`，按 `NODE_BIN` → `PATH` → 常见 Node / 版本管理器路径（`FNM_DIR`、`%APPDATA%\fnm\aliases\default`、`NVM_SYMLINK`、Volta、Scoop、`Program Files\nodejs`）顺序查找 `node.exe`，避免系统环境变量里 `%APPDATA%` 未展开导致找不到 `node`。
2. **命令包装（`scripts/wrap-git-bash.js`）**：
   - 在每次 `run_command` 执行前拦截 `CommandLine`；
   - 不含双引号 `"` 且不以 `\` 结尾的单行命令：直接使用 PowerShell 单引号字符串包装（仅将 `'` 转义为 `''`）：`& '...\bash.exe' -c '<cmd>'; exit $LASTEXITCODE`；
   - 不含双引号 `"`、不以 `\` 结尾且不含顶格 `'@` 的多行命令 / heredoc：使用 PowerShell 单引号 here-string 透传：`& '...\bash.exe' -c @'\n...\n'@; exit $LASTEXITCODE`；
   - 含双引号 `"`、末尾 `\`、`\r`、`\0` 或顶格 `'@` 的命令：回退到无双引号的 UTF-8 Base64 透传（`source <(printf %s <b64> | base64 -d)`），同时兼容 `pwsh` 7 和旧版 Windows PowerShell 5.1。
3. **配套规则（`rules/AGENTS.md`）**：
   - 仅在插件启用时生效，告知 Agent 直接编写 POSIX/Bash 语法，覆盖全局 `AGENTS.md` 中的 PowerShell 约束。

## 自定义路径与测试

### 自定义 Git Bash 路径

脚本默认按以下顺序查找 `bash.exe`：

1. 环境变量 `ANTIGRAVITY_GIT_BASH`
2. `C:\Program Files\Git\bin\bash.exe` / `C:\Program Files (x86)\Git\bin\bash.exe` / `C:\Git\bin\bash.exe` / `D:\Git\bin\bash.exe`
3. `PATH` 中与 `sh.exe` 同目录的 `bash.exe`（自动跳过 `System32` 下的 WSL `bash.exe`），以及从 `Git\cmd` 推导出的 `..\bin\bash.exe`

### 自定义 Node.js 路径

如果 `node.exe` 不在 `PATH` 和上述常见目录中，可设置环境变量 `NODE_BIN` 指向 `node.exe` 的绝对路径。

### 运行测试

```sh
node --test test/plugin.test.js
```
