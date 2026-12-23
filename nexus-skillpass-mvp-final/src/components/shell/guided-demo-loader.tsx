'use client';

import dynamic from 'next/dynamic';

/** The walkthrough depends on localStorage and the current URL, so it renders on the client only. */
// The guide is an extra: when its code cannot be loaded (the connection dropped), the page stays, without it.
export const GuidedDemoLoader = dynamic(() => import('./guided-demo').then((m) => m.GuidedDemo, () => () => null), { ssr: false });
