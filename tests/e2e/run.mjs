import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const edge = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const scripts = ['garage', 'health', 'assistant', 'passport', 'storage-race', 'release'];
if (process.platform === 'win32' && existsSync(edge)) scripts.unshift('smoke');

for (const name of scripts) {
  const result = await new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, [resolve(import.meta.dirname, name + '.mjs')], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', code => resolveResult(code ?? 1));
  });
  if (result !== 0) process.exitCode = 1;
}
