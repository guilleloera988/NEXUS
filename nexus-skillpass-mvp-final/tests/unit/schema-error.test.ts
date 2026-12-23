import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { errorText } from '@/components/ui/form';
import en from '@/lib/i18n/en';
import es from '@/lib/i18n/es';
import { schemaError } from '@/lib/schema-error';
import { applySchema, incidentSchema, loginSchema, resetSchema, studentProfileSchema, taskSchema, vathSchema } from '@/lib/schemas';

const ID = '40000000-0000-4000-8000-000000000001';
const refused = (schema: ZodType, value: unknown) => {
  const result = schema.safeParse(value);
  if (result.success) throw new Error('accepted');
  return schemaError(result.error);
};
const said = (schema: ZodType, value: unknown, label?: string, t = es) => errorText(t, { ok: false, at: 1, ...refused(schema, value), label });

/* H36 of the general rehearsal: «Revisa el campo: motivación.» named no field on the screen, nor what was wrong with it. */
describe('schemaError', () => {
  const vath = { challenge_id: ID, activity_date: '2026-12-01', activity: 'Análisis', description: 'Revisé los registros.', hours: '2' };

  it('says what the value needs, with the name the field has on screen', () => {
    expect(said(applySchema, { challenge_id: ID, motivation: 'Porque soy el mejor' })).toBe('Escribe al menos 20 caracteres en «¿Por qué quieres participar?».');
    expect(said(applySchema, { challenge_id: ID, motivation: 'x'.repeat(2001) })).toBe('Escribe máximo 2,000 caracteres en «¿Por qué quieres participar?».');
    expect(said(vathSchema, { ...vath, description: 'Corto' }, 'Descripción del trabajo realizado')).toBe('Escribe al menos 10 caracteres en «Descripción del trabajo realizado».');
    expect(said(vathSchema, { ...vath, hours: '0.1' }, 'Horas aplicadas')).toBe('En «Horas aplicadas» pon 0.25 o más.');
    expect(said(vathSchema, { ...vath, hours: '17' }, 'Horas aplicadas')).toBe('En «Horas aplicadas» pon 16 o menos.');
    expect(said(incidentSchema, { category: 'other', description: 'no' }, 'Description', en)).toBe('Write at least 10 characters in “Description”.');
  });

  it('an empty field is asked for, and a list says how many it takes', () => {
    expect(said(taskSchema, { challenge_id: ID, title: '   ' }, 'Tarea')).toBe('Escribe al menos 2 caracteres en «Tarea».');
    expect(said(studentProfileSchema, { full_name: ' ' }, 'Nombre completo')).toBe('Completa «Nombre completo».');
    const seven = ['software', 'data', 'ai', 'design', 'marketing', 'operations', 'finance'];
    expect(said(studentProfileSchema, { full_name: 'Ana', interests: seven }, 'Áreas de interés')).toBe('En «Áreas de interés» elige máximo 6.');
  });

  it('keeps the message a rule has of its own, and only then the general one', () => {
    expect(refused(resetSchema, { password: 'corta', confirm: 'corta' })).toEqual({ error: 'weak_password', field: 'password' });
    expect(refused(resetSchema, { password: 'una-larga-1234', confirm: 'otra' })).toEqual({ error: 'password_mismatch', field: 'confirm' });
    expect(said(loginSchema, { email: 'ana', password: 'x' }, 'Correo electrónico')).toBe('Revisa «Correo electrónico».');
    expect(said(applySchema, 'no es un formulario')).toBe('Datos inválidos.');
  });
});
