'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import {
  LayoutDashboard, CheckSquare, Calendar, Trophy, Users,
  PanelLeftClose, PanelLeftOpen, LogOut, ChevronUp, BookOpen,
  Settings, UserCircle, Sun, Moon, UsersRound, BarChart2, Layers, Menu, X,
} from 'lucide-react';
import { useTheme } from '@/app/(dashboard)/layout';

const NAV = [
  { section: 'Overview', items: [
    { name: 'Dashboard',       path: '/overview',      Icon: LayoutDashboard },
  ]},
  { section: 'Quiz Management', items: [
    { name: 'Question Review', path: '/questions',     Icon: CheckSquare },
    { name: 'Quiz Schedule',   path: '/schedule',      Icon: Calendar },
  ]},
  { section: 'Analytics', items: [
    { name: 'Leaderboard',     path: '/leaderboard',   Icon: Trophy },
    { name: 'Result Analytics',path: '/analytics',     Icon: BarChart2 },
  ]},
  { section: 'Users', items: [
    { name: 'Participants',    path: '/participants',  Icon: Users },
    { name: 'User Management', path: '/users',         Icon: UsersRound },
    { name: 'Custom Groups',   path: '/groups',        Icon: Layers },
  ]},
  { section: 'Account', items: [
    { name: 'My Profile',      path: '/profile',       Icon: UserCircle },
    { name: 'Settings',        path: '/settings',      Icon: Settings },
  ]},
];

type Admin = { name: string; role: string; email: string };

