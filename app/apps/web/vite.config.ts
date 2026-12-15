import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 本地开发走同源代理（/api、/socket.io → localhost:3000）；
 * 部署时可用 VITE_API_BASE / VITE_WS_BASE 覆盖为独立域名。
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VITE_DEV_SERVER_ORIGIN || 'http://localhost:3000';

  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: 5173,
      // 沙箱预览通过外部域名反代访问，默认仅允许 localhost，会返回 403 Blocked request
      allowedHosts: true,
      proxy: {
        '/api': { target, changeOrigin: true },
        '/socket.io': { target, ws: true, changeOrigin: true },
      },
    },
    // 生产产物预览：vite preview 也不会读取 server.proxy，需要单独声明
    preview: {
      host: '0.0.0.0',
      port: 4173,
      allowedHosts: true,
      proxy: {
        '/api': { target, changeOrigin: true },
        '/socket.io': { target, ws: true, changeOrigin: true },
      },
    },
    // game-core 是 workspace 链接的 CJS 包，不在 node_modules 下，需显式纳入 commonjs 转换
    optimizeDeps: {
      include: ['@6chong/game-core'],
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      commonjsOptions: {
        include: [/node_modules/, /packages\/game-core/],
      },
    },
  };
});
