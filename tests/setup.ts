import { vi } from 'vitest';
import * as path from 'path';
import { mkdirSync } from 'node:fs';

mkdirSync(path.join(__dirname, '..', 'mock_data'), { recursive: true });

// Mock electron completely
vi.mock('electron', () => {
  return {
    ipcMain: {
      handle: vi.fn(),
      on: vi.fn(),
    },
    app: {
      getPath: (name: string) => path.join(__dirname, '..', 'mock_data', name),
      whenReady: async () => {},
      on: vi.fn(),
    },
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
    },
    BrowserWindow: {
      getFocusedWindow: () => null,
      getAllWindows: () => [],
    },
    shell: {
      openExternal: vi.fn().mockResolvedValue(true),
    },
    clipboard: {
      _text: '',
      writeText(str: string) {
        this._text = str
      },
      readText() {
        return this._text
      }
    },
  };
});

vi.mock('electron-store', () => {
  return {
    default: class Store {
      store: any = {};
      get(key: string) { return this.store[key]; }
      set(key: string, val: any) { this.store[key] = val; }
    }
  };
});
