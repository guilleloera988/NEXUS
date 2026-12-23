import { expect, type Page } from '@playwright/test';

export const PERSONA_BUTTON = {
  student: 'Entrar como María',
  company: 'Entrar como Laura',
  supervisor: 'Entrar como Carlos',
  university: 'Entrar como Dra. Vázquez',
  admin: 'Entrar como Equipo AINDEV',
} as const;
export const ROLE_LABEL = { student: 'Estudiante', company: 'Empresa', supervisor: 'Supervisor', university: 'Universidad', admin: 'Admin AINDEV' } as const;
export type Persona = keyof typeof PERSONA_BUTTON;

let visitors = 0;
/**
 * Starts a fresh, isolated DEMO scenario as the given persona. Each one is another visitor with an address of its own:
 * from a single one the local DEMO admits 30 entries a minute (LIMITS.demoLocal), and a fast run makes more.
 */
export async function enterDemo(page: Page, persona: Persona) {
  visitors += 1;
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.0.${visitors >> 8}.${visitors & 255}` });
  await page.goto('/demo');
  await page.getByRole('button', { name: PERSONA_BUTTON[persona] }).click();
  await page.waitForURL('**/dashboard', { timeout: 120_000 });
}

/** Switches persona inside the same scenario using the DEMO bar. */
export async function switchTo(page: Page, persona: Persona) {
  const bar = page.getByText('Cambiar de persona:').locator('..');
  await bar.getByRole('button', { name: ROLE_LABEL[persona], exact: true }).click();
  await expect(bar.getByRole('button', { name: ROLE_LABEL[persona], exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForURL('**/dashboard');
}

/** Collects console errors and uncaught exceptions; tests assert the list stays empty. */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Failed loads are reported with their URL by the response listener below.
    if (/Download the React DevTools|\[HMR\]|\[Fast Refresh\]|Failed to load resource/.test(text)) return;
    errors.push(`${page.url()} → ${text.slice(0, 400)}`);
  });
  page.on('pageerror', (error) => errors.push(`${page.url()} → uncaught ${error.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`${page.url()} → HTTP ${res.status()} ${res.request().method()} ${res.url()}`);
  });
  return errors;
}

/** A calendar day counted from today in central Mexico, where the tests' browser is; in the evening UTC is already tomorrow. */
export const isoDate = (offsetDays: number) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return new Date(Date.parse(today) + offsetDays * 86_400_000).toISOString().slice(0, 10);
};

/** Minimal valid PDF so the server's content sniffing accepts it. */
export const SAMPLE_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n'
  + '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, '').split(/\r\n/).filter(Boolean);
  const cells = (line: string) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"').replace(/^'/, ''));
  const [header, ...rows] = lines.map(cells);
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}
