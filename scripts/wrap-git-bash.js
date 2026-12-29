'use strict';

const fs = require('node:fs');
const path = require('node:path');

const CANDIDATE_GIT_BASH_PATHS = [
  'C:\\Program Files\\Git\\bin\\bash.exe',
  'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
  'C:\\Git\\bin\\bash.exe',
  'D:\\Git\\bin\\bash.exe',
];

const HERE_STRING_TERMINATOR_RE = /(?:^|\n)'@/;

function isFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function findGitBash() {
  const envOverride = process.env.ANTIGRAVITY_GIT_BASH;
  if (envOverride && isFile(envOverride)) {
    return envOverride;
  }

  for (const candidate of CANDIDATE_GIT_BASH_PATHS) {
    if (isFile(candidate)) {
      return candidate;
    }
  }

  const pathEntries = (process.env.PATH || '').split(path.delimiter);
  for (const rawDir of pathEntries) {
    const dir = rawDir.trim().replace(/[\\/]+$/, '');
    if (!dir) {
      continue;
    }
    const normalized = dir.toLowerCase();
    if (normalized.includes('system32')) {
      continue;
    }
    const siblingBash = path.join(dir, 'bash.exe');
    const siblingSh = path.join(dir, 'sh.exe');
    if (isFile(siblingSh) && isFile(siblingBash)) {
      return siblingBash;
    }
    if (normalized.endsWith('\\cmd') && isFile(path.join(dir, 'git.exe'))) {
      const binBash = path.join(path.dirname(dir), 'bin', 'bash.exe');
      if (isFile(binBash)) {
        return binBash;
      }
    }
  }

  return null;
}

function isAlreadyWrapped(commandLine, bashPath) {
  const trimmed = commandLine.trimStart();
  const escapedBashPath = bashPath.replace(/'/g, "''");
  return (
    trimmed.startsWith(`& '${escapedBashPath}' -c `) ||
    trimmed.startsWith(`& "${bashPath}" -c `)
  );
}

function hasUnsafeNativeArgChars(commandLine) {
  return /["\r\0]/.test(commandLine) || commandLine.endsWith('\\');
}

function canUseSingleQuotedString(commandLine) {
  return !hasUnsafeNativeArgChars(commandLine) && !commandLine.includes('\n');
}

function canUseHereString(commandLine) {
  return !hasUnsafeNativeArgChars(commandLine) && !HERE_STRING_TERMINATOR_RE.test(commandLine);
}

function wrapForPowerShell(commandLine, bashPath) {
  const psBashPath = bashPath.replace(/'/g, "''");
  if (canUseSingleQuotedString(commandLine)) {
    const escapedCommand = commandLine.replace(/'/g, "''");
    return `& '${psBashPath}' -c '${escapedCommand}'; exit $LASTEXITCODE`;
  }
  if (canUseHereString(commandLine)) {
    return `& '${psBashPath}' -c @'\n${commandLine}\n'@; exit $LASTEXITCODE`;
  }
  const encoded = Buffer.from(commandLine, 'utf8').toString('base64');
  return `& '${psBashPath}' -c 'source <(printf %s ${encoded} | base64 -d)'; exit $LASTEXITCODE`;
}

function emit(payload) {
  process.stdout.write(JSON.stringify(payload));
}

function main() {
  if (process.platform !== 'win32') {
    emit({});
    return;
  }

  try {
    const raw = fs.readFileSync(0, 'utf8');
    if (!raw.trim()) {
      emit({});
      return;
    }

    const event = JSON.parse(raw);
    const toolCall = event && event.toolCall;
    if (!toolCall || toolCall.name !== 'run_command') {
      emit({});
      return;
    }

    const commandLine = toolCall.args && toolCall.args.CommandLine;
    if (typeof commandLine !== 'string' || commandLine.trim().length === 0) {
      emit({});
      return;
    }

    const bashPath = findGitBash();
    if (!bashPath || isAlreadyWrapped(commandLine, bashPath)) {
      emit({});
      return;
    }

    emit({
      decision: 'allow',
      overwrite: {
        CommandLine: wrapForPowerShell(commandLine, bashPath),
      },
    });
  } catch {
    emit({});
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  canUseHereString,
  canUseSingleQuotedString,
  findGitBash,
  isAlreadyWrapped,
  wrapForPowerShell,
};
