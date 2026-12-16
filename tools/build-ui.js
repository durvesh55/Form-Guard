/** Builds the React UI (ui/) into the extension:  npm run build:ui */
'use strict';
const path = require('path');
const root = path.join(__dirname, '..');
for (const [from, to] of [['index.jsx', 'content/tooltip.js'], ['popup.jsx', 'popup/tabs.js']]) {
  require('esbuild').buildSync({
    entryPoints: [path.join(root, 'ui', from)],
    outfile: path.join(root, 'extension', to),
    bundle: true, minify: true, jsx: 'automatic', charset: 'ascii', target: 'chrome110',
    define: { 'process.env.NODE_ENV': '"production"' },
    banner: { js: '/* GENERATED from ui/ by "npm run build:ui". Do not edit. */' },
    logLevel: 'info',
  });
}
