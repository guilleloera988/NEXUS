'use client';

import { useEffect } from 'react';

/** Opens the guide or question the address points to (#company, #faq-vath): a closed <details> does not open by itself. */
export function HelpHashOpener() {
  useEffect(() => {
    const open = () => {
      let id = '';
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      const target = id ? document.getElementById(id) : null;
      if (target instanceof HTMLDetailsElement) target.open = true;
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  return null;
}
