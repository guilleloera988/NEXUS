import type { Instrumentation } from 'next';

/** Server errors Next.js catches (rendering, route handlers, actions, proxy) go to the error log (lib/server/error-log.ts). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { recordRequestError } = await import('./lib/server/error-log');
  await recordRequestError(error, request, context);
};
