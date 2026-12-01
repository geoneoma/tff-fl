'use client';

import { useEffect } from 'react';

export default function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => registration.update().catch(() => undefined))
      .catch(() => {
        // Service worker registration failed softly in unsupported environments
      });
  }, []);

  return null;
}
