import { ipcMain } from 'electron';
import { CapabilityRegistry } from '../core/capabilities/CapabilityRegistry';
import { CapabilityMarketplace } from '../core/capabilities/CapabilityMarketplace';

export function registerCapabilityHandlers() {
  ipcMain.handle('get-installed-capabilities', () => {
    return CapabilityRegistry.getAllCapabilities();
  });

  ipcMain.handle('get-marketplace-capabilities', () => {
    return CapabilityMarketplace.getAvailableCapabilities();
  });

  ipcMain.handle('install-capability', async (event, id: string) => {
    return await CapabilityMarketplace.installCapability(id);
  });

  ipcMain.handle('toggle-capability', (event, id: string) => {
    const cap = CapabilityRegistry.getCapability(id);
    if (cap) {
      cap.enabled = !cap.enabled;
      // Technically should re-save to registry cache
      CapabilityRegistry.registerCapability(cap);
      return true;
    }
    return false;
  });

  console.log('[CapabilityHandlers] Registered IPC handlers for Capability Center.');
}
