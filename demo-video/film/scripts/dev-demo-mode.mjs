// Starts the BurnRoute web app locally in demo mode (Clerk off) for video captures.
// Blank Clerk vars in the process env win over .env.development.local, so no sign-in is needed.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '../../../triaggent/apps/web');
const env = { ...process.env, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '', CLERK_SECRET_KEY: '' };
const p = spawn(process.execPath, [path.join(web, 'node_modules/next/dist/bin/next'), 'dev', '-p', '3000'], { cwd: web, env, stdio: 'inherit' });
p.on('exit', (c) => process.exit(c ?? 0));
