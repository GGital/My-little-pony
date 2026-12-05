/** "76%": the server sends unrounded rates from 0 to 1; the page rounds half up to a whole percent, "—" for none (Sprint 3 contracts §0.1). */
export const formatRate = (rate: number | null): string => (rate === null ? '—' : `${Math.round(rate * 100 + 1e-9)}%`);
