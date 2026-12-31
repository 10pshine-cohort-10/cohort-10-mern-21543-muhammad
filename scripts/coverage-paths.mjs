import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Both runners execute inside a workspace. SonarScanner runs at the repository root.
for (const workspace of ['client', 'server']) {
  const file = path.join(workspace, 'coverage', 'lcov.info');
  const report = await readFile(file, 'utf8');
  if (!/^SF:/m.test(report)) throw new Error('Empty coverage report: ' + file);
  const normalized = report.replace(/^SF:([^\r\n]+)/gm, (_, source) =>
    'SF:' + path.relative('.', path.resolve(workspace, source)).split(path.sep).join('/'));
  await writeFile(file, normalized);
}
