import { describe, expect, it } from 'vitest';
import { breakable, formatBytes, formatDate, formatHours, formatPeriod, formatRelative, headline, initials, localToday, mexicoToday, firstName } from '@/lib/format';

describe('formatting', () => {
  it('formats calendar dates without timezone drift', () => {
    // Whole: a short date is never split between two lines.
    expect(formatDate('es', '2026-01-01')).toBe('1\u00a0ene\u00a02026');
    expect(formatDate('en', '2026-12-31', 'long')).toBe('December 31, 2026');
    expect(formatDate('es', 'no-date')).toBe('—');
    expect(formatDate('es', null)).toBe('—');
  });
  it('takes today from where the person is, not from UTC', () => {
    const evening = new Date('2026-12-23T01:07:00Z'); // 19:07 of December 22 in central Mexico
    const before = process.env.TZ;
    try {
      process.env.TZ = 'America/Mexico_City';
      expect(localToday(evening)).toBe('2026-12-22');
      process.env.TZ = 'Asia/Tokyo';
      expect(localToday(evening)).toBe('2026-12-23');
      expect(mexicoToday(evening)).toBe('2026-12-22');
      expect(localToday(new Date(2027, 0, 5, 0, 10))).toBe('2027-01-05');
    } finally {
      if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
    }
  });
  it('writes a period as one date when it starts and ends the same day', () => {
    const whole = (date: string) => date.replace(/ /g, '\u00a0');
    expect(formatPeriod('es', '2026-03-03', '2026-06-05')).toBe(`${whole('3 mar 2026')} – ${whole('5 jun 2026')}`);
    expect(formatPeriod('en', '2026-12-22', '2026-12-22')).toBe(whole('Dec 22, 2026'));
    expect(formatPeriod('es', '2026-12-22', null)).toBe(whole('22 dic 2026'));
  });
  it('formats fractional VATH hours', () => {
    expect(formatHours('es', 12.5)).toBe('12.5');
    expect(formatHours('en', '7.25')).toBe('7.25');
    expect(formatHours('es', null)).toBe('0');
  });
  it('formats relative times', () => {
    const now = Date.parse('2026-10-02T12:00:00Z');
    expect(formatRelative('en', '2026-10-02T11:30:00Z', now)).toBe('30 minutes ago');
    expect(formatRelative('es', '2026-10-01T12:00:00Z', now)).toBe('ayer');
  });
  it('builds initials ignoring academic titles', () => {
    expect(initials('Dra. Elena Vázquez')).toBe('EV');
    expect(initials('María Torres')).toBe('MT');
  });
  it('titles a progress entry with its first sentence, cut at a word', () => {
    expect(headline('Entrevisté a tres vendedores. Anoté sus quejas.')).toBe('Entrevisté a tres vendedores');
    expect(headline('  Medí   el tiempo\nde respuesta  ')).toBe('Medí el tiempo de respuesta');
    expect(headline('¿Qué pide el cliente? Lo pregunté.')).toBe('¿Qué pide el cliente?');
    const long = headline('Revisé los correos de los últimos tres meses y clasifiqué cada solicitud según el producto y el tiempo que tardamos en contestar');
    expect(long.length).toBeLessThanOrEqual(91);
    expect(long).toMatch(/ [a-zé]+…$/);
  });
  it('formats file sizes', () => {
    expect(formatBytes(0)).toBe('');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

describe('breakable', () => {
  const shown = (text: string) => breakable(text).replaceAll('\u00ad', '-');
  it('says where a long word may break, in both languages, and leaves the short ones whole', () => {
    expect(shown('Comunicación')).toBe('Comu-ni-ca-ción');
    expect(shown('Communication')).toBe('Commu-ni-ca-tion');
    expect(shown('Automatización de procesos')).toBe('Auto-ma-ti-za-ción de procesos');
    expect(shown('Business Intelligence')).toBe('Business Intelli-gence');
    expect(shown('Análisis de datos')).toBe('Análisis de datos');
  });
});

describe('firstName', () => {
  it('is how to call somebody, also when it starts with an abbreviation', () => {
    expect(['María Torres', '  Ana  Sofía Ruiz ', 'Ma. Guadalupe Pérez', 'J Jesús Díaz', 'Cher', ''].map(firstName)).toEqual(['María', 'Ana', 'Ma. Guadalupe', 'J Jesús', 'Cher', '']);
  });
});
