import React, { useState } from 'react';
import type { ActivePage, AuthOperator, UserRole } from '../types/ev';

interface ConsoleShellProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  title: string;
  subtitle: string;
  primaryAction: React.ReactNode;
  mqttLatencyMs: number;
  telemetryModeLabel: string;
  operator?: AuthOperator | null;
  errorBanner?: string | null;
  onDismissError?: () => void;
  statusBanner?: string | null;
  onDismissStatus?: () => void;
  onSignOut?: () => void;
  children: React.ReactNode;
}

const ALL_ROLES: UserRole[] = ['Super Admin', 'Station Admin', 'Operator', 'Customer'];
const STAFF_ROLES: UserRole[] = ['Super Admin', 'Station Admin', 'Operator'];

export const NAV_ITEMS: {
  id: ActivePage;
  label: string;
  icon: string;
  roles: UserRole[];
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', roles: ALL_ROLES },
  { id: 'stations', label: 'Stations', icon: 'location_on', roles: ALL_ROLES },
  { id: 'chargers', label: 'Chargers', icon: 'ev_station', roles: ALL_ROLES },
  { id: 'sessions', label: 'Live Sessions', icon: 'bolt', roles: ALL_ROLES },
  { id: 'ai-optimizer', label: 'AI Optimizer', icon: 'psychology', roles: STAFF_ROLES },
  { id: 'energy', label: 'Energy Analytics', icon: 'electric_meter', roles: STAFF_ROLES },
  { id: 'customers', label: 'Customers', icon: 'group', roles: STAFF_ROLES },
  { id: 'tariffs', label: 'Tariffs & Pricing', icon: 'sell', roles: ALL_ROLES },
  { id: 'transactions', label: 'Transactions', icon: 'payments', roles: ALL_ROLES },
  { id: 'iot', label: 'IoT & OCPP', icon: 'router', roles: STAFF_ROLES },
  { id: 'reports', label: 'Reports', icon: 'analytics', roles: STAFF_ROLES },
  { id: 'settings', label: 'Settings', icon: 'settings', roles: ['Super Admin', 'Station Admin', 'Operator'] },
];

