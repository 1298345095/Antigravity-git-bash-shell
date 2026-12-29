'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  findGitBash,
  isAlreadyWrapped,
  wrapForPowerShell,
} = require('../scripts/wrap-git-bash.js');

const repoRoot = path.resolve(__dirname, '..');
const hookConfigPath = path.join(repoRoot, 'hooks.json');
const runnerCmdPath = path.join(repoRoot, 'scripts', 'run.cmd');

function getHookCommand() {
  const hooks = JSON.parse(fs.readFileSync(hookConfigPath, 'utf8'))['git-bash-run-command'];
  return hooks.PreToolUse[0].hooks[0].command;
}

function envWithoutPath(overrides = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === 'path') delete env[key];
  }
  return { ...env, ...overrides };
}

function runHookViaCmd(payload, env) {
  const command = getHookCommand();
  const comspec = process.env.ComSpec || 'cmd.exe';

  return childProcess.spawnSync(comspec, ['/d', '/c', command], {
    cwd: repoRoot,
    env,
    input: payload,
    encoding: 'utf8',
  });
}

test('hooks.json invokes scripts\\run.cmd', () => {
  const command = getHookCommand();
  assert.equal(command, 'scripts\\run.cmd');
  assert.ok(fs.existsSync(runnerCmdPath));
});

test('wrapForPowerShell keeps commands readable for pwsh and uses base64 only for edge cases', () => {
  const bashPath = 'D:\\Git\\bin\\bash.exe';

  const simple = wrapForPowerShell(`rg -g 'Cargo.toml' crates`, bashPath);
  assert.equal(
    simple,
    `& 'D:\\Git\\bin\\bash.exe' -c 'rg -g ''Cargo.toml'' crates'; exit $LASTEXITCODE`,
  );
  assert.ok(isAlreadyWrapped(simple, bashPath));

  const multiline = wrapForPowerShell("echo 'line 1'\ncat <<'EOF'\nhello\nEOF", bashPath);
  assert.equal(
    multiline,
    "& 'D:\\Git\\bin\\bash.exe' -c @'\necho 'line 1'\ncat <<'EOF'\nhello\nEOF\n'@; exit $LASTEXITCODE",
  );
  assert.ok(isAlreadyWrapped(multiline, bashPath));

  const withDoubleQuotes = wrapForPowerShell('echo "hello world"', bashPath);
  assert.equal(
    withDoubleQuotes,
    `& 'D:\\Git\\bin\\bash.exe' -c 'echo "hello world"'; exit $LASTEXITCODE`,
  );
  assert.ok(isAlreadyWrapped(withDoubleQuotes, bashPath));

  const multilineWithDoubleQuotes = wrapForPowerShell('echo "line 1"\necho \'line 2\'', bashPath);
  assert.equal(
    multilineWithDoubleQuotes,
    "& 'D:\\Git\\bin\\bash.exe' -c @'\necho \"line 1\"\necho 'line 2'\n'@; exit $LASTEXITCODE",
  );
  assert.ok(isAlreadyWrapped(multilineWithDoubleQuotes, bashPath));

  const withTrailingBackslash = wrapForPowerShell('echo a\\', bashPath);
  assert.equal(
    withTrailingBackslash,
    `& 'D:\\Git\\bin\\bash.exe' -c 'echo a\\'; exit $LASTEXITCODE`,
  );
  assert.ok(isAlreadyWrapped(withTrailingBackslash, bashPath));

  const withTerminator = wrapForPowerShell("cat <<'EOF'\n'@\nEOF", bashPath);
  assert.equal(
    withTerminator,
    "& 'D:\\Git\\bin\\bash.exe' -c 'cat <<''EOF''\n''@\nEOF'; exit $LASTEXITCODE",
  );
  assert.ok(isAlreadyWrapped(withTerminator, bashPath));

  const withCurlyQuotes = wrapForPowerShell('echo "it\u2019s \u2018ok\u2019"', bashPath);
  assert.equal(
    withCurlyQuotes,
    `& 'D:\\Git\\bin\\bash.exe' -c 'echo "it\u2019\u2019s \u2018\u2018ok\u2019\u2019"'; exit $LASTEXITCODE`,
  );
  assert.ok(isAlreadyWrapped(withCurlyQuotes, bashPath));

  const withCarriageReturn = wrapForPowerShell('echo 1\r\necho 2', bashPath);
  assert.match(withCarriageReturn, /source <\(printf %s [A-Za-z0-9+/=]+ \| base64 -d\)/);

  const withNullByte = wrapForPowerShell('echo a\0b', bashPath);
  assert.match(withNullByte, /source <\(printf %s /);
});

test('hook command executes via cmd.exe with PATH and cleans NODE_OPTIONS', { skip: process.platform !== 'win32' }, () => {
  const currentPath = process.env.PATH || process.env.Path || '';
  const env = envWithoutPath({
    PATH: [path.dirname(process.execPath), currentPath].filter(Boolean).join(path.delimiter),
    NODE_OPTIONS: '--definitely-not-a-valid-node-option',
  });
  delete env.NODE_BIN;

  const payload = JSON.stringify({
    toolCall: {
      name: 'run_command',
      args: { CommandLine: `rg -g 'Cargo.toml' crates` },
    },
  });

  const result = runHookViaCmd(payload, env);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');

  const output = JSON.parse(result.stdout);
  if (findGitBash()) {
    assert.equal(output.decision, 'allow');
    assert.match(output.overwrite.CommandLine, / -c 'rg -g ''Cargo.toml'' crates'; exit \$LASTEXITCODE$/);
  } else {
    assert.deepEqual(output, {});
  }
});

test('hook command falls back to NODE_BIN when node is missing from PATH', { skip: process.platform !== 'win32' }, () => {
  const env = envWithoutPath({
    PATH: '',
    NODE_BIN: process.execPath,
    NODE_OPTIONS: '--definitely-not-a-valid-node-option',
  });

  const result = runHookViaCmd(
    JSON.stringify({ toolCall: { name: 'run_command', args: { CommandLine: 'pwd' } } }),
    env,
  );

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  if (findGitBash()) {
    assert.equal(output.decision, 'allow');
    assert.match(output.overwrite.CommandLine, / -c 'pwd'; exit \$LASTEXITCODE$/);
  } else {
    assert.deepEqual(output, {});
  }
});

test('hook command falls back to APPDATA fnm alias when PATH has no node', { skip: process.platform !== 'win32' }, (t) => {
  const fakeAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'git-bash-shell-fnm-'));
  t.after(() => fs.rmSync(fakeAppData, { recursive: true, force: true }));

  const fnmDefaultDir = path.join(fakeAppData, 'fnm', 'aliases', 'default');
  fs.mkdirSync(fnmDefaultDir, { recursive: true });
  fs.copyFileSync(process.execPath, path.join(fnmDefaultDir, 'node.exe'));

  const env = envWithoutPath({
    PATH: '',
    APPDATA: fakeAppData,
    USERPROFILE: fakeAppData,
    LOCALAPPDATA: fakeAppData,
    NODE_OPTIONS: '--definitely-not-a-valid-node-option',
  });
  delete env.NODE_BIN;
  delete env.FNM_DIR;
  delete env.NVM_SYMLINK;
  delete env.VOLTA_HOME;
  delete env.ProgramFiles;

  const result = runHookViaCmd(
    JSON.stringify({ toolCall: { name: 'run_command', args: { CommandLine: 'pwd' } } }),
    env,
  );

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  if (findGitBash()) {
    assert.equal(output.decision, 'allow');
  } else {
    assert.deepEqual(output, {});
  }
});

