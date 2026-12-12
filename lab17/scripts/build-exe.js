import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { exec } from '@yao-pkg/pkg';

await mkdir('dist', { recursive: true });
await build({ entryPoints: ['bin/my-cli.js'], outfile: 'dist/my-cli.cjs', bundle: true, format: 'cjs', platform: 'node', target: 'node22' });
await exec(['dist/my-cli.cjs', '--target', 'node22-win-x64', '--output', 'dist/my-cli.exe', '--no-bytecode', '--public-packages', '*', '--public']);
