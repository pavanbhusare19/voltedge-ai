import { useCallback, useEffect, useRef, useState } from 'react';
import { api, setAuthToken, setOnUnauthorized } from './api/client';
import { AdminDashboard } from './components/AdminDashboard';
import {
  EnergyAnalyticsView,
  ReportsView,
  SettingsView,
} from './components/AnalyticsAndSystemModules';
import { ChargerManagement } from './components/ChargerManagement';
import { ConsoleShell, NAV_ITEMS } from './components/ConsoleShell';
import {
  AiOptimizerView,
  IotOcppView,
  TariffsView,
  TransactionsView,
} from './components/ConsoleSubViews';
import { LandingPage } from './components/LandingPage';
import { OperatorAuthGate } from './components/OperatorAuthGate';
import {
  CustomersView,
  SessionsView,
  StationsView,
} from './components/OperationsModules';
import { formatCurrency } from './config/currency';
import {
  INITIAL_CHARGERS,
  INITIAL_TARIFFS,
  INITIAL_TELEMETRY_LOGS,
  INITIAL_TRANSACTIONS,
} from './data/initialData';
import { registerHardwareBackHandler } from './mobile/capacitorBridge';
import type {
  ActivePage,
  AiForecastResult,
  AiRecommendation,
  AuthStatus,
  BackupMetadata,
  Charger,
  ChargingSession,
  ChargingStation,
  Customer,
  EnergyRecord,
  IotDevice,
  ReportsSummary,
  TariffPlan,
  TelemetryEvent,
  Transaction,
  UserAccount,
  UserRole,
} from './types/ev';

function readInitialResetToken(): string | null {
  if (typeof window === 'undefined') return null;
  const tok = new URLSearchParams(window.location.search).get('reset_token');
  return tok && tok.trim() ? tok.trim() : null;
}

function isPageAllowedForRole(page: ActivePage, role: UserRole): boolean {
  if (page === 'landing') return true;
  const item = NAV_ITEMS.find((entry) => entry.id === page);
  return item ? item.roles.includes(role) : false;
}

