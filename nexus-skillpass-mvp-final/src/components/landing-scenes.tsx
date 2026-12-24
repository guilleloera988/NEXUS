import type { CSSProperties } from 'react';
import { BadgeCheck, Check } from 'lucide-react';
import type { Messages } from '@/lib/i18n';
import { CompetencyHive } from './competency-hive';
import { BrandMark } from './ui/brand';
import { HexIcon } from './ui/primitives';

/*
 * What each visitor gets, shown instead of told: pieces of the real screens with the demo's people. They are pictures
 * (aria-hidden): the text next to them says the same.
 */
const FRAME = 'relative rounded-[10px] border border-gold-500/60 bg-ink-900 p-5 text-white shadow-[0_30px_80px_-40px_rgb(227_200_79/0.55)] sm:p-7';
const n = (i: number) => ({ '--n': i }) as CSSProperties;

function Credential({ t }: { t: Messages }) {
  const S = t.landing.scenes.student;
  return (
    <div className={FRAME}>
      <div className="flex items-center gap-3">
        <BrandMark size={44} />
        <p className="font-display text-xl font-bold tracking-wide">SKILL<span className="gold-text">PASS</span></p>
        <span className="ml-auto rounded-[3px] border border-ink-600 px-2 py-0.5 text-xs text-ink-300">{t.landing.scenes.example}</span>
      </div>
      <p className="mt-6 font-display text-3xl font-bold leading-none">María Torres</p>
      <p className="mt-2 text-ink-300">{S.project}</p>
      <div className="mt-6 flex items-center gap-4 border-y border-ink-700 py-4">
        <span className="figure text-5xl leading-none text-gold-400">34</span>
        <span className="text-[15px] leading-snug">{S.hours}</span>
      </div>
      <CompetencyHive dark cells={t.landing.sample.competencies.map((c) => ({ key: c, label: c, state: 'verified' }))} className="mx-auto mt-6 sm:[--lado:6.25rem] [&>li[data-state=empty]]:bg-ink-800" />
      <p className="mt-6 flex items-center gap-2.5 text-[15px]"><BadgeCheck className="size-5 shrink-0 text-gold-400" /> {S.checked}</p>
    </div>
  );
}

function Review({ t }: { t: Messages }) {
  const S = t.landing.scenes.company;
  return (
    <div className={FRAME}>
      <div className="flex items-center gap-3.5">
        <span className="hex grid h-12 place-items-center bg-gold-400 font-display font-bold text-ink-950">DR</span>
        <div><p className="font-display text-xl font-bold leading-tight">Diego Ramírez</p><p className="text-[15px] text-ink-300">{S.sent}</p></div>
      </div>
      <ul className="mt-6 space-y-2.5">
        {S.items.map((item, i) => (
          <li key={item.what} className="subir flex items-center gap-3 rounded-[6px] bg-ink-800 px-4 py-3" style={n(i + 1)}>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{item.what}</span><span className="block text-sm text-ink-300">{item.detail}</span></span>
            <span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-gold-400"><Check className="size-4" strokeWidth={3} /> {item.answer}</span>
          </li>
        ))}
      </ul>
      <p className="mt-6 flex items-baseline justify-between gap-3 text-[15px]"><span className="text-ink-300">{S.rate}</span> <span className="font-semibold">{S.level}</span></p>
      <div className="mt-3 flex items-center gap-1.5">
        {[1, 2, 3, 4, 5].map((level) => (
          <span key={level} className={`hex celda grid h-12 place-items-center font-display text-lg font-bold ${level <= 4 ? 'bg-gold-400 text-ink-950' : 'bg-ink-700 text-ink-300'}`} style={n(level + 3)}>{level}</span>
        ))}
      </div>
    </div>
  );
}

function Group({ t }: { t: Messages }) {
  const S = t.landing.scenes.university;
  return (
    <div className={FRAME}>
      <p className="font-display text-xl font-bold">{S.title}</p>
      <ul className="mt-5">
        {S.students.map((s, i) => (
          <li key={s.name} className="subir border-t border-ink-700 py-3.5" style={n(i + 1)}>
            <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{s.name}</span><span className={`text-sm ${s.alert ? 'font-bold text-gold-400' : 'text-ink-300'}`}>{s.state}</span></div>
            <div className="mt-2 flex items-center gap-3">
              <span className="relative h-0.5 flex-1 bg-ink-700"><span className="crecer absolute inset-y-0 left-0 block bg-gold-400" style={{ width: `${s.pct}%` }} /></span>
              <span className="figure w-12 text-right text-gold-400">{s.hours} h</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-3 border-t border-ink-700 pt-4 text-[15px]"><HexIcon tone="gold" className="h-7"><Check className="size-3.5" strokeWidth={3.5} /></HexIcon> {S.foot}</p>
    </div>
  );
}

export function HeroScene({ role, t }: { role: 'student' | 'company' | 'university'; t: Messages }) {
  const Scene = { student: Credential, company: Review, university: Group }[role];
  return <div aria-hidden className="mx-auto w-full max-w-[34rem]"><Scene t={t} /></div>;
}
