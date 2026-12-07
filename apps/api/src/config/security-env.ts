export const MIN_SECRET_LENGTH = 32;

function requireStrongSecret(envKey: string): string {
  const value = process.env[envKey]?.trim();
  if (!value || value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `Konfigurasi keamanan tidak valid: environment variable ${envKey} wajib diset dengan panjang minimal ${MIN_SECRET_LENGTH} karakter.`,
    );
  }
  return value;
}

export function getJwtSecret(): string {
  return requireStrongSecret('JWT_SECRET');
}

export function getRequiredServiceTokens(): Map<string, string> {
  const tokens = new Map<string, string>();
  tokens.set('kepegawaian', requireStrongSecret('SERVICE_TOKEN_KEPEGAWAIAN'));
  tokens.set('penggajian', requireStrongSecret('SERVICE_TOKEN_PENGGAJIAN'));

  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('SERVICE_TOKEN_') || !value?.trim()) {
      continue;
    }
    const clientName = key
      .slice('SERVICE_TOKEN_'.length)
      .toLowerCase()
      .replace(/_/g, '-');
    if (!tokens.has(clientName)) {
      const trimmed = value.trim();
      if (trimmed.length < MIN_SECRET_LENGTH) {
        throw new Error(
          `Konfigurasi keamanan tidak valid: ${key} wajib minimal ${MIN_SECRET_LENGTH} karakter.`,
        );
      }
      tokens.set(clientName, trimmed);
    }
  }

  return tokens;
}

export function validateSecurityEnv(): void {
  getJwtSecret();
  getRequiredServiceTokens();
}
