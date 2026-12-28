// Prepares dist/ for the Android app. The Android packer unpacks and renames files that end in .gz, so the maps get their own ending.
import { readdirSync, renameSync, rmSync } from 'node:fs';
for (const f of readdirSync('dist/terrain')) if (f.endsWith('.bin.gz')) renameSync('dist/terrain/' + f, 'dist/terrain/' + f.replace('.bin.gz', '.ground'));
for (const f of ['share.jpg', 'net.html']) rmSync('dist/' + f, { force: true });
