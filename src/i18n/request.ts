import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { isSupportedLocale, LOCALE_COOKIE_NAME, type AppLocale } from './locales';

type MessageTree = Record<string, unknown>;

function isPlainObject(value: unknown): value is MessageTree {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepMergeMessages(base: MessageTree, override: MessageTree): MessageTree {
  const result: MessageTree = { ...base };
  for (const [key, overrideVal] of Object.entries(override)) {
    const baseVal = result[key];
    if (isPlainObject(baseVal) && isPlainObject(overrideVal)) {
      result[key] = deepMergeMessages(baseVal, overrideVal);
    } else {
      result[key] = overrideVal;
    }
  }
  return result;
}

export default getRequestConfig(async () => {
  let cookieLocale: string | undefined;
  try {
    const cookieStore = await cookies();
    cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  } catch {
    cookieLocale = undefined;
  }

  const envLocale = process.env.NEXT_PUBLIC_APP_LOCALE;
  const locale: AppLocale = isSupportedLocale(cookieLocale)
    ? cookieLocale
    : isSupportedLocale(envLocale)
      ? envLocale
      : 'en';

  const baseMessages = (await import('../../messages/en.json')).default as MessageTree;

  if (locale === 'en') {
    return {
      locale,
      messages: baseMessages,
    };
  }

  let messages: MessageTree = baseMessages;
  try {
    const localeMessages = (await import(`../../messages/${locale}.json`))
      .default as MessageTree;
    messages = deepMergeMessages(baseMessages, localeMessages);
  } catch {
    messages = baseMessages;
  }

  return {
    locale,
    messages,
  };
});