export const ConsoleShell: React.FC<ConsoleShellProps> = ({
  activePage,
  onNavigate,
  title,
  subtitle,
  primaryAction,
  mqttLatencyMs,
  telemetryModeLabel,
  operator,
  errorBanner,
  onDismissError,
  statusBanner,
  onDismissStatus,
  onSignOut,
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const currentRole: UserRole = operator?.role ?? 'Customer';
  const visibleNavItems = NAV_ITEMS.filter((item) => item.roles.includes(currentRole));

  const handleNavClick = (page: ActivePage) => {
    onNavigate(page);
    setMobileNavOpen(false);
  };

  const initials = (operator?.name || 'VE')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="bg-light-surface text-light-on-surface font-body antialiased min-h-screen flex pt-safe pb-safe">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-dark-surface-container-lowest/70 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Persistent Dark Navy Sidebar */}
      <aside
        id="sidebar"
        className={`${
          mobileNavOpen ? 'flex flex-col fixed inset-y-0 left-0 z-40' : 'hidden'
        } lg:flex lg:flex-col w-64 min-h-screen bg-dark-surface text-dark-on-surface border-r border-dark-outline-variant shrink-0 pt-safe pb-safe`}
      >
        <div className="p-gutter-lg border-b border-dark-outline-variant flex items-center justify-between gap-gutter-sm">
          <button
            type="button"
            onClick={() => handleNavClick('landing')}
            className="flex items-center gap-gutter-sm text-left"
          >
            <span className="w-9 h-9 rounded bg-electric-blue flex items-center justify-center text-light-on-primary shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                bolt
              </span>
            </span>
            <div>
              <p className="font-headline text-title-md text-dark-on-surface whitespace-nowrap">
                VoltEdge AI
              </p>
              <p className="font-label text-label-sm text-dark-secondary whitespace-nowrap">
                {currentRole === 'Customer' ? 'EV Driver Portal' : 'Operator Console'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1 rounded text-dark-on-surface-variant hover:text-dark-on-surface"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <nav
          aria-label="Dashboard Navigation"
          className="flex-1 p-gutter-md flex flex-col gap-1 overflow-y-auto"
        >
          {visibleNavItems.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-gutter-sm px-3 py-2.5 rounded font-label text-label-lg transition-colors duration-150 whitespace-nowrap text-left ${
                  isActive
                    ? 'bg-electric-blue text-light-on-primary'
                    : 'text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-gutter-md border-t border-dark-outline-variant flex flex-col gap-gutter-sm">
          {operator && (
            <div className="p-3 rounded bg-dark-surface-container-low border border-dark-outline-variant flex items-center gap-2.5">
              {operator.avatarUrl ? (
                <img
                  src={operator.avatarUrl}
                  alt={operator.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-electric-blue text-light-on-primary flex items-center justify-center font-headline text-label-sm shrink-0">
                  {initials || 'VE'}
                </div>
              )}
              <div className="min-w-0">
                <p className="font-label text-label-sm text-dark-on-surface truncate">
                  {operator.name}
                </p>
                <p className="font-mono text-label-sm text-dark-secondary truncate">
                  {operator.role}
                </p>
              </div>
            </div>
          )}

          {currentRole !== 'Customer' && (
            <div className="p-3 rounded bg-dark-surface-container-low border border-dark-outline-variant">
              <div className="flex items-center justify-between gap-gutter-xs mb-1">
                <span className="font-label text-label-sm text-dark-secondary">MQTT Simulator</span>
                <span className="w-2 h-2 rounded-full bg-emerald-green" aria-hidden="true" />
              </div>
              <p className="font-mono text-mono-md text-dark-on-surface-variant tabular-nums">
                ESP32-SIM • {mqttLatencyMs}ms
              </p>
            </div>
          )}

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="flex items-center gap-gutter-sm px-3 py-2 rounded text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container-high font-label text-label-sm transition-colors whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                logout
              </span>
              <span>Logout</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleNavClick('landing')}
            className="flex items-center gap-gutter-sm px-3 py-2 rounded text-dark-on-surface-variant hover:text-dark-on-surface font-label text-label-sm transition-colors whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Landing</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Operational Header */}
        <header className="bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-md sm:px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Toggle navigation"
              className="lg:hidden p-2 rounded border border-light-outline-variant text-light-on-surface"
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                menu
              </span>
            </button>
            <div>
              <h1 className="font-headline text-headline-md text-light-on-surface">{title}</h1>
              <p className="font-body text-body-md text-light-on-surface-variant">{subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-amber-warning" aria-hidden="true" />
              {telemetryModeLabel}
            </span>
            {primaryAction}
          </div>
        </header>

        <main className="p-gutter-lg flex flex-col gap-gutter-lg max-w-7xl w-full mx-auto">
          {errorBanner && (
            <div
              role="alert"
              className="rounded-md border border-light-error bg-light-error-container text-light-on-error-container px-gutter-md py-3 flex items-center justify-between gap-gutter-md"
            >
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  error
                </span>
                <span className="font-body text-body-md">{errorBanner}</span>
              </div>
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss error"
                  className="p-1 rounded hover:opacity-80"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>
          )}
          {statusBanner && (
            <div
              role="status"
              className="rounded-md border border-light-secondary bg-light-secondary-container text-light-on-secondary-container px-gutter-md py-3 flex items-center justify-between gap-gutter-md"
            >
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  check_circle
                </span>
                <span className="font-body text-body-md">{statusBanner}</span>
              </div>
              {onDismissStatus && (
                <button
                  type="button"
                  onClick={onDismissStatus}
                  aria-label="Dismiss status"
                  className="p-1 rounded hover:opacity-80"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
