#!/usr/bin/env node
// Fetches the needed folders of web-platform-tests at the fixed commit of run.mjs and makes the official list of tests:     node wpt/fetch.mjs FOLDER [A,B or all]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { COMMIT, FOLDERS } from './run.mjs';

const [to, some] = process.argv.slice(2), folders = some ? some.split(',') : FOLDERS;
if (!to) { console.error('needed: a folder'); process.exit(2) }
mkdirSync(to, { recursive: true });
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: to, stdio: ['ignore', 'ignore', 'inherit'] });
if (!existsSync(join(to, '.git'))) { run('git', 'init', '-q'); run('git', 'remote', 'add', 'origin', 'https://github.com/web-platform-tests/wpt.git') }
// The server, the parts that tests share, and what the tests in these folders take from others.
if (some !== 'all') run('git', 'sparse-checkout', 'set', '--cone', 'tools', 'docs', 'resources', 'common', 'interfaces', 'images', 'media', 'fonts', 'html/resources', 'websockets', ...folders);
run('git', 'fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', COMMIT);
run('git', 'checkout', '-q', 'FETCH_HEAD');
run('python3', 'wpt', 'manifest', '--no-download');