export default function Sidebar() {
  const pathname  = usePathname();
  const router    = useRouter();
  const { theme, toggle } = useTheme();
  const [open, setOpen]             = useState(true);
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const mobileOpen = mobileNavPath === pathname;
  const setMobileOpen = (next: boolean) => setMobileNavPath(next ? pathname : null);
  const [admin, setAdmin]           = useState<Admin | null>(null);
  const [showAccount, setShowAcc]   = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => { if (d.data) setAdmin(d.data); }).catch(() => {});
  }, []);

  const initials = admin ? admin.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() : '?';
  const showLabels = open || mobileOpen;
  const W = showLabels ? 252 : 64;

  async function handleLogout() {
    setLoggingOut(true);
    await fetch('/api/auth/login', { method: 'DELETE' }).catch(() => {});
    router.push('/login');
  }

  return (
    <>
      {/* Mobile Top Bar (hidden on desktop >= 1025px via responsive.css) */}
      <header className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            style={{
              width: 36, height: 36, borderRadius: 9, border: '1px solid var(--border)',
              background: 'var(--bg-glass)', color: 'var(--text)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Menu size={18} />
          </button>
          <Link href="/overview" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
            <div style={{
              width: 28, height: 28, borderRadius: 8,
              background: 'rgba(37,99,235,0.15)', border: '1px solid rgba(37,99,235,0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <BookOpen size={14} style={{ color: '#60a5fa' }} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)', lineHeight: 1.15 }}>Bible Quiz Daily</div>
              <div style={{ fontSize: 9.5, color: 'var(--text-muted)', lineHeight: 1.2 }}>Catholic Admin Portal</div>
            </div>
          </Link>
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-label="Toggle theme"
          style={{
            width: 34, height: 34, borderRadius: 8, border: '1px solid var(--border)',
            background: 'var(--bg-glass)', color: theme === 'dark' ? '#fbbf24' : '#3b82f6',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </header>

      {/* Mobile Drawer Backdrop */}
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'sidebar-open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside
        className={`sidebar-aside ${mobileOpen ? 'sidebar-open' : ''}`}
        style={{
          width: W,
          backdropFilter: 'blur(24px)',
        }}
      >
      {/* Ambient glow */}
      <div style={{
        position: 'absolute', top: -60, left: -60, width: 220, height: 220,
        borderRadius: '50%', pointerEvents: 'none', zIndex: 0,
        background: 'radial-gradient(circle, var(--ambient-1) 0%, transparent 70%)',
      }} />

      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', flexShrink: 0,
        padding: showLabels ? '0 12px 0 14px' : '0',
        justifyContent: showLabels ? 'space-between' : 'center',
        height: 58, borderBottom: '1px solid var(--border)',
        position: 'relative', zIndex: 1,
        transition: 'padding 0.28s cubic-bezier(.4,0,.2,1)',
      }}>
        {showLabels ? (
          <Link href="/overview" onClick={() => setMobileOpen(false)} style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', flex: 1, minWidth: 0 }}>
            <div style={{ width: 32, height: 32, borderRadius: 9, overflow: 'hidden', flexShrink: 0,
              background: 'rgba(37,99,235,0.15)', border: '1px solid rgba(37,99,235,0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BookOpen size={17} style={{ color: '#60a5fa' }} />
            </div>
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)', whiteSpace: 'nowrap', lineHeight: 1.2 }}>Bible Quiz Daily</div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap', lineHeight: 1.3 }}>Admin Portal</div>
            </div>
          </Link>
        ) : (
          <Link href="/overview" onClick={() => setMobileOpen(false)} style={{ display: 'flex' }}>
            <div style={{ width: 32, height: 32, borderRadius: 9,
              background: 'rgba(37,99,235,0.15)', border: '1px solid rgba(37,99,235,0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BookOpen size={17} style={{ color: '#60a5fa' }} />
            </div>
          </Link>
        )}

        <button className="sidebar-collapse-btn" onClick={() => setOpen(v => { if (v) setShowAcc(false); return !v; })} title={open ? 'Collapse' : 'Expand'}
          style={{
            width: 28, height: 28, borderRadius: 7, border: '1px solid var(--border)',
            background: 'var(--bg-glass)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--text-muted)', flexShrink: 0, transition: 'all 0.15s ease',
          }}>
          {open ? <PanelLeftClose size={14} strokeWidth={1.8} /> : <PanelLeftOpen size={14} strokeWidth={1.8} />}
        </button>

        <button
          type="button"
          className="sidebar-mobile-close"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
        >
          <X size={15} />
        </button>
      </div>

      {/* Nav */}
      <nav style={{
        flex: 1, overflowY: 'auto', overflowX: 'hidden',
        padding: showLabels ? '8px 10px' : '8px 8px',
        position: 'relative', zIndex: 1, scrollbarWidth: 'none',
      }}>
        {NAV.map((sec, si) => (
          <div key={si} style={{ marginBottom: 4 }}>
            {showLabels ? (
              <div style={{
                fontSize: 9, fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '1.2px', color: 'var(--text-muted)',
                padding: '8px 8px 4px',
              }}>{sec.section}</div>
            ) : (
              si > 0 && <div style={{ height: 1, background: 'var(--border)', margin: '6px 6px 8px' }} />
            )}

            {sec.items.map((item) => {
              const isActive = pathname === item.path || pathname.startsWith(item.path + '/');
              const { Icon } = item;
              return (
                <Link key={item.path} href={item.path} title={!showLabels ? item.name : undefined}
                  style={{
                    display: 'flex', alignItems: 'center',
                    gap: showLabels ? 10 : 0,
                    justifyContent: showLabels ? 'flex-start' : 'center',
                    padding: showLabels ? '8px 10px' : '9px 0',
                    borderRadius: 10, marginBottom: 1,
                    textDecoration: 'none', fontSize: 13, fontWeight: isActive ? 600 : 400,
                    color: isActive ? 'var(--text)' : 'var(--text-muted)',
                    background: isActive
                      ? 'linear-gradient(90deg, rgba(37,99,235,0.16), rgba(37,99,235,0.04))'
                      : 'transparent',
                    borderLeft: isActive && showLabels ? '2px solid var(--primary)' : '2px solid transparent',
                    transition: 'all 0.15s ease',
                    overflow: 'hidden', whiteSpace: 'nowrap',
                  }}>
                  <Icon size={16} strokeWidth={isActive ? 2 : 1.6}
                    style={{ flexShrink: 0, color: isActive ? 'var(--primary-light)' : 'inherit', transition: 'color 0.15s' }} />
                  {showLabels && <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</span>}
                  {showLabels && isActive && (
                    <div style={{
                      width: 5, height: 5, borderRadius: '50%', flexShrink: 0,
                      background: 'var(--primary)', boxShadow: '0 0 8px rgba(37,99,235,0.9)',
                    }} />
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Theme toggle */}
      <div style={{ padding: showLabels ? '8px 10px' : '8px', borderTop: '1px solid var(--border)', zIndex: 1 }}>
        <button onClick={toggle} title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          style={{
            width: '100%', display: 'flex', alignItems: 'center',
            gap: showLabels ? 10 : 0, justifyContent: showLabels ? 'flex-start' : 'center',
            padding: showLabels ? '8px 10px' : '8px 0',
            background: 'transparent', border: '1px solid var(--border)', borderRadius: 10,
            cursor: 'pointer', color: 'var(--text-sub)', fontFamily: 'inherit',
            fontSize: 12.5, fontWeight: 500, transition: 'all 0.15s ease',
          }}>
          {theme === 'dark'
            ? <Sun size={15} strokeWidth={1.8} style={{ flexShrink: 0, color: '#f59e0b' }} />
            : <Moon size={15} strokeWidth={1.8} style={{ flexShrink: 0, color: '#60a5fa' }} />}
          {showLabels && (theme === 'dark' ? 'Light Mode' : 'Dark Mode')}
        </button>
      </div>

      {/* Account */}
      <div style={{ borderTop: '1px solid var(--border)', flexShrink: 0, position: 'relative', zIndex: 1 }}>
        {showAccount && showLabels && (
          <div style={{
            position: 'absolute', bottom: '100%', left: 8, right: 8, marginBottom: 6,
            background: 'var(--bg-card)', backdropFilter: 'blur(24px)',
            border: '1px solid var(--border)',
            borderRadius: 12, overflow: 'hidden',
            boxShadow: '0 -12px 48px rgba(0,0,0,0.4)', zIndex: 60,
          }}>
            {admin && (
              <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: '0.8px' }}>Signed in as</div>
                <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: 13.5 }}>{admin.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{admin.email}</div>
                <span style={{
                  display: 'inline-block', marginTop: 6, padding: '2px 8px', borderRadius: 99,
                  fontSize: 10, fontWeight: 600,
                  background: 'rgba(37,99,235,0.15)', color: '#60a5fa',
                }}>{admin.role?.replace('_', ' ')}</span>
              </div>
            )}
            <div style={{ padding: 6 }}>
              <Link href="/profile" onClick={() => setShowAcc(false)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 9,
                  padding: '8px 10px', borderRadius: 8, background: 'transparent',
                  fontSize: 12.5, color: 'var(--text-sub)', textDecoration: 'none',
                  transition: 'background 0.12s',
                }}>
                <UserCircle size={14} strokeWidth={1.8} />
                My Profile
              </Link>
              <button onClick={handleLogout} disabled={loggingOut}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 9,
                  padding: '8px 10px', borderRadius: 8, background: 'transparent', border: 'none',
                  fontSize: 12.5, color: '#ef4444', cursor: loggingOut ? 'not-allowed' : 'pointer',
                  opacity: loggingOut ? 0.5 : 1, transition: 'background 0.12s', fontFamily: 'inherit',
                }}>
                <LogOut size={14} strokeWidth={1.8} />
                {loggingOut ? 'Logging out…' : 'Log out'}
              </button>
            </div>
          </div>
        )}

        <button onClick={() => showLabels && setShowAcc(v => !v)}
          title={!showLabels ? (admin?.name ?? 'Account') : undefined}
          style={{
            width: '100%', display: 'flex', alignItems: 'center',
            gap: showLabels ? 10 : 0, justifyContent: showLabels ? 'flex-start' : 'center',
            padding: showLabels ? '11px 14px' : '11px 0',
            background: 'transparent', border: 'none', cursor: 'pointer',
            textAlign: 'left', transition: 'background 0.15s', fontFamily: 'inherit',
          }}>
          <div style={{
            width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
            background: 'linear-gradient(135deg, #1d4ed8, #2563eb)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 11, fontWeight: 700, color: '#fff',
          }}>{initials}</div>
          {showLabels && (
            <>
              <div style={{ flex: 1, overflow: 'hidden', minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {admin?.name ?? 'Loading…'}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{admin?.role ?? ''}</div>
              </div>
              <ChevronUp size={13} strokeWidth={1.8} style={{
                color: 'var(--text-muted)', flexShrink: 0,
                transform: showAccount ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s',
              }} />
            </>
          )}
        </button>
      </div>
    </aside>
    </>
  );
}
