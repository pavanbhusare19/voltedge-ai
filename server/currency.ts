export const SERVER_CURRENCY_CONFIG = {
  code: 'USD',
  symbol: '$',
  locale: 'en-US',
  decimals: 2,
  /**
   * All monetary fields in SQLite (tariffs.rate_per_kwh, charging_sessions.total_cost,
   * transactions.amount, customers.wallet_balance, energy_records.grid_price_usd,
   * ai_recommendations.estimated_savings_daily) are natively denominated in USD.
   * No silent historical currency conversion is applied.
   */
  storageBaseline: 'NATIVE_USD',
} as const;

export function formatUsdServer(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `$${safe.toFixed(SERVER_CURRENCY_CONFIG.decimals)}`;
}
