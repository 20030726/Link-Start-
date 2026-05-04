export const APP_SURFACE = {
  name: 'desktop-app',
  status: 'planned',
  preferredShell: 'tauri',
  fallbackShell: 'electron',
} as const;

export const APP_RESPONSIBILITIES = [
  'desktop packaging',
  'native window shell',
  'filesystem integration',
  'desktop-specific settings',
] as const;
