import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.techhash.regularpad',
  appName: 'Regular Pad',
  webDir: 'dist',
  server: {
    androidScheme: 'http',
    cleartext: true
  },
  android: {
    backgroundColor: '#0b0b0d',
    allowMixedContent: true
  }
};

export default config;
