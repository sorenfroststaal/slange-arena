const path = require('node:path')
const { app, BrowserWindow, ipcMain, Menu } = require('electron')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
// Electron owns the visible window, so SDL has no focused SDL window.
process.env.SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS = '1'
let controller
try {
  controller = require('@kmamal/sdl').controller
} catch (error) {
  console.error('SDL-controller kunne ikke startes:', error.message)
}

if (controller && process.platform === 'win32') {
  try {
    controller.addMappings(require('./controller-mappings.cjs'))
  } catch (error) {
    console.warn('De ekstra 8BitDo-profiler kunne ikke indlæses:', error.message)
  }
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  const window = new BrowserWindow({
    title: 'Slange Arena',
    fullscreen: true,
    backgroundColor: '#081316',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') }
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  const toggleFullscreen = () => window.setFullScreen(!window.isFullScreen())
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) {
      event.preventDefault()
      toggleFullscreen()
    }
  })
  ipcMain.on('fullscreen', toggleFullscreen)
  ipcMain.on('quit-game', () => app.quit())
  if (!controller) {
    window.webContents.on('did-finish-load', () => window.webContents.send('controller-states',
      { available: false, connected: 0, states: [] }))
    window.loadFile('index.html')
    return
  }
  const devices = new Map()

  function connect(device) {
    if (devices.has(device.id)) return
    try {
      const pad = controller.openDevice(device)
      const entry = { pad, device, slot: null }
      devices.set(device.id, entry)
      pad.on('buttonDown', () => activate(entry))
      pad.on('close', () => devices.delete(device.id))
    } catch (error) {
      console.error('Gamepad kunne ikke åbnes:', error.message)
    }
  }

  function activate(entry) {
    if (entry.slot !== null) return
    const taken = new Set(Array.from(devices.values(), other => other.slot))
    entry.slot = [0, 1, 2, 3, 4].find(slot => !taken.has(slot)) ?? null
  }

  controller.on('deviceAdd', ({ device }) => connect(device))
  controller.devices.forEach(connect)

  ipcMain.on('rumble', (event, slot) => {
    if (event.sender !== window.webContents || !Number.isInteger(slot)) return
    const entry = [...devices.values()].find(device => device.slot === slot)
    try {
      if (entry?.pad && !entry.pad.closed && entry.pad.hasRumble) entry.pad.rumble(0.38, 0.23, 150)
    } catch {
      // Some wireless controllers report rumble support but reject individual requests.
    }
  })

  window.loadFile('index.html')
  const timer = setInterval(() => {
    if (!window.isFocused() || window.webContents.isLoading()) return
    const states = []
    for (const entry of devices.values()) {
      const { pad, device } = entry
      if (pad.closed) continue
      const axis = pad.axes
      const b = pad.buttons
      if (entry.slot === null && (Object.values(b).some(Boolean) ||
          Math.hypot(axis.leftStickX, axis.leftStickY) > 0.6)) activate(entry)
      if (entry.slot === null) continue
      states.push({ slot: entry.slot, deviceName: device.name, x: axis.leftStickX, y: axis.leftStickY, active: true,
        right: b.dpadRight, down: b.dpadDown, left: b.dpadLeft, up: b.dpadUp,
        boost: b.a || axis.rightTrigger > 0.5, start: b.start, a: b.a, b: b.b, color: b.x, pattern: b.y, name: b.leftShoulder })
    }
    window.webContents.send('controller-states', { available: true, connected: devices.size, states })
  }, 16)
  window.on('closed', () => clearInterval(timer))
})

app.on('window-all-closed', () => app.quit())
