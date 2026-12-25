export const LOCALE_COOKIE_NAME = 'NEXT_LOCALE';

export const SUPPORTED_LOCALES = ['en', 'pt', 'es', 'hi', 'ko'] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export interface LocaleMeta {
  code: AppLocale;
  label: string;
  nativeLabel: string;
  short: string;
}

export const LOCALE_META: readonly LocaleMeta[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', short: 'EN' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', short: 'PT' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', short: 'ES' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', short: 'HI' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어', short: 'KO' },
] as const;

export function isSupportedLocale(value: unknown): value is AppLocale {
  return (
    typeof value === 'string' &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}
