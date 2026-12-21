import * as fs from 'fs';
import * as path from 'path';
import { exec, execSync } from 'child_process';
import Module from 'module';

const mockUserData = path.resolve('mock_data');
if (!fs.existsSync(mockUserData)) fs.mkdirSync(mockUserData, { recursive: true });

const mockApp = {
  name: 'kreo',
  getName: () => 'kreo',
  getVersion: () => '2.0.0',
  getAppPath: () => process.cwd(),
  getPath: (name: string) => path.join(mockUserData, name),
  whenReady: async () => {},
  on: () => {},
  commandLine: { appendSwitch: () => {} }
};
const mockElectron = {
  ipcMain: { handle: () => {}, on: () => {}, removeHandler: () => {} },
  app: mockApp,
  shell: { openExternal: () => {}, showItemInFolder: () => {} },
  dialog: { showMessageBox: async () => ({ response: 0 }) },
  BrowserWindow: class { loadURL() {} show() {} close() {} static getAllWindows() { return []; } },
  screen: { getPrimaryDisplay: () => ({ size: { width: 1920, height: 1080 }, scaleFactor: 1 }) }
};
const origRequire = (Module.prototype as any).require;
(Module.prototype as any).require = function(request: string) {
  if (request === 'electron') return mockElectron;
  return origRequire.apply(this, arguments);
};

import { keyboard, Key, mouse, Point } from '@nut-tree-fork/nut-js';

async function main() {
  console.log('[CPU-PROF] Running CPU profile benchmark on full command sequence...');
  // 1. Nut.js keyboard & mouse simulation
  await keyboard.pressKey(Key.LeftControl, Key.C);
  await keyboard.releaseKey(Key.C, Key.LeftControl);
  await mouse.scrollDown(300);
  
  // 2. File and memory ops
  const chatFile = path.join(mockUserData, 'kreo_memory.json');
  fs.writeFileSync(chatFile, JSON.stringify([{ role: 'user', content: 'test message' }]));
  fs.readFileSync(chatFile, 'utf8');

  // 3. SmartURLResolver
  const { smartNavigate } = await import('../src/main/logic/SmartURLResolver');
  await smartNavigate('weather');

  console.log('[CPU-PROF] Profile target sequence completed.');
}

main().catch(console.error);
