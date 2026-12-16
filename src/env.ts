const warned = new Set<string>();

/** Logs a development hint once. Call sites must be guarded by `process.env.NODE_ENV`. */
export function warnOnce(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[react-viewport-lazy] ${message}`);
}
