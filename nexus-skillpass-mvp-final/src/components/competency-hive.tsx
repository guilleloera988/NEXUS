import type { CSSProperties } from 'react';
import { breakable } from '@/lib/format';

export interface HiveCell { key: string; label: string; level?: number; state: 'verified' | 'declared' | 'empty' }

/** The cells of a hive with no row left halfway, when rows of `long` cells and of one less take turns: at least one of each. */
export function hiveSize(count: number, long: number) {
  let size = 2 * long - 1;
  for (let row = long; size < count; row = 2 * long - 1 - row) size += row;
  return size;
}

/**
 * The student's honeycomb: each competency a company verified is a cell full of gold; the declared ones are only
 * outlined, waiting for a challenge. It reads as a plain list for screen readers. Empty cells complete the last row,
 * which is not the same one on phones (3 + 2) and on wider screens (4 + 3).
 */
export function CompetencyHive({ cells, label, levelLabel, dark = false, className = '' }: {
  cells: HiveCell[]; label?: string; levelLabel?: string; dark?: boolean; className?: string;
}) {
  const [wide, phone] = [hiveSize(cells.length, 4), hiveSize(cells.length, 3)];
  const empty = Array.from({ length: Math.max(wide, phone) - cells.length }, (_, i): HiveCell => ({ key: `vacia-${i}`, label: '', state: 'empty' }));
  const all = [...cells, ...empty];
  return (
    <ul aria-label={label} className={`panal-celdas ${dark ? 'panal-celdas-negra' : ''} ${className}`}>
      {all.map((c, i) => (
        <li key={c.key} data-state={c.state} aria-hidden={c.state === 'empty' ? true : undefined}
          className={`celda ${i >= phone ? 'max-[30rem]:hidden' : ''} ${i >= wide ? 'min-[30rem]:hidden' : ''}`} style={{ '--n': i } as CSSProperties}>
          {c.state !== 'empty' && (
            <span>
              {c.level ? <strong className="figure" aria-hidden>{c.level}</strong> : null}
              {breakable(c.label)}{c.level ? <span className="sr-only">, {levelLabel} {c.level}</span> : null}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
