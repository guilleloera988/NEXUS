import type { ZodError } from 'zod';
import type { ActionState } from './action-state';
import { dictionaries } from './i18n';

const messages: Record<string, string> = dictionaries.es.errors;

/** The first rule an input broke (schemas.ts) as a message key: its own message when it has one, else what the value needs. */
export function schemaError(error: ZodError): Pick<ActionState, 'error' | 'field' | 'limit'> {
  const issue = error.issues[0];
  const field = issue?.path.map(String).join('.') || undefined;
  if (!issue) return { error: 'invalid_data' };
  if (issue.message in messages) return { error: issue.message, field };
  if (issue.code === 'too_small') {
    const limit = Number(issue.minimum);
    if (issue.origin === 'string') return limit > 1 ? { error: 'too_short', field, limit } : { error: 'field_required', field };
    if (issue.origin === 'number') return { error: 'too_low', field, limit };
  }
  if (issue.code === 'too_big') {
    const limit = Number(issue.maximum);
    if (issue.origin === 'string') return { error: 'too_long', field, limit };
    if (issue.origin === 'number') return { error: 'too_high', field, limit };
    if (issue.origin === 'array') return { error: 'too_many', field, limit };
  }
  return { error: field ? 'invalid_field' : 'invalid_data', field };
}
