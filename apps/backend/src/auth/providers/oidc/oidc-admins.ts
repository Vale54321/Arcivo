import type { SettingValues } from '@arcivo/api-contracts';

/** The group whose members are administrators, or null if roles are managed in Arcivo. */
export function syncedAdminGroup(settings: Readonly<SettingValues>): string | null {
  if (!settings['auth.oidc.enabled'] || !settings['auth.oidc.syncAdmins']) return null;
  return settings['auth.oidc.adminGroup'] || null;
}