test('wrapped commands execute identically in pwsh', { skip: process.platform !== 'win32' }, () => {
  const bashPath = findGitBash();
  if (!bashPath) return;

  if (childProcess.spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).status !== 0) {
    return;
  }

  const cases = [
    `echo 'single' && printf '%s\\n' ok`,
    `echo "double quoted" && echo 'single'`,
    `echo "escaped \\"quote\\" and \\\\backslash\\\\"`,
    `echo "it\u2019s \u2018ok\u2019"`,
    `echo a\\`,
    "cat <<'EOF'\nhello 'single' \\back\\\nEOF",
    "cat <<'EOF'\n'@\nEOF",
    `echo "中文测试"\nexit 42`,
  ];

  for (const commandLine of cases) {
    const wrapped = wrapForPowerShell(commandLine, bashPath);
    const expected = childProcess.spawnSync(bashPath, ['-c', commandLine], {
      encoding: 'utf8',
    });
    const actual = childProcess.spawnSync('pwsh', ['-NoProfile', '-Command', wrapped], {
      encoding: 'utf8',
    });

    assert.equal(actual.status, expected.status, `[pwsh] exit code mismatch for: ${commandLine}`);
    assert.equal(actual.stdout, expected.stdout, `[pwsh] stdout mismatch for: ${commandLine}`);
    assert.equal(actual.stderr, expected.stderr, `[pwsh] stderr mismatch for: ${commandLine}`);
  }
});
