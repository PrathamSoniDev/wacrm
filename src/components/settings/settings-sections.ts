import {
  Code2,
  Coins,
  FileText,
  Inbox,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  MailCheck,
  Palette,
  PlugZap,
  Shield,
  Tags,
  User,
  UsersRound,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/**
 * Settings information architecture for the redesigned page.
 *
 * The flat tab strip became a grouped left rail with a new Overview
 * landing. The URL query param stays `?tab=` (deep-linkable, and it
 * keeps the existing links in sidebar.tsx / header.tsx working) — we
 * just map the old values onto the new sections.
 */
export const SETTINGS_SECTIONS = [
  'overview',
  'profile',
  'security',
  'appearance',
  'whatsapp',
  'templates',
  'quick-replies',
  'inbox',
  'fields',
  'deals',
  'members',
  'web-widget',
  'api',
  'reports',
  'support',
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const DEFAULT_SECTION: SettingsSection = 'overview';

/**
 * Centralized feature flag controlling visibility of the Login & Security
 * section in the Settings UI. Flip to `true` to restore it without touching
 * underlying authentication routes or security components.
 */
export const SHOW_LOGIN_SECURITY_SETTINGS = false;

/**
 * Centralized feature flag controlling visibility of the "Setup Instructions"
 * (Create a Meta App / developers.facebook.com docs) sidebar inside
 * Settings → WhatsApp. Flip to `true` to restore it cleanly.
 */
export const SHOW_META_APP_SETUP_GUIDE = true;

export function isSectionVisible(section: SettingsSection): boolean {
  if (section === 'security') {
    return SHOW_LOGIN_SECURITY_SETTINGS;
  }
  return true;
}

export const VISIBLE_SETTINGS_SECTIONS: readonly SettingsSection[] =
  SETTINGS_SECTIONS.filter(isSectionVisible);

/** Rail grouping. `adminOnly` items are hidden for non-admins. */
export interface SectionMeta {
  id: SettingsSection;
  label: string;
  icon: LucideIcon;
  group: 'top' | 'account' | 'workspace';
}

export const SECTION_META: Record<SettingsSection, SectionMeta> = {
  overview: { id: 'overview', label: 'Overview', icon: LayoutGrid, group: 'top' },
  profile: { id: 'profile', label: 'Your profile', icon: User, group: 'account' },
  security: { id: 'security', label: 'Login & security', icon: Shield, group: 'account' },
  appearance: { id: 'appearance', label: 'Appearance', icon: Palette, group: 'account' },
  whatsapp: { id: 'whatsapp', label: 'WhatsApp', icon: PlugZap, group: 'workspace' },
  templates: { id: 'templates', label: 'Templates', icon: FileText, group: 'workspace' },
  'quick-replies': { id: 'quick-replies', label: 'Quick replies', icon: Zap, group: 'workspace' },
  inbox: { id: 'inbox', label: 'Inbox', icon: Inbox, group: 'workspace' },
  fields: { id: 'fields', label: 'Fields & tags', icon: Tags, group: 'workspace' },
  deals: { id: 'deals', label: 'Deals & currency', icon: Coins, group: 'workspace' },
  members: { id: 'members', label: 'Team members', icon: UsersRound, group: 'workspace' },
  'web-widget': { id: 'web-widget', label: 'Website widget', icon: Code2, group: 'workspace' },
  api: { id: 'api', label: 'API keys', icon: KeyRound, group: 'workspace' },
  reports: { id: 'reports', label: 'Monthly reports', icon: MailCheck, group: 'workspace' },
  support: { id: 'support', label: 'Support & about', icon: LifeBuoy, group: 'account' },
};

export const RAIL_GROUPS: { label: string | null; group: SectionMeta['group'] }[] = [
  { label: null, group: 'top' },
  { label: 'Account', group: 'account' },
  { label: 'Workspace', group: 'workspace' },
];

function isSection(value: string | null): value is SettingsSection {
  return !!value && (SETTINGS_SECTIONS as readonly string[]).includes(value);
}

/**
 * Resolve a raw `?tab=` value to a section. Legacy tabs from the old
 * flat layout collapse onto their new home (Tags + Custom fields → the
 * merged "Fields & tags" section). Hidden sections or unknown/empty
 * values fall back to the Overview landing.
 */
export function resolveSection(raw: string | null): SettingsSection {
  const candidate: SettingsSection =
    raw === 'tags' || raw === 'custom-fields'
      ? 'fields'
      : isSection(raw)
        ? raw
        : DEFAULT_SECTION;

  return isSectionVisible(candidate) ? candidate : DEFAULT_SECTION;
}
