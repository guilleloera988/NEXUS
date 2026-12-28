'use client';

import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { fmt } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/client';
import { Dialog, WhatsAppIcon } from './ui/interactive';

const row = 'flex w-full items-center gap-4 py-3.5 text-left transition hover:bg-gold-50';

function Way({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <>
      <span aria-hidden className="hex grid h-11 shrink-0 place-items-center bg-ink-950 text-gold-400">{icon}</span>
      <span className="min-w-0"><span className="block font-bold text-ink-950">{title}</span><span className="block text-sm text-ink-600">{text}</span></span>
    </>
  );
}

/** Every way out for a credential in one place, each with what it is for. LinkedIn and the signed file need it to be public. */
export function ShareCredential({ url, title, linkedIn, badge }: { url: string; title: string; linkedIn?: string; badge?: { href: string; file: string } }) {
  const { t } = useI18n();
  const S = t.skillpass;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt(S.copyLink, url); }
  };
  return (
    <Dialog title={S.shareTitle} triggerClassName="btn-primary" trigger={<><Share2 className="size-4" aria-hidden /> {t.common.share}</>}>
      <ul className="divide-y divide-ink-200">
        <li><a className={row} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(fmt(S.whatsappCredential, { title, url }))}`}><Way icon={<WhatsAppIcon className="size-5" />} title="WhatsApp" text={S.shareWhatsAppText} /></a></li>
        {linkedIn && <li><a className={row} target="_blank" rel="noopener noreferrer" href={linkedIn}><Way icon={<span className="font-display text-lg font-bold">in</span>} title={t.openBadge.linkedIn} text={S.shareLinkedInText} /></a></li>}
        <li><button type="button" className={row} onClick={copy}><Way icon={copied ? <Check className="size-5" /> : <Copy className="size-5" />} title={copied ? t.common.copied : S.copyLink} text={S.shareCopyText} /></button></li>
        {badge && <li><a className={row} href={badge.href} download={badge.file} title={t.openBadge.downloadTitle}><Way icon={<Download className="size-5" />} title={t.openBadge.download} text={S.shareBadgeText} /></a></li>}
      </ul>
      <p aria-live="polite" className="sr-only">{copied ? t.common.copied : ''}</p>
    </Dialog>
  );
}
