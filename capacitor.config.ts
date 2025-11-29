import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sikotter.app',
  appName: 'Sikotter',
  webDir: 'out',
  server: {
    // 開発時はローカルサーバーを指定
    // 本番時はここをあなたのサーバーURLに変更
    url: 'http://localhost',
    cleartext: true, // HTTP許可（開発用）
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#1d9bf0',
      showSpinner: false,
    },
    StatusBar: {
      style: 'dark',
      backgroundColor: '#1d9bf0',
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
  },
  android: {
    allowMixedContent: true, // 開発用
  },
  ios: {
    contentInset: 'automatic',
    scheme: 'Sikotter',
  },
};

export default config;
