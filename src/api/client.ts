import type {
  AiForecastResult,
  AiRecommendation,
  AuthSessionResponse,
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
  Transaction,
  UserAccount,
  UserRole,
} from '../types/ev';

const API_BASE = ((import.meta.env?.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

let authToken: string | null = null;
let unauthorizedListener: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setOnUnauthorized(listener: (() => void) | null): void {
  unauthorizedListener = listener;
}

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(apiUrl(path), {
    ...options,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    unauthorizedListener?.();
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

function mapTransactionRow(row: Record<string, unknown>): Transaction {
  return {
    id: String(row.id),
    session_id: row.session_id ? String(row.session_id) : null,
    customer_id: row.customer_id ? String(row.customer_id) : undefined,
    customer: String(row.customer_name ?? row.customer ?? ''),
    kwh: Number(row.kwh ?? 0),
    rate: Number(row.rate ?? 0),
    amount: Number(row.amount ?? 0),
    chargerId: String(row.charger_id ?? row.chargerId ?? ''),
    paymentMethod: row.payment_method ? String(row.payment_method) : 'Wallet Auto-Pay',
    status: row.status ? String(row.status) : 'Settled',
    timestamp: String(row.timestamp ?? ''),
  };
}

export const api = {
  async getDashboard() {
    const data = await requestJson<{
      stationsCount: number;
      chargers: Array<Record<string, unknown>>;
      transactions: Array<Record<string, unknown>>;
      recommendations: AiRecommendation[];
      aiScheduleApplied: boolean;
      forecast: AiForecastResult;
      revenueChart: { labels: string[]; dcFast: number[]; acFleet: number[] };
      mqttLatencyMs: number;
    }>('/api/dashboard');

    return {
      ...data,
      transactions: data.transactions.map(mapTransactionRow),
    };
  },

  getStations: () => requestJson<ChargingStation[]>('/api/stations'),
  createStation: (payload: Partial<ChargingStation>) =>
    requestJson<ChargingStation>('/api/stations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStation: (id: string, payload: Partial<ChargingStation>) =>
    requestJson<ChargingStation>(`/api/stations/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteStation: (id: string) =>
    requestJson<{ deleted: string }>(`/api/stations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getChargers: () => requestJson<Charger[]>('/api/chargers'),
  createCharger: (payload: Partial<Charger>) =>
    requestJson<{ id: string }>('/api/chargers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCharger: (id: string, payload: Partial<Charger>) =>
    requestJson<{ updated: string }>(`/api/chargers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  toggleChargerRelay: (id: string) =>
    requestJson<{ toggled: string }>(`/api/chargers/${encodeURIComponent(id)}/toggle`, {
      method: 'POST',
    }),
  deleteCharger: (id: string) =>
    requestJson<{ deleted: string }>(`/api/chargers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getSessions: () => requestJson<ChargingSession[]>('/api/sessions'),
  startSession: (chargerId: string, customerId: string) =>
    requestJson<{ id: string }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ chargerId, customerId }),
    }),
  stopSession: (sessionId: string) =>
    requestJson<{ stopped: string; invoiceId: string }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/stop`,
      { method: 'POST' }
    ),

  getCustomers: () => requestJson<Customer[]>('/api/customers'),
  createCustomer: (payload: Partial<Customer>) =>
    requestJson<{ id: string }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCustomer: (id: string, payload: Partial<Customer>) =>
    requestJson<{ updated: string }>(`/api/customers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteCustomer: (id: string) =>
    requestJson<{ deleted: string }>(`/api/customers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  async getTransactions(): Promise<Transaction[]> {
    const rows = await requestJson<Array<Record<string, unknown>>>('/api/transactions');
    return rows.map(mapTransactionRow);
  },
  createTransaction: (payload: {
    customer_name: string;
    charger_id: string;
    kwh: number;
    rate: number;
    payment_method: string;
  }) =>
    requestJson<{ id: string }>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getTariffs: () => requestJson<TariffPlan[]>('/api/tariffs'),
  updateTariff: (id: string, payload: { ratePerKwh?: number; active?: boolean }) =>
    requestJson<{ updated: string }>(`/api/tariffs/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  createTariff: (payload: {
    name: string;
    window: string;
    ratePerKwh: number;
    chargerType: string;
  }) =>
    requestJson<{ id: string }>('/api/tariffs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getEnergy: () =>
    requestJson<{ records: EnergyRecord[]; forecast: AiForecastResult }>('/api/energy'),

  getAiRecommendations: () => requestJson<AiRecommendation[]>('/api/ai/recommendations'),
  applyAiSchedule: (capKw = 400, recommendationId?: string) =>
    requestJson<{ applied: boolean; capKw: number }>('/api/ai/apply', {
      method: 'POST',
      body: JSON.stringify({ capKw, recommendationId }),
    }),
  recomputeAi: (transformerCapKw: number) =>
    requestJson<AiForecastResult>('/api/ai/recompute', {
      method: 'POST',
      body: JSON.stringify({ transformerCapKw }),
    }),

  getIotDevices: () => requestJson<IotDevice[]>('/api/iot/devices'),
  simulateIotPing: () =>
    requestJson<{
      chargerId: string;
      protocol: string;
      topic: string;
      payload: string;
      latencyMs: number;
      timestamp: string;
    }>('/api/iot/simulate', { method: 'POST' }),

  getReportsSummary: () => requestJson<ReportsSummary>('/api/reports/summary'),
  getSettings: () => requestJson<Record<string, string>>('/api/settings'),
  saveSettings: (settings: Record<string, string>) =>
    requestJson<{ saved: boolean }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  getAuthStatus: () => requestJson<AuthStatus>('/api/auth/status'),
  register: (payload: {
    name: string;
    email: string;
    mobileNumber: string;
    password: string;
    confirmPassword: string;
    termsAccepted: boolean;
  }) =>
    requestJson<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email?: string; password?: string; passcode?: string; rememberMe?: boolean }) =>
    requestJson<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  googleLogin: (credential: string, rememberMe = false) =>
    requestJson<AuthSessionResponse>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential, rememberMe }),
    }),
  claimAdminPasscode: (payload: { name?: string; email?: string; password: string }) =>
    requestJson<AuthSessionResponse>('/api/auth/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  forgotPassword: (email: string) =>
    requestJson<{ requested: boolean; emailConfigured: boolean; message: string }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),
  validateResetToken: (token: string) =>
    requestJson<{ valid: boolean }>(
      `/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`
    ),
  resetPassword: (payload: { token: string; password: string; confirmPassword: string }) =>
    requestJson<{ reset: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () =>
    requestJson<{ signedOut: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  getUsers: () => requestJson<UserAccount[]>('/api/users'),
  createUser: (payload: {
    name: string;
    email: string;
    mobileNumber?: string;
    role: UserRole;
    stationScope?: string;
    password: string;
  }) =>
    requestJson<UserAccount>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUserRole: (id: string, role: UserRole, stationScope?: string) =>
    requestJson<UserAccount>(`/api/users/${encodeURIComponent(id)}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role, stationScope }),
    }),

  getBackups: () =>
    requestJson<{ engine: string; backups: BackupMetadata[] }>('/api/backups'),
  createBackup: () =>
    requestJson<BackupMetadata>('/api/backups', {
      method: 'POST',
    }),
  async downloadBackup(filename: string): Promise<void> {
    const headers = new Headers();
    if (authToken) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
    const res = await fetch(apiUrl(`/api/backups/${encodeURIComponent(filename)}`), {
      credentials: 'include',
      headers,
    });
    if (res.status === 401) {
      unauthorizedListener?.();
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Failed to download backup (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
