import { RuntimeNotice } from './RuntimeNotice'
import { PwaUpdateNotice } from './PwaUpdateNotice'
import { PwaInstallNotice } from './PwaInstallNotice'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { Menu, X, ShieldCheck } from 'lucide-react'
import { navigation } from '../../app/navigation'
import { cn } from '../../lib/cn'

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-3">
      <span className="flex size-11 items-center justify-center rounded-xl bg-brand-700 text-white">
        <ShieldCheck size={25} aria-hidden="true" />
      </span>
      <span>
        <span className="block text-xl font-bold text-brand-700">
          EvakuAksi
        </span>
        <span className="block text-xs text-app-muted">
          Kenali risiko. Siapkan diri.
        </span>
      </span>
    </Link>
  )
}

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="min-h-dvh bg-app-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-4"
      >
        Lewati ke konten utama
      </a>

      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-app-border bg-white p-5 lg:flex">
        <Brand />

        <nav aria-label="Navigasi utama" className="mt-10 space-y-2">
          {navigation.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-700 text-white'
                    : 'text-app-muted hover:bg-brand-50 hover:text-brand-700',
                )
              }
            >
              <Icon size={20} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto rounded-xl bg-brand-50 p-4 text-xs leading-relaxed text-brand-700">
          EvakuAksi mendukung kesiapsiagaan dan tidak menggantikan
          arahan resmi otoritas kebencanaan.
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-app-border bg-white lg:hidden">
        <div className="flex items-center justify-between p-4">
          <Brand />
          <button
            type="button"
            aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen(!menuOpen)}
            className="flex size-11 items-center justify-center rounded-xl text-brand-700 hover:bg-brand-50"
          >
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>

        {menuOpen && (
          <nav
            id="mobile-menu"
            aria-label="Menu tambahan"
            className="space-y-1 border-t border-app-border p-3"
          >
            {navigation.map(({ path, label, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/'}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 items-center gap-3 rounded-xl p-3 text-sm font-medium',
                    isActive
                      ? 'bg-brand-700 text-white'
                      : 'text-app-muted hover:bg-brand-50',
                  )
                }
              >
                <Icon size={20} aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto min-h-dvh max-w-screen-2xl px-4 pb-28 pt-6 sm:px-6 lg:ml-64 lg:px-10 lg:pb-10 lg:pt-10"
      >
        <RuntimeNotice />
        <PwaUpdateNotice />
        <PwaInstallNotice />
        <Outlet />

        <footer className="mt-12 border-t border-app-border pt-5 text-center text-xs leading-relaxed text-app-muted">
          EvakuAksi — Platform kesiapsiagaan bencana geologi.
        </footer>
      </main>

      <nav
        aria-label="Navigasi cepat"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-app-border bg-white px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        {navigation.slice(0, 4).map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium',
                isActive
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-app-muted',
              )
            }
          >
            <Icon size={21} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
