import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.cadastrocriminal.app',
  appName: 'Cadastro Criminal',
  webDir: 'dist',
  android: { allowMixedContent: false, captureInput: true },
  server: { androidScheme: 'https' },
};

export default config;
