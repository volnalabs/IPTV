// Мост между окном приложения и главным процессом Electron: передаёт заголовки активного потока
// (User-Agent, Referer, #EXTHTTP/#KODIPROP) без открытия Node API веб-странице.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('__iptvDesktop', {
  setStreamHeaders(payload) {
    try {
      return ipcRenderer.sendSync('iptv:stream-headers', payload || null);
    } catch (_) {
      return false;
    }
  },
  clearStreamHeaders() {
    try {
      return ipcRenderer.sendSync('iptv:clear-stream-headers');
    } catch (_) {
      return false;
    }
  },
  setPowerSave(active) {
    try {
      ipcRenderer.send('iptv:power-save', !!active);
    } catch (_) {}
  },
  exitFullscreen() {
    try {
      ipcRenderer.send('iptv:exit-fullscreen');
    } catch (_) {}
  },
});
