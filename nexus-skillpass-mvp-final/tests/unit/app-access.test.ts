import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const APP = join(process.cwd(), 'src/app/(app)');

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? pages(path) : name === 'page.tsx' ? [path] : [];
  });
}

// A layout does not stop the page under it from rendering, and it does not run again on client navigation.
// So every signed-in page runs the sign-in, onboarding, legal and second-factor checks itself.
describe('signed-in pages check access themselves', () => {
  const files = pages(APP);

  it('finds the signed-in pages', () => {
    expect(files.length).toBeGreaterThan(15);
  });

  it.each(files.map((f) => [f.slice(APP.length + 1), f]))('%s', (_name, file) => {
    const source = readFileSync(file, 'utf8');
    // A page that only redirects elsewhere reads nothing, so it needs no check.
    const redirectOnly = /export default function \w+\(\) \{\s*redirect\('[^']+'\);\s*\}/.test(source);
    if (redirectOnly) return;
    expect(source).toMatch(/await requireMe\(\)/);
    expect(source).not.toMatch(/\bgetMe\(\)/);
  });

  it('the layout uses the same checks', () => {
    expect(readFileSync(join(APP, 'layout.tsx'), 'utf8')).toMatch(/await requireMe\(\)/);
  });
});
