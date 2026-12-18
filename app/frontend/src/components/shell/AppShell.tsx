import { Outlet, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { TooltipProvider } from '../ui/Overlays';
import { Toaster } from '../ui/Toast';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';

/**
 * Het kader om elk scherm: menu, inhoud, zoekbalk en meldingen. Na een
 * paginawissel gaat de focus naar de inhoud, zodat toetsenbord- en
 * schermlezergebruikers niet in het menu achterblijven.
 */
export function AppShell() {
  const pad = useRouterState({ select: (s) => s.location.pathname });
  const eerste = useRef(true);

  // biome-ignore lint/correctness/useExhaustiveDependencies: het pad is de aanleiding om de focus te verplaatsen, niet iets dat erin wordt gelezen
  useEffect(() => {
    if (eerste.current) {
      eerste.current = false;
      return;
    }
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pad]);

  return (
    <TooltipProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-control focus:bg-ink focus:px-4 focus:py-2.5 focus:text-surface"
      >
        Ga naar de inhoud
      </a>
      <div className="grid min-h-screen grid-cols-[252px_minmax(0,1fr)] telefoon:grid-cols-1">
        <Sidebar />
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1320px] min-w-0 p-[30px_40px_80px] outline-none smal:p-[26px_28px_80px] telefoon:p-[20px_16px_96px]"
        >
          <Outlet />
        </main>
      </div>
      <CommandPalette />
      <Toaster />
    </TooltipProvider>
  );
}
