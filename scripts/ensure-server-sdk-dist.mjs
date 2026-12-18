import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const sdkRoot = path.resolve(process.cwd(), 'node_modules/@randseed/server-sdk');
const distEntry = path.join(sdkRoot, 'node/dist/index.js');
const tsconfigPath = path.join(sdkRoot, 'node/tsconfig.json');

if (fs.existsSync(sdkRoot) && !fs.existsSync(distEntry) && fs.existsSync(tsconfigPath)) {
  const tscBin = path.resolve(process.cwd(), 'node_modules/.bin/tsc');
  try {
    execFileSync(tscBin, ['--project', tsconfigPath, '--noEmitOnError', 'false'], {
      stdio: 'pipe',
    });
  } catch {
    // TypeScript 7 emits JS + .d.ts even if Buffer<ArrayBufferLike> strictness warns; verify output exists.
    if (!fs.existsSync(distEntry)) {
      throw new Error('Failed to build @randseed/server-sdk/node/dist/index.js');
    }
  }
}
