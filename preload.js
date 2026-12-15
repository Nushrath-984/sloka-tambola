const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = ch => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  pickFiles: call('pick-files'),
  readFiles: call('read-files'),
  onReadProgress: listener => {
    const handler = (_event, progress) => listener(progress);
    ipcRenderer.on('read-files-progress', handler);
    return () => ipcRenderer.removeListener('read-files-progress', handler);
  },
  exportPdf: call('export-pdf'),
  exportXlsx: call('export-xlsx'),
  pathForFile: file => webUtils.getPathForFile(file),
  showInFolder: call('show-in-folder'),
  quitApp: call('quit-app'),
  // history
  histIndex: call('hist-index'),
  histAddSources: call('hist-add-sources'),
  histGetSource: call('hist-get-source'),
  histDelSource: call('hist-del-source'),
  histSaveGame: call('hist-save-game'),
  histGetGame: call('hist-get-game'),
  histDelGame: call('hist-del-game'),
  histLogExport: call('hist-log-export')
});
