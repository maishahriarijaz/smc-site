// Cross-platform Node + jsdom test runner (runs all phase5 behaviour & static suites).
// Usage: node tests/run_all.mjs
import path from 'node:path'; import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const SUITES = [
  'tests/phase5/test_media_sign.mjs',
  'tests/phase5/test_imgbb_upload.mjs',
  'tests/phase5/test_admin_xlsx.mjs',
  'tests/phase5/test_pages.mjs',
  'tests/phase5/test_student_exams.mjs',
  'tests/phase5/test_exam_screen.mjs',
  'tests/phase5/test_admin_exams.mjs',
  'tests/phase5/test_mcq_redirect.mjs',
  'tests/phase5/test_security_and_sql.mjs',
];

let failed = 0;
for (const suite of SUITES) {
  console.log(`\n=== ${suite} ===`);
  const r = spawnSync(process.execPath, ['--no-warnings', path.join(ROOT, suite)], {
    cwd: ROOT,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: process.env.ELECTRON_RUN_AS_NODE || '1' },
    encoding: 'utf8',
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) {
    console.error(`FAILED: ${suite} (exit ${r.status})`);
    failed++;
  }
}

console.log(`\n=== Summary: ${SUITES.length - failed}/${SUITES.length} suites passed ===`);
process.exit(failed ? 1 : 0);
