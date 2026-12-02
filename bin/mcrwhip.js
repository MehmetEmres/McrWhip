#!/usr/bin/env node
const path = require('path');
const { spawn } = require('child_process');

let electronBinary;
try {
  electronBinary = require('electron');
} catch (e) {
  console.error('Could not load Electron. Try: npm install -g mcrwhip');
  process.exit(1);
}

const appPath = path.resolve(__dirname, '..');

// Ek argümanları (ör. --settings) uygulamaya ilet
const child = spawn(electronBinary, [appPath, ...process.argv.slice(2)], {
  detached: true,
  stdio: 'ignore',
  windowsHide: true,
});

child.on('error', (err) => {
  console.error('Failed to start McrWhip:', err.message);
  process.exit(1);
});

child.unref();
