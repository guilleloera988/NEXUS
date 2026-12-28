import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CompetencyHive, hiveSize, type HiveCell } from '@/components/competency-hive';

/** How many cells the last row has, when rows of `long` and `long - 1` take turns. */
const lastRow = (size: number, long: number) => { let row = long; while (size > row) { size -= row; row = 2 * long - 1 - row; } return [size, row]; };
const cells = (n: number): HiveCell[] => Array.from({ length: n }, (_, i) => ({ key: `c${i}`, label: `Competencia ${i}`, state: 'verified', level: 4 }));

describe('the competency hive', () => {
  it('never leaves a row halfway, on a computer or on a phone', () => {
    for (const long of [4, 3]) for (let count = 0; count <= 30; count++) {
      const size = hiveSize(count, long);
      const [has, fits] = lastRow(size, long);
      expect(size, `${count} cells, rows of ${long}`).toBeGreaterThanOrEqual(count);
      expect(has, `${count} cells, rows of ${long}`).toBe(fits);
    }
  });

  it('shows every competency and marks the filler as decoration', () => {
    const html = renderToStaticMarkup(createElement(CompetencyHive, { cells: cells(8), label: 'Sus competencias', levelLabel: 'Nivel' }));
    expect(html.match(/data-state="verified"/g)).toHaveLength(8);
    // 8 fill a phone (3 + 2 + 3); a wider screen needs three more (4 + 3 + 4).
    expect(html.match(/aria-hidden="true" class="celda max-\[30rem\]:hidden/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Sus competencias"');
  });
});
