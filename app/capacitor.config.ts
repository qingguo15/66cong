import type { CapacitorConfig } from '@capacitor/cli';

/** 6冲 Android 壳：加载本地构建产物，单机模式不访问任何后端 */
const config: CapacitorConfig = {
  appId: 'com.chong6.app',
  appName: '6冲',
  webDir: 'apps/web/dist',
  android: {
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
