const UNITS = ["B", "KB", "MB", "GB", "TB"];

const round = (value: number) => Math.round(value * 10) / 10;

/** Formats a byte count with decimal units (1 KB = 1000 B) and at most one decimal place. */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (round(value) >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${round(value)} ${UNITS[unit]}`;
}
