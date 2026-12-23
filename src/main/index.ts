import { app, ipcMain } from 'electron'
import path from 'node:path'
import './utils/logInit'
import '@common/error'
import {
  initGlobalData,
  initSingleInstanceHandle,
  applyElectronEnvParams,
  setUserDataPath,
  registerDeeplink,
  listenerAppEvent,
} from './app'
import { isLinux } from '@common/utils'
import { initAppSetting } from '@main/app'
import registerModules from '@main/modules'
import { AiStore } from './ai/aiStore'
import { registerAiHandlers } from './ipc/aiHandlers'

// 初始化应用
const init = () => {
  console.log('init')
  if (process.env.BUILD_WIN7 == 'true') import('./utils/winLegacy')
  void initAppSetting().then(() => {
    // AI-Rec: only local IPC handlers are added; existing modules stay intact.
    registerAiHandlers({
      ipcMain,
      store: new AiStore({ baseDir: path.join(app.getPath('userData'), 'LxDatas', 'ai') }),
    })
    registerModules()
    global.lx.event_app.app_inited()
  })
}

initGlobalData()
// One-click classroom demo uses an isolated profile when this variable is set.
// Normal launches ignore it and keep the standard Electron userData location.
// Read from globalThis so webpack's compile-time `process.env` map does not
// replace this runtime-only variable with undefined.
const demoUserDataDir = globalThis.process.env.LX_DEMO_USER_DATA
if (demoUserDataDir) {
  app.setPath('userData', path.resolve(demoUserDataDir))
}
initSingleInstanceHandle()
applyElectronEnvParams()
setUserDataPath()
registerDeeplink(init)
listenerAppEvent(init)


// https://github.com/electron/electron/issues/16809
void app.whenReady().then(() => {
  isLinux ? setTimeout(init, 300) : init()
})
