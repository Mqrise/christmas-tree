import { defineConfig } from 'vite';

// 相对路径，保证 GitHub Pages 子路径（/<repo>/）下资源可正常加载
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
});
