export type TimeParts = { hh?: number | null; mm?: number | null; ss?: number | null };

const toInt0 = (n: unknown) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.trunc(v));
};

export const formatNumberTrim = (value: number, maxDecimals = 2): string => {
  if (!Number.isFinite(value)) return '0';
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round(value * factor) / factor;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(maxDecimals).replace(/\.?0+$/, '');
};

export const formatTimeUnitShort = (unit?: string | null): string => {
  const u = String(unit ?? '').trim().toLowerCase();
  if (u === 'min' || u === 'mins' || u === 'minute' || u === 'minutes') return 'm';
  if (u === 'hr' || u === 'hrs' || u === 'hour' || u === 'hours') return 'h';
  return unit ?? '';
};

export const formatTimeValueShort = (value: number, unit?: string | null): string => {
  const u = formatTimeUnitShort(unit);
  const n = formatNumberTrim(value, 2);
  if (!u) return n;
  // For short unit glyphs (m/h/s), no space; otherwise keep a space.
  if (u.length <= 2) return `${n}${u}`;
  return `${n} ${u}`;
};

const secondsToParts = (totalSeconds: number, fmt?: string | null): TimeParts => {
  const f = String(fmt ?? '').toLowerCase();
  const total = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));

  if (f === 'mm:ss') {
    const mm = Math.floor(total / 60);
    const ss = total % 60;
    return { hh: 0, mm, ss };
  }

  const hh = Math.floor(total / 3600);
  const rem = total - hh * 3600;
  const mm = Math.floor(rem / 60);
  const ss = rem - mm * 60;
  return { hh, mm, ss };
};

export const formatTimePartsSmart = (parts?: TimeParts | null, fmt?: string | null): string => {
  if (!parts) return '';

  const f = String(fmt ?? '').toLowerCase();
  const hh = toInt0(parts.hh);
  const mm = toInt0(parts.mm);
  const ss = toInt0(parts.ss);

  if (f === 'hh:mm') {
    const out: string[] = [];
    if (hh > 0) out.push(`${hh}h`);
    if (mm > 0 || hh === 0) out.push(`${mm}m`);
    return out.length ? out.join(' ') : '0m';
  }

  if (f === 'mm:ss') {
    const out: string[] = [];
    if (mm > 0) out.push(`${mm}m`);
    if (ss > 0 || mm === 0) out.push(`${ss}s`);
    return out.length ? out.join(' ') : '0s';
  }

  // hh:mm:ss (or unknown parts format)
  const out: string[] = [];
  if (hh > 0) out.push(`${hh}h`);
  if (mm > 0) out.push(`${mm}m`);
  if (ss > 0) out.push(`${ss}s`);
  return out.length ? out.join(' ') : '0s';
};

export const formatTimeSecondsSmart = (totalSeconds: number, fmt?: string | null): string => {
  const parts = secondsToParts(totalSeconds, fmt);
  return formatTimePartsSmart(parts, fmt);
};

export const formatTimeProgressDuration = (
  totalSeconds: number,
  fmt?: string | null,
  unit?: string | null
): string => {
  const format = String(fmt ?? '').toLowerCase();
  const seconds = Math.max(0, Math.round(Number.isFinite(totalSeconds) ? totalSeconds : 0));

  if (format === 'hh:mm' || format === 'hh:mm:ss' || format === 'mm:ss') {
    return formatTimeSecondsSmart(seconds, format);
  }

  if (format === 'minutes') {
    return formatTimeValueShort(seconds / 60, unit || 'm');
  }

  if (format === 'hours') {
    if (seconds % 3600 === 0) {
      return formatTimeValueShort(seconds / 3600, unit || 'h');
    }
    return formatTimeSecondsSmart(seconds, seconds % 60 === 0 ? 'hh:mm' : 'hh:mm:ss');
  }

  const preferredUnit = formatTimeUnitShort(unit || null);
  if (preferredUnit === 'm') {
    return formatTimeValueShort(seconds / 60, preferredUnit);
  }
  if (preferredUnit === 'h') {
    if (seconds % 3600 === 0) {
      return formatTimeValueShort(seconds / 3600, preferredUnit);
    }
    return formatTimeSecondsSmart(seconds, seconds % 60 === 0 ? 'hh:mm' : 'hh:mm:ss');
  }

  return formatTimeSecondsSmart(seconds, fmt);
};
