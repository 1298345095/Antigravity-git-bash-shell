# Git Bash Shell (Windows) — Active Override

This plugin is currently enabled. On Windows, its `PreToolUse` hook automatically executes every `run_command` call inside **Git Bash** (`bash.exe`), overriding the default `Shell: pwsh.` tool description and any PowerShell-specific rules in global `AGENTS.md`.

## Rules While This Plugin Is Enabled

- Write standard POSIX / Bash syntax directly in `run_command` (`ls -la`, `&&`, `2>/dev/null`, shell globs, heredocs `<<'EOF'`, `VAR=val cmd`, etc.).
- Do **not** write PowerShell syntax (`Get-ChildItem`, `$env:VAR`, `Select-Object`, `@'...'@`) and do **not** manually wrap commands in `sh -c`.
- Inside Git Bash, `bash` refers to Git Bash itself. If you explicitly need **WSL**, invoke `wsl.exe` (or `/c/Windows/System32/bash.exe`). If you explicitly need **PowerShell**, invoke `pwsh -NoProfile -Command '...'`.
- Prefix commands with `MSYS_NO_PATHCONV=1` when passing slash-prefixed flags (such as `/c` or `/F`) to native Windows executables so MSYS2 does not rewrite them as paths.
