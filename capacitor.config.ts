import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.cinevault.library',
  appName: 'CineVault',
  webDir: 'dist',
  backgroundColor: '#09090B',
  android: {
    allowMixedContent: false,
    backgroundColor: '#09090B',
    buildOptions: {
      keystorePath: undefined,
      keystoreAlias: undefined,
    },
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#09090B',
      overlaysWebView: false,
    },
  },
};

export default config;
