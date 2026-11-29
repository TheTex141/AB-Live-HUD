// Run the HUD server without Electron:  node server/standalone.js [dataDir]
const path = require('path');
const { createServer } = require('./index');
const dataDir = process.argv[2] || path.join(__dirname, '..', 'data');
createServer({ dataDir }).start();
