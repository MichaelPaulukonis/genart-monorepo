const { resolve } = require('path')
const { defineConfig } = require('vite')
const { version } = require('./package.json')

module.exports = defineConfig({
  root: __dirname,
  // Shown in the help dialog; package.json is the only version source (scripts/validate-versions.js).
  define: { __APP_VERSION__: JSON.stringify(version) },
  base: process.env.DEPLOY_ENV === 'GH_PAGES' ? '/color-separator/' : '',
  server: {
    port: 5181,
    open: true,
    fs: {
      allow: [
        resolve(__dirname, '../..'),
        resolve(__dirname, '../../node_modules')
      ]
    }
  },
  build: {
    outDir: '../../dist/apps/color-separator',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html')
      }
    }
  }
})
