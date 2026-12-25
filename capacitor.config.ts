import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.stellardrop.game',
  appName: 'Stellar Drop',
  webDir: 'dist',
  backgroundColor: '#1a2658',
  android: { allowMixedContent: false },
  plugins: {
    // full screen; the space of a punch hole reaches the page as --safe-area-inset-*
    SystemBars: { hidden: true, style: 'DARK', insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
