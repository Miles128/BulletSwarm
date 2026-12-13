import { defineConfig } from 'vite';

export default defineConfig({
  // 相对路径产物，静态托管到任意子目录（如 GitHub Pages）都不会白屏
  base: './',
  build: {
    rollupOptions: {
      output: {
        // Phaser 体积固定且很少变动，单独分块以利用浏览器缓存
        manualChunks: { phaser: ['phaser'] },
      },
    },
    // Phaser 单块约 1.4MB，拆分后仍超过默认 500KB 警告线
    chunkSizeWarningLimit: 1600,
  },
});
