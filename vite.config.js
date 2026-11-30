import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' makes every built file path relative, so the site works at any
// address, including a GitHub Pages project URL (username.github.io/repo-name/).
// Navigation uses the URL hash (#/object/...), so refreshing any stop works.
export default defineConfig({
  base: './',
  plugins: [react()],
})
