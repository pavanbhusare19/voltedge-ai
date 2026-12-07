export const CURRENCY_CONFIG = {
  code: 'USD',
  symbol: '$',
  locale: 'en-US',
  decimals: 2,
  /**
   * Historical SQLite records (tariffs, sessions, transactions, wallets, energy grid prices)
   * were seeded and stored natively in US Dollars (USD). Values are formatted directly as USD
   * without applying silent conversion multipliers.
   */
  storageBaseline: 'NATIVE_USD',
} as const;

const standardFormatter = new Intl.NumberFormat(CURRENCY_CONFIG.locale, {
  style: 'currency',
  currency: CURRENCY_CONFIG.code,
  minimumFractionDigits: CURRENCY_CONFIG.decimals,
  maximumFractionDigits: CURRENCY_CONFIG.decimals,
});

const wholeFormatter = new Intl.NumberFormat(CURRENCY_CONFIG.locale, {
  style: 'currency',
  currency: CURRENCY_CONFIG.code,
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatCurrency(amount: number, options?: { whole?: boolean }): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return options?.whole ? wholeFormatter.format(safe) : standardFormatter.format(safe);
}

export function formatSignedCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = standardFormatter.format(Math.abs(safe));
  return safe < 0 ? `-${formatted}` : `+${formatted}`;
}

export function formatRatePerKwh(rate: number): string {
  return `${formatCurrency(rate)} / kWh`;
}

export function formatDailySavings(amount: number): string {
  return `${formatCurrency(amount)}/day`;
}

/**
 * Normalizes any legacy stored string rate like "$0.38 / kWh" to centralized USD formatting.
 */
export function formatTariffLabel(rawTariff: string): string {
  const parsed = parseFloat(String(rawTariff || '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return `${formatCurrency(0.38)} / kWh`;
  }
  return formatRatePerKwh(parsed);
}
