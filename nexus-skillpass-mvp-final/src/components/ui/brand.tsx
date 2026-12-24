import Image from 'next/image';
import Link from 'next/link';

/** Real SkillPass emblem (from the official logo) + typographic wordmark for crisp rendering at any size. */
export function BrandMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return <Image src="/brand/skillpass-mark.png" alt="" width={size} height={size} className={className} priority />;
}

/**
 * `responsive` is for tight headers: the whole wordmark only shows from 420px wide (the emblem and the link's
 * accessible name carry the brand below that), and its "BY AINDEV NEXUS" line only from the `sm` breakpoint.
 */
export function Wordmark({ tone = 'dark', compact = false, responsive = false }: { tone?: 'dark' | 'light'; compact?: boolean; responsive?: boolean }) {
  return (
    <span aria-hidden className={`${responsive ? 'hidden min-[420px]:flex' : 'flex'} flex-col leading-none`}>
      <span className={`text-[1.15rem] font-extrabold tracking-[0.06em] ${tone === 'light' ? 'text-white' : 'text-ink-950'}`}>
        SKILL<span className={tone === 'light' ? 'text-gold-400' : 'text-gold-600'}>PASS</span>
      </span>
      {!compact && (
        <span className={`mt-1 text-[9px] font-semibold tracking-[0.22em] ${responsive ? 'hidden sm:block' : ''} ${tone === 'light' ? 'text-ink-300' : 'text-ink-500'}`}>BY AINDEV NEXUS</span>
      )}
    </span>
  );
}

export function BrandLink({ tone = 'dark', href = '/', compact = false, responsive = false }: { tone?: 'dark' | 'light'; href?: string; compact?: boolean; responsive?: boolean }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-2.5 rounded-lg">
      <BrandMark size={compact ? 32 : 38} />
      <span className="sr-only">SkillPass by AINDEV NEXUS</span>
      <Wordmark tone={tone} compact={compact} responsive={responsive} />
    </Link>
  );
}

/** Full official logo image (emblem + wordmark) for light, spacious contexts. */
export function FullLogo({ width = 220, className = '' }: { width?: number; className?: string }) {
  return <Image src="/brand/skillpass-logo.png" alt="SkillPass" width={width} height={Math.round(width * 0.635)} className={className} priority />;
}
