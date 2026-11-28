import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';

const single = !!process.env.SINGLE;

export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: [svelte(), ...(single ? [viteSingleFile()] : [])],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    // three in a piece of its own, which changes only when three does, so a visit after a new release fetches the
    // app's own code again and keeps three from the last one. The single file inlines everything instead.
    rollupOptions: single ? {} : { output: { manualChunks: (id: string) => (/[\\/]node_modules[\\/]three[\\/]/.test(id) ? 'three' : undefined) } }
  },
  // Agent worktrees under .claude are separate checkouts with their own tests.
  test: { exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'] },
  server: { watch: { ignored: ['**/.claude/**'] } }
});
