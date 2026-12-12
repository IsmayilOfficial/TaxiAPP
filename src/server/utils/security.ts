export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return false;
    }

    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return true;
    }
    if (parsed.protocol === 'https:' && host.endsWith('.run.app')) {
      return true;
    }

    const extraOrigins = [
      process.env['APP_URL'],
      ...(process.env['ALLOWED_ORIGINS'] || '').split(','),
    ]
      .map((s) => (s || '').trim())
      .filter(Boolean);

    return extraOrigins.some((allowed) => {
      try {
        return new URL(allowed).origin === parsed.origin;
      } catch {
        return allowed === parsed.origin;
      }
    });
  } catch {
    return false;
  }
}

export function sanitizeImageUrl(raw: unknown): { valid: boolean; value: string } {
  const value = String(raw || '').trim();
  if (!value) {
    return { valid: true, value: '' };
  }
  if (value.startsWith('/') && !value.startsWith('//')) {
    return { valid: true, value };
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, value: parsed.toString() };
    }
    return { valid: false, value: '' };
  } catch {
    return { valid: false, value: '' };
  }
}
