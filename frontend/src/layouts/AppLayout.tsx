import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { LoadingBlock } from '@/components/ui';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

/** The signed-in shell: sidebar, top bar and the page. */
export function AppLayout() {
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  // The chat page fills the screen; every other page scrolls from the top on navigation.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-control focus:bg-surface focus:px-3 focus:py-2 focus:shadow-overlay">
        Skip to content
      </a>
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="lg:pl-[15.5rem] print:pl-0">
        <Topbar onOpenNav={() => setNavOpen(true)} />
        <main id="main" className="mx-auto w-full max-w-[90rem] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <Suspense fallback={<LoadingBlock />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