export default function App() {
  const [pendingResetToken, setPendingResetToken] = useState<string | null>(() =>
    readInitialResetToken()
  );
  const [activePage, setActivePage] = useState<ActivePage>(() =>
    readInitialResetToken() ? 'dashboard' : 'landing'
  );
  const [chargers, setChargers] = useState<Charger[]>(INITIAL_CHARGERS);
  const [stations, setStations] = useState<ChargingStation[]>([]);
  const [stationsCount, setStationsCount] = useState<number>(24);
  const [sessions, setSessions] = useState<ChargingSession[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>(INITIAL_TRANSACTIONS);
  const [tariffs, setTariffs] = useState<TariffPlan[]>(INITIAL_TARIFFS);
  const [energyRecords, setEnergyRecords] = useState<EnergyRecord[]>([]);
  const [forecast, setForecast] = useState<AiForecastResult | null>(null);
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([]);
  const [iotDevices, setIotDevices] = useState<IotDevice[]>([]);
  const [telemetryLogs, setTelemetryLogs] = useState<TelemetryEvent[]>(INITIAL_TELEMETRY_LOGS);
  const [reportsSummary, setReportsSummary] = useState<ReportsSummary | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [backups, setBackups] = useState<BackupMetadata[]>([]);
  const [backupEngine, setBackupEngine] = useState<string>('SQLite WAL');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);

  const [selectedChargerId, setSelectedChargerId] = useState<string>('VE-DC-001');
  const [aiScheduleApplied, setAiScheduleApplied] = useState<boolean>(false);
  const [mqttLatencyMs, setMqttLatencyMs] = useState<number>(42);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [chargerModalOpen, setChargerModalOpen] = useState<boolean>(false);
  const [editingChargerId, setEditingChargerId] = useState<string | null>(null);

  const currentRole: UserRole = authStatus?.operator?.role ?? 'Customer';
  const currentOperatorName = authStatus?.operator?.name ?? 'Driver Account';
  const roleRef = useRef<UserRole>(currentRole);
  roleRef.current = currentRole;

  const clearResetToken = useCallback(() => {
    setPendingResetToken(null);
    if (typeof window !== 'undefined' && window.location.search.includes('reset_token')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const loadAllData = useCallback(async (roleOverride?: UserRole) => {
    const role = roleOverride ?? roleRef.current;
    try {
      const [
        dashData,
        chargersData,
        stationsData,
        sessionsData,
        txData,
        tariffsData,
        settingsData,
      ] = await Promise.all([
        api.getDashboard(),
        api.getChargers(),
        api.getStations(),
        api.getSessions(),
        api.getTransactions(),
        api.getTariffs(),
        api.getSettings(),
      ]);

      setChargers(chargersData);
      setStations(stationsData);
      setStationsCount(dashData.stationsCount);
      setSessions(sessionsData);
      setTransactions(txData);
      setTariffs(tariffsData);
      setRecommendations(dashData.recommendations);
      setAiScheduleApplied(dashData.aiScheduleApplied);
      setMqttLatencyMs(dashData.mqttLatencyMs);
      setSettings(settingsData);

      if (role !== 'Customer') {
        const [customersData, energyData, iotData, reportsData] = await Promise.all([
          api.getCustomers(),
          api.getEnergy(),
          api.getIotDevices(),
          api.getReportsSummary(),
        ]);
        setCustomers(customersData);
        setEnergyRecords(energyData.records);
        setForecast(energyData.forecast);
        setIotDevices(iotData);
        setReportsSummary(reportsData);
      } else {
        setCustomers([]);
        setEnergyRecords([]);
        setForecast(dashData.forecast ?? null);
        setIotDevices([]);
        setReportsSummary(null);
      }

      if (role === 'Super Admin') {
        const [backupsData, usersData] = await Promise.all([api.getBackups(), api.getUsers()]);
        setBackups(backupsData.backups);
        setBackupEngine(backupsData.engine);
        setUsers(usersData);
      } else {
        setBackups([]);
        setUsers([]);
      }

      setErrorBanner(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to sync with VoltEdge SQLite API server.'
      );
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      setAuthChecking(true);
      const status = await api.getAuthStatus();
      if (status.authenticated && status.token) {
        setAuthToken(status.token);
      }
      const resolvedRole = status.operator?.role ?? 'Customer';
      roleRef.current = resolvedRole;
      setAuthStatus(status);
      if (status.authenticated) {
        await loadAllData(resolvedRole);
      }
    } catch {
      setAuthStatus({
        configured: true,
        mode: 'claimed',
        authenticated: false,
        operator: null,
      });
    } finally {
      setAuthChecking(false);
    }
  }, [loadAllData]);

  useEffect(() => {
    setOnUnauthorized(() => {
      setAuthToken(null);
      setUsers([]);
      setBackups([]);
      roleRef.current = 'Customer';
      setAuthStatus((prev) => ({
        configured: prev?.configured ?? true,
        mode: prev?.mode === 'env' ? 'env' : 'claimed',
        authenticated: false,
        operator: null,
        googleClientId: prev?.googleClientId,
        googleConfigured: prev?.googleConfigured,
        emailConfigured: prev?.emailConfigured,
        currency: prev?.currency,
      }));
    });
    void refreshAuthStatus();
    return () => setOnUnauthorized(null);
  }, [refreshAuthStatus]);

  // Ensure active page respects current user's RBAC permissions
  useEffect(() => {
    if (!authStatus?.authenticated) return;
    if (!isPageAllowedForRole(activePage, currentRole)) {
      setActivePage('dashboard');
    }
  }, [authStatus?.authenticated, activePage, currentRole]);

  // Android hardware back button handling for Capacitor mobile experience
  useEffect(() => {
    return registerHardwareBackHandler(() => {
      if (chargerModalOpen) {
        setChargerModalOpen(false);
        return true;
      }
      if (activePage !== 'landing' && activePage !== 'dashboard') {
        setActivePage('dashboard');
        return true;
      }
      if (activePage === 'dashboard') {
        setActivePage('landing');
        return true;
      }
      return false;
    });
  }, [activePage, chargerModalOpen]);

  const handleToggleRelay = async (chargerId: string) => {
    try {
      setErrorBanner(null);
      await api.toggleChargerRelay(chargerId);
      await loadAllData();
      setSelectedChargerId(chargerId);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to toggle charger relay.');
    }
  };

  const handleSaveCharger = async (entry: Charger, editingId: string | null) => {
    setErrorBanner(null);
    if (editingId) {
      await api.updateCharger(editingId, entry);
      setStatusBanner(`Updated charger ${editingId}.`);
    } else {
      await api.createCharger(entry);
      setStatusBanner(`Provisioned charger ${entry.id}.`);
    }
    await loadAllData();
    setSelectedChargerId(entry.id);
  };

  const handleDeleteCharger = async (chargerId: string) => {
    try {
      setErrorBanner(null);
      await api.deleteCharger(chargerId);
      await loadAllData();
      setStatusBanner(`Deleted charger ${chargerId}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete charger.');
    }
  };

  const handleSaveStation = async (payload: Partial<ChargingStation>, editingId: string | null) => {
    setErrorBanner(null);
    if (editingId) {
      await api.updateStation(editingId, payload);
      setStatusBanner(`Updated station ${editingId}.`);
    } else {
      const created = await api.createStation(payload);
      setStatusBanner(`Added station ${created.name}.`);
    }
    await loadAllData();
  };

  const handleDeleteStation = async (id: string) => {
    try {
      setErrorBanner(null);
      await api.deleteStation(id);
      await loadAllData();
      setStatusBanner(`Deleted station ${id}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete station.');
    }
  };

  const handleStartSession = async (chargerId: string, customerId: string) => {
    setErrorBanner(null);
    const created = await api.startSession(chargerId, customerId);
    await loadAllData();
    setStatusBanner(`Started session ${created.id} on ${chargerId}.`);
  };

  const handleStopSession = async (sessionId: string) => {
    setErrorBanner(null);
    const res = await api.stopSession(sessionId);
    await loadAllData();
    setStatusBanner(`Stopped session ${res.stopped} and generated invoice ${res.invoiceId}.`);
  };

  const handleSaveCustomer = async (payload: Partial<Customer>, editingId: string | null) => {
    setErrorBanner(null);
    if (editingId) {
      await api.updateCustomer(editingId, payload);
      setStatusBanner(`Updated customer ${editingId}.`);
    } else {
      const created = await api.createCustomer(payload);
      setStatusBanner(`Registered customer ${created.id}.`);
    }
    await loadAllData();
  };

  const handleDeleteCustomer = async (id: string) => {
    try {
      setErrorBanner(null);
      await api.deleteCustomer(id);
      await loadAllData();
      setStatusBanner(`Deleted customer ${id}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete customer.');
    }
  };

  const handleCreateTransaction = async (payload: {
    customer_name: string;
    charger_id: string;
    kwh: number;
    rate: number;
    payment_method: string;
  }) => {
    setErrorBanner(null);
    const res = await api.createTransaction(payload);
    await loadAllData();
    setStatusBanner(`Recorded manual settlement invoice ${res.id}.`);
  };

  const handleRefreshTelemetry = async () => {
    try {
      setErrorBanner(null);
      const ping = await api.simulateIotPing();
      setMqttLatencyMs(ping.latencyMs);
      setTelemetryLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          chargerId: ping.chargerId,
          protocol: ping.protocol as TelemetryEvent['protocol'],
          topic: ping.topic,
          payload: ping.payload,
          latencyMs: ping.latencyMs,
          timestamp: ping.timestamp,
        },
        ...prev.slice(0, 11),
      ]);
      await loadAllData();
      setStatusBanner(`Synced simulated telemetry frame from ${ping.chargerId} (${ping.latencyMs}ms).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to sync simulated telemetry.');
    }
  };

  const handleApplyAiSchedule = async (capKw = 320, recommendationId?: string) => {
    try {
      setErrorBanner(null);
      await api.applyAiSchedule(capKw, recommendationId);
      await loadAllData();
      setStatusBanner(`Applied Edge-AI load optimization schedule (${capKw} kW site cap).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to apply AI schedule.');
    }
  };

  const handleRecomputeAi = async (capKw: number) => {
    try {
      setErrorBanner(null);
      const nextForecast = await api.recomputeAi(capKw);
      setForecast(nextForecast);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to recompute AI forecast.');
    }
  };

  const handleToggleTariff = async (tariffId: string) => {
    try {
      setErrorBanner(null);
      const target = tariffs.find((t) => t.id === tariffId);
      if (!target) return;
      await api.updateTariff(tariffId, { active: !target.active });
      await loadAllData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to toggle tariff status.');
    }
  };

  const handleUpdateTariffRate = async (tariffId: string, rate: number) => {
    setErrorBanner(null);
    await api.updateTariff(tariffId, { ratePerKwh: rate });
    await loadAllData();
    setStatusBanner(`Updated tariff rate to ${formatCurrency(rate)}/kWh.`);
  };

  const handleCreateTariff = async (payload: {
    name: string;
    window: string;
    ratePerKwh: number;
    chargerType: string;
  }) => {
    setErrorBanner(null);
    const created = await api.createTariff(payload);
    await loadAllData();
    setStatusBanner(`Added tariff rule ${created.id}.`);
  };

  const handleInjectTelemetryPing = async () => {
    try {
      setErrorBanner(null);
      const ping = await api.simulateIotPing();
      setMqttLatencyMs(ping.latencyMs);
      setTelemetryLogs((prev) => [
        {
          id: `log-${Date.now()}`,
          chargerId: ping.chargerId,
          protocol: ping.protocol as TelemetryEvent['protocol'],
          topic: ping.topic,
          payload: ping.payload,
          latencyMs: ping.latencyMs,
          timestamp: ping.timestamp,
        },
        ...prev.slice(0, 11),
      ]);
      await loadAllData();
      setStatusBanner(`Published simulated heartbeat from ${ping.chargerId} (${ping.latencyMs}ms).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to inject simulated heartbeat.');
    }
  };

  const handleSaveSettings = async (updated: Record<string, string>) => {
    setErrorBanner(null);
    await api.saveSettings(updated);
    await loadAllData();
  };

  const handleCreateBackup = async () => {
    try {
      setErrorBanner(null);
      const created = await api.createBackup();
      const refreshed = await api.getBackups();
      setBackups(refreshed.backups);
      setBackupEngine(refreshed.engine);
      setStatusBanner(`Created database backup snapshot ${created.filename}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create database backup.');
    }
  };

  const handleDownloadBackup = async (filename: string) => {
    try {
      setErrorBanner(null);
      await api.downloadBackup(filename);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to download backup snapshot.');
    }
  };

  const handleCreateUser = async (payload: {
    name: string;
    email: string;
    mobileNumber?: string;
    role: UserRole;
    stationScope?: string;
    password: string;
  }) => {
    setErrorBanner(null);
    await api.createUser(payload);
    const refreshedUsers = await api.getUsers();
    setUsers(refreshedUsers);
  };

  const handleUpdateUserRole = async (userId: string, role: UserRole) => {
    setErrorBanner(null);
    await api.updateUserRole(userId, role);
    const refreshedUsers = await api.getUsers();
    setUsers(refreshedUsers);
  };

  const handleSignOut = async () => {
    try {
      await api.logout();
    } catch {
      // Proceed with local session clearance regardless
    } finally {
      setAuthToken(null);
      setUsers([]);
      setBackups([]);
      setAuthStatus((prev) => ({
        configured: prev?.configured ?? true,
        mode: prev?.mode === 'env' ? 'env' : 'claimed',
        authenticated: false,
        operator: null,
        googleClientId: prev?.googleClientId,
        googleConfigured: prev?.googleConfigured,
        emailConfigured: prev?.emailConfigured,
        currency: prev?.currency,
      }));
      setActivePage('landing');
    }
  };

  if (activePage === 'landing') {
    return (
      <LandingPage
        onNavigate={(page) => {
          setActivePage(page);
          if (page !== 'landing' && authStatus === null) {
            void refreshAuthStatus();
          }
        }}
      />
    );
  }

  if (!authStatus?.authenticated) {
    return (
      <OperatorAuthGate
        authStatus={authStatus}
        checking={authChecking}
        initialResetToken={pendingResetToken}
        onClearResetToken={clearResetToken}
        onAuthenticated={(nextStatus) => {
          const role = nextStatus.operator?.role ?? 'Customer';
          roleRef.current = role;
          setAuthStatus(nextStatus);
          if (!isPageAllowedForRole(activePage, role)) {
            setActivePage('dashboard');
          }
          void loadAllData(role);
        }}
        onNavigate={setActivePage}
      />
    );
  }

  const effectivePage: Exclude<ActivePage, 'landing'> = isPageAllowedForRole(activePage, currentRole)
    ? (activePage as Exclude<ActivePage, 'landing'>)
    : 'dashboard';

  const headerConfig: Record<Exclude<ActivePage, 'landing'>, { title: string; subtitle: string }> =
    {
      dashboard: {
        title: currentRole === 'Customer' ? 'EV Driver Charging Overview' : 'Station Network Overview',
        subtitle:
          currentRole === 'Customer'
            ? `Browse ${stationsCount} charging hubs, inspect live bay availability, and review your invoices`
            : `Real-time & simulated telemetry across ${stationsCount} charging hubs`,
      },
      stations: {
        title: 'Charging Station Management',
        subtitle:
          currentRole === 'Customer'
            ? 'Explore public hubs, charger counts, and live availability status'
            : 'Manage commercial hubs, grid transformer capacity, and regional status',
      },
      chargers: {
        title: 'Charger Management',
        subtitle:
          currentRole === 'Customer'
            ? 'Inspect connector output ratings, protocols, and current bay status'
            : 'Add, configure, and monitor OCPP & ESP32-MQTT charging units',
      },
      sessions: {
        title: 'Live Charging Sessions',
        subtitle:
          currentRole === 'Customer'
            ? 'Start your own EV charging session and track live kWh delivery'
            : 'Dispatch active charging bays and settle completed session invoices',
      },
      'ai-optimizer': {
        title: 'AI Load Optimizer',
        subtitle: 'Edge-AI demand prediction & automated peak-tariff load balancing',
      },
      energy: {
        title: 'Energy Analytics',
        subtitle: 'Simulated telemetry, AI load predictions, and utility tariff curves',
      },
      customers: {
        title: 'Customer Management',
        subtitle: 'Driver accounts, corporate fleet contracts, and prepaid EV wallets',
      },
      tariffs: {
        title: 'Tariffs & Pricing',
        subtitle: 'Time-of-use USD ($/kWh) rules and commercial billing schedules',
      },
      transactions: {
        title: 'Payments & Transactions',
        subtitle:
          currentRole === 'Customer'
            ? 'Your settled USD charging invoices and downloadable CSV statements'
            : 'Settled charging invoices, payment methods, and CSV reconciliation',
      },
      iot: {
        title: 'IoT & OCPP Telemetry',
        subtitle: 'ESP32-MQTT simulator broker, ThingsBoard bridge, and OCPP 2.0.1 stream',
      },
      reports: {
        title: 'Reports & Analytics',
        subtitle: 'Executive KPI rollups, peak-shaving savings, and exportable ledgers',
      },
      settings: {
        title: 'Settings',
        subtitle: 'Configure MQTT/ThingsBoard endpoints, USD currency rules, RBAC, and backups',
      },
    };

  const currentHeader = headerConfig[effectivePage];
  const canEditChargers = currentRole === 'Super Admin' || currentRole === 'Station Admin';

  const primaryAction =
    effectivePage === 'chargers' && canEditChargers ? (
      <button
        type="button"
        onClick={() => {
          setEditingChargerId(null);
          setChargerModalOpen(true);
        }}
        className="inline-flex items-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-150 whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          add
        </span>
        <span>Add Charger</span>
      </button>
    ) : currentRole !== 'Customer' ? (
      <button
        type="button"
        onClick={() => void handleRefreshTelemetry()}
        className="inline-flex items-center gap-gutter-xs px-gutter-lg py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-150 whitespace-nowrap"
      >
        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
          refresh
        </span>
        <span>Sync Telemetry</span>
      </button>
    ) : null;

  const handleNavigate = (page: ActivePage) => {
    setErrorBanner(null);
    setStatusBanner(null);
    if (!isPageAllowedForRole(page, currentRole)) {
      setActivePage('dashboard');
      return;
    }
    setActivePage(page);
  };

  return (
    <ConsoleShell
      activePage={effectivePage}
      onNavigate={handleNavigate}
      title={currentHeader.title}
      subtitle={currentHeader.subtitle}
      primaryAction={primaryAction}
      mqttLatencyMs={mqttLatencyMs}
      telemetryModeLabel={settings.telemetry_mode || 'Simulated Hardware Mode'}
      operator={authStatus.operator}
      errorBanner={errorBanner}
      onDismissError={() => setErrorBanner(null)}
      statusBanner={statusBanner}
      onDismissStatus={() => setStatusBanner(null)}
      onSignOut={() => void handleSignOut()}
    >
      {effectivePage === 'dashboard' && (
        <AdminDashboard
          chargers={chargers}
          transactions={transactions}
          stationsCount={stationsCount}
          aiScheduleApplied={aiScheduleApplied}
          forecast={forecast}
          totalEnergyKwh={reportsSummary?.totalEnergyKwh}
          settledRevenueUsd={reportsSummary?.settledRevenueUsd}
          mqttBrokerUrl={settings.mqtt_broker_url}
          userRole={currentRole}
          onApplyAiSchedule={() => void handleApplyAiSchedule(320)}
          onToggleRelay={(id) => void handleToggleRelay(id)}
          onNavigate={handleNavigate}
          onInspectCharger={setSelectedChargerId}
        />
      )}

      {effectivePage === 'stations' && (
        <StationsView
          stations={stations}
          chargers={chargers}
          userRole={currentRole}
          onSaveStation={handleSaveStation}
          onDeleteStation={handleDeleteStation}
        />
      )}

      {effectivePage === 'chargers' && (
        <ChargerManagement
          chargers={chargers}
          selectedChargerId={selectedChargerId}
          userRole={currentRole}
          onSelectCharger={setSelectedChargerId}
          onToggleRelay={(id) => void handleToggleRelay(id)}
          onSaveCharger={handleSaveCharger}
          onDeleteCharger={(id) => void handleDeleteCharger(id)}
          modalOpen={chargerModalOpen}
          editingChargerId={editingChargerId}
          onOpenAddModal={() => {
            setEditingChargerId(null);
            setChargerModalOpen(true);
          }}
          onOpenEditModal={(id) => {
            setEditingChargerId(id);
            setChargerModalOpen(true);
          }}
          onCloseModal={() => setChargerModalOpen(false)}
        />
      )}

      {effectivePage === 'sessions' && (
        <SessionsView
          sessions={sessions}
          chargers={chargers}
          customers={customers}
          userRole={currentRole}
          operatorName={currentOperatorName}
          onStartSession={handleStartSession}
          onStopSession={handleStopSession}
        />
      )}

      {effectivePage === 'ai-optimizer' && (
        <AiOptimizerView
          chargers={chargers}
          forecast={forecast}
          recommendations={recommendations}
          aiScheduleApplied={aiScheduleApplied}
          userRole={currentRole}
          onApplyAiSchedule={handleApplyAiSchedule}
          onRecomputeAi={handleRecomputeAi}
        />
      )}

      {effectivePage === 'energy' && (
        <EnergyAnalyticsView
          records={energyRecords}
          forecast={forecast}
          totalEnergyKwh={reportsSummary?.totalEnergyKwh}
        />
      )}

      {effectivePage === 'customers' && (
        <CustomersView
          customers={customers}
          userRole={currentRole}
          onSaveCustomer={handleSaveCustomer}
          onDeleteCustomer={handleDeleteCustomer}
        />
      )}

      {effectivePage === 'tariffs' && (
        <TariffsView
          tariffs={tariffs}
          userRole={currentRole}
          onToggleTariff={handleToggleTariff}
          onUpdateTariffRate={handleUpdateTariffRate}
          onCreateTariff={handleCreateTariff}
        />
      )}

      {effectivePage === 'transactions' && (
        <TransactionsView
          transactions={transactions}
          chargers={chargers}
          userRole={currentRole}
          onCreateTransaction={handleCreateTransaction}
        />
      )}

      {effectivePage === 'iot' && (
        <IotOcppView
          devices={iotDevices}
          logs={telemetryLogs}
          chargers={chargers}
          mqttBrokerUrl={settings.mqtt_broker_url}
          onInjectPing={handleInjectTelemetryPing}
        />
      )}

      {effectivePage === 'reports' && (
        <ReportsView summary={reportsSummary} transactions={transactions} />
      )}

      {effectivePage === 'settings' && (
        <SettingsView
          settings={settings}
          userRole={currentRole}
          onSaveSettings={handleSaveSettings}
          backups={backups}
          backupEngine={backupEngine}
          onCreateBackup={handleCreateBackup}
          onDownloadBackup={handleDownloadBackup}
          users={users}
          onCreateUser={handleCreateUser}
          onUpdateUserRole={handleUpdateUserRole}
        />
      )}
    </ConsoleShell>
  );
}
