import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SECTION,
  SHOW_LOGIN_SECURITY_SETTINGS,
  SHOW_META_APP_SETUP_GUIDE,
  VISIBLE_SETTINGS_SECTIONS,
  isSectionVisible,
  resolveSection,
} from './settings-sections';

describe('settings-sections visibility', () => {
  it('hides security section when SHOW_LOGIN_SECURITY_SETTINGS is false', () => {
    expect(SHOW_LOGIN_SECURITY_SETTINGS).toBe(false);
    expect(isSectionVisible('security')).toBe(false);
    expect(VISIBLE_SETTINGS_SECTIONS).not.toContain('security');
  });

  it('hides Meta App setup guide while keeping WhatsApp credentials tab visible', () => {
    expect(SHOW_META_APP_SETUP_GUIDE).toBe(false);
    expect(isSectionVisible('whatsapp')).toBe(true);
    expect(resolveSection('whatsapp')).toBe('whatsapp');
  });

  it('redirects ?tab=security to overview while security section is hidden', () => {
    expect(resolveSection('security')).toBe(DEFAULT_SECTION);
  });

  it('keeps all other sections and legacy aliases accessible', () => {
    expect(isSectionVisible('overview')).toBe(true);
    expect(isSectionVisible('profile')).toBe(true);
    expect(isSectionVisible('whatsapp')).toBe(true);
    expect(isSectionVisible('reports')).toBe(true);
    expect(resolveSection('profile')).toBe('profile');
    expect(resolveSection('tags')).toBe('fields');
    expect(resolveSection('custom-fields')).toBe('fields');
    expect(resolveSection('unknown')).toBe('overview');
  });
});
