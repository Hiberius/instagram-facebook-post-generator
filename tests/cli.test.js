import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, symlink } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryFolder } from './helpers.js';

const CLI = fileURLToPath(new URL('../cli/index.js', import.meta.url));
const run = async (t, ...args) => {
  const cwd = await temporaryFolder(t);
  return new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], { cwd, timeout: 30_000 }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
  });
};

test('the first start after a download builds the interface, from any folder', { timeout: 40_000 }, async (t) => {
  const [copy, elsewhere] = [await temporaryFolder(t), await temporaryFolder(t)];
  const project = path.dirname(path.dirname(CLI));
  for (const name of ['cli', 'engine', 'fonts', 'server', 'web', 'package.json', 'vite.config.js']) await cp(path.join(project, name), path.join(copy, name), { recursive: true });
  await symlink(path.join(project, 'node_modules'), path.join(copy, 'node_modules'), 'junction');
  const child = spawn(process.execPath, [path.join(copy, 'cli', 'index.js'), '--port', '4870', '--no-open'], { cwd: elsewhere });
  const closed = once(child, 'exit');
  try {
    const url = await new Promise((resolve, reject) => {
      let output = '';
      const read = (chunk) => {
        output += chunk;
        const ready = output.match(/Ready: (\S+)/);
        if (ready) resolve(ready[1]);
      };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      closed.then(() => reject(new Error(output)));
    });
    const html = await (await fetch(url)).text();
    const [, script] = html.match(/<script[^>]+src="([^"]+)"/);
    assert.equal((await fetch(new URL(script, url))).status, 200);
  } finally {
    // Windows does not delete the folder of a program that is still running.
    child.kill();
    await closed;
  }
});

test('--help explains the options', async (t) => {
  const { code, stdout } = await run(t, '--help');
  assert.equal(code, 0);
  assert.match(stdout, /--formats.*portrait/);
});

test('mistakes are explained in one line, without a stack trace', async (t) => {
  const cases = [
    [['example.com', '--formats', 'poster'], /Unknown format "poster"/],
    [['example.com', '--type', 'gif'], /--type must be png or jpg/],
    [['example.com', '--posts', '0'], /--posts must be a number between 1 and 300/],
    [['--port', '80'], /--port must be a number/],
    [['http://127.0.0.1/'], /private network/],
    [['http://192.168.1.1/admin'], /private network/],
    [['file:///etc/passwd'], /does not look like a website/],
  ];
  await Promise.all(cases.map(async ([args, message]) => {
    const { code, stderr } = await run(t, ...args);
    assert.equal(code, 1, args.join(' '));
    assert.match(stderr, message);
    assert.doesNotMatch(stderr, /\n\s+at /);
  }));
});
