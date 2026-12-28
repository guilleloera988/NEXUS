// Prints the SQL that makes the public demo restart itself (supabase/demo/restart.sql + supabase/seed.sql).
// Run it ONLY in the demo project:  node scripts/demo-restart.mjs | psql "$DEMO_DB_URL"
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const supabaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase');

export async function demoRestartSql() {
  const [restart, seed] = await Promise.all(['demo/restart.sql', 'seed.sql'].map((file) => readFile(path.join(supabaseDir, file), 'utf8')));
  // The seed starts by checking that the demo accounts exist, in a block of its own: here they always do.
  const [, statements] = seed.split(/^end \$\$;$/m);
  if (!statements || seed.split(/^do \$\$$/m).length !== 2) throw new Error('supabase/seed.sql no longer has exactly one DO block at the start.');
  if (statements.includes('$restart$')) throw new Error('supabase/seed.sql cannot contain $restart$.');
  if (restart.split('  -- @seed\n').length !== 2) throw new Error('supabase/demo/restart.sql needs one "-- @seed" line.');
  return restart.replace('  -- @seed\n', () => statements.trim() + '\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.stdout.write(await demoRestartSql());
