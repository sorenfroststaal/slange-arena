'use strict'

const $ = id => document.getElementById(id)
const keys = [
  ['KeyD', 'KeyS', 'KeyA', 'KeyW', 'KeyQ', 'WASD · Q'],
  ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Slash', 'Pile · /'],
  ['KeyL', 'KeyK', 'KeyJ', 'KeyI', 'KeyU', 'IJKL · U'],
  ['Numpad6', 'Numpad2', 'Numpad4', 'Numpad8', 'Numpad0', 'Numpad · 0'],
  ['KeyN', 'KeyV', 'KeyC', 'KeyB', 'KeyX', 'BCVN · X']
]
const settings = ['bots', 'difficulty', 'steering', 'mode', 'seconds', 'speed', 'size', 'snake-scale', 'pellet-scale', 'controller-source', 'wrap', 'self-pass', 'rocks', 'feast', 'boost', 'gold', 'sound', 'vibration']
const pressed = new Set()
let pads = new Map()
let activePads = new Map()
let useBrowserPads = !window.desktop
let sdlAvailable = false
let sdlConnected = 0
let browserConnected = 0
let previousSource = null
const activatedBrowserPads = new Set()
let previous = new Map()
let match, paused, countdown, lastTime, scoreItems
let missingPads = []
let series, seriesOptions, seriesEntrants
let menuSlot = null
let audio
let naming, nameKey = 0
let lastLine
let feedUntil = 0
const readyPads = new Set()
const respawnMarkers = new Map()
const canvas = $('arena')
const context = canvas.getContext('2d')
let background
const ui = []
let saved = {}
try { saved = JSON.parse(localStorage.getItem('slange-arena-v1')) || {} } catch {}
const botColors = ['#7beccd', '#ff9c67', '#8aa6ff', '#fb8ed0', '#e8db71']
const pelletColors = ['#ffdc66', '#ff82bc', '#7cecd2', '#9eafff']
const effects = []
const segmentSprites = new Map()
let previousHeads = new Map()
const sensitivities = {
  low: { deadzone: 0.42, turn: 0.72 },
  normal: { deadzone: 0.25, turn: 1 },
  high: { deadzone: 0.13, turn: 1.35 }
}
const patterns = ['Ensfarvet', 'Striber', 'Prikker', 'Skæl']

for (let i = 0; i < 5; i++) {
  const row = document.createElement('div')
  row.className = 'row'
  row.innerHTML = '<input type="checkbox"><input maxlength="16"><input type="color"><select></select><select></select><select class="sensitivity"></select>'
  const [enabled, name, color, pattern, input, sensitivity] = row.children
  const player = saved.players?.[i] || {}
  for (const [element, label] of [[enabled, 'Aktiv'], [name, 'Navn'], [color, 'Farve'], [pattern, 'Mønster'], [input, 'Styring'], [sensitivity, 'Controllerfølsomhed']]) {
    element.setAttribute('aria-label', 'Spiller ' + (i + 1) + ' – ' + label)
  }
  enabled.checked = player.enabled ?? i < 4
  name.value = player.name ?? 'Spiller ' + (i + 1)
  color.value = player.color ?? Arena.colors[i]
  for (const value of patterns) pattern.add(new Option(value, value))
  pattern.value = patterns.includes(player.pattern) ? player.pattern : patterns[0]
  input.add(new Option(keys[i][5], 'keyboard'))
  for (let n = 0; n < 5; n++) input.add(new Option('Gamepad ' + (n + 1), String(n)))
  input.value = player.input ?? 'keyboard'
  for (const [value, label] of [['low', 'Rolig'], ['normal', 'Normal'], ['high', 'Følsom']]) {
    sensitivity.add(new Option(label, value))
  }
  sensitivity.value = Object.hasOwn(sensitivities, player.sensitivity) ? player.sensitivity : 'normal'
  const sensitivityLabel = document.createElement('label')
  sensitivityLabel.className = 'sensitivity-label'
  sensitivityLabel.append('Controllerfølsomhed ', sensitivity)
  row.append(sensitivityLabel)
  $('players').append(row)
  const status = document.createElement('span')
  status.className = 'ready-status'
  row.append(status)
  ui.push({ enabled, name, color, pattern, input, sensitivity, status })
}

for (const id of settings) {
  if (saved.settings?.[id] === undefined) continue
  if ($(id).type === 'checkbox') $(id).checked = saved.settings[id]
  else $(id).value = saved.settings[id]
}

function storeSettings() {
  const players = ui.map(({ enabled, name, color, pattern, input, sensitivity }) =>
    ({ enabled: enabled.checked, name: name.value, color: color.value, pattern: pattern.value, input: input.value, sensitivity: sensitivity.value }))
  const values = Object.fromEntries(settings.map(id => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value]))
  try { localStorage.setItem('slange-arena-v1', JSON.stringify({ players, settings: values })) } catch {}
}
$('lobby').addEventListener('change', storeSettings)

function readBrowserPads() {
  const connected = Array.from(navigator.getGamepads?.() || []).filter(pad => pad?.connected)
  browserConnected = connected.length
  return connected.flatMap(pad => {
    if (!pad?.connected || pad.mapping !== 'standard') return []
    const b = index => pad.buttons[index]?.pressed || false
    if (pad.buttons.some(button => button.pressed) || pad.axes.some(axis => Math.abs(axis) > 0.55)) activatedBrowserPads.add(pad.index)
    return [{
      slot: pad.index, deviceName: pad.id, x: pad.axes[0], y: pad.axes[1], right: b(15), down: b(13),
      left: b(14), up: b(12), boost: b(0) || b(7), start: b(9), a: b(0), b: b(1), color: b(2), pattern: b(3), name: b(4),
      active: activatedBrowserPads.has(pad.index)
    }]
  })
}

window.desktop?.onPads(({ available, connected, states }) => {
  sdlAvailable = available
  sdlConnected = connected
  activePads = new Map(states.map(pad => [pad.slot, pad]))
})
window.addEventListener("gamepaddisconnected", ({ gamepad }) => activatedBrowserPads.delete(gamepad.index))

function pollPads() {
  if (!document.hasFocus()) {
    previous.clear()
    return
  }
  const browserPads = new Map(readBrowserPads().map(pad => [pad.slot, pad]))
  if (!match) {
    const preference = $('controller-source').value
    const browserActive = [...browserPads.values()].some(pad => pad.active && pad.slot < 5)
    useBrowserPads = preference === 'web' || (preference === 'auto' &&
      (!sdlAvailable || (browserActive && (activePads.size === 0 || previousSource === 'web'))))
    const source = useBrowserPads ? 'web' : 'sdl'
    if (previousSource !== null && previousSource !== source) {
      previous.clear()
      readyPads.clear()
      menuSlot = null
      if (naming) closeNameEditor()
    }
    previousSource = source
  }
  pads = useBrowserPads ? browserPads : activePads
  if (!match) {
    const joined = [...pads.values()].filter(pad => pad.active && pad.slot < 5).sort((a, b) => a.slot - b.slot)
    $('assign-pads').disabled = joined.length === 0
    const sourceLabel = useBrowserPads ? 'Browser' : 'SDL'
    const detected = useBrowserPads ? browserConnected : sdlConnected
    const status = joined.length ? sourceLabel + ' · ' + joined.map(pad =>
      (pad.slot + 1) + ': ' + (pad.deviceName || 'Gamepad')).join(' · ')
      : !useBrowserPads && !sdlAvailable ? 'SDL er ikke tilgængelig. Vælg Automatisk eller Browserregistrering.'
      : sourceLabel + ' · ' + detected + ' registreret, 0 aktive. Tryk på en knap eller bevæg venstre stick.'
    if ($('pads').textContent !== status) $('pads').textContent = status
  }
  if (match && !match.finished) {
    const missing = match.snakes.filter(snake => snake.pad != null && !pads.get(snake.pad)?.active)
    if (missing.map(s => s.index).join() !== missingPads.map(s => s.index).join()) {
      missingPads = missing
      if (missing.length && !paused) {
        paused = true
        showOverlay()
      } else if (paused) {
        updatePauseDetail()
      }
    }
  }
  const connected = [...pads.values()].filter(pad => pad.active && pad.slot < 5)
  if (!connected.some(pad => pad.slot === menuSlot)) menuSlot = connected[0]?.slot ?? null
  const namingAtStart = naming
  if (namingAtStart && !pads.get(namingAtStart.slot)?.active) closeNameEditor()
  for (const pad of connected) {
    const old = previous.get(pad.slot)
    const hit = button => pad[button] && !old?.[button]
    const vertical = (state, sign) => state && state.y * sign > 0.58 && Math.abs(state.y) >= Math.abs(state.x)
    const horizontal = (state, sign) => state && state.x * sign > 0.58 && Math.abs(state.x) > Math.abs(state.y)
    const up = hit('up') || (vertical(pad, -1) && !vertical(old, -1))
    const down = hit('down') || (vertical(pad, 1) && !vertical(old, 1))
    const left = hit('left') || (horizontal(pad, -1) && !horizontal(old, -1))
    const right = hit('right') || (horizontal(pad, 1) && !horizontal(old, 1))
    const menuHit = button => ({ up, down, left, right })[button] ?? hit(button)
    if (up || down || left || right || hit('a') || hit('b') || hit('start')) menuSlot = pad.slot
    if (namingAtStart || naming) {
      if (naming?.slot === pad.slot) editNameWithPad(menuHit)
      continue
    }
    if (!match) {
      const assigned = ui.find(row => row.enabled.checked && row.input.value === String(pad.slot))
      if (hit('a')) {
        unlockSound()
        const selected = document.activeElement
        if (!assigned || !selected?.closest('#host-ready, #assign-pads, #controller-source, .sensitivity, .settings, .mutators, footer')) {
          joinOrReady(pad.slot)
        } else if (selected.matches('button, input[type=checkbox]')) selected.click()
        else navigateLobby(false, false, false)
      }
      const player = ui.find(row => row.enabled.checked && row.input.value === String(pad.slot))
      if (player && hit('name')) openNameEditor(player, pad.slot)
      if (player && hit('color')) {
        const colors = [...Arena.colors, '#ff994d', '#ff8dd5', '#8af1c1']
        player.color.value = colors[(colors.indexOf(player.color.value) + 1) % colors.length]
        readyPads.delete(pad.slot)
        storeSettings()
      }
      if (player && hit('pattern')) {
        player.pattern.selectedIndex = (player.pattern.selectedIndex + 1) % player.pattern.options.length
        readyPads.delete(pad.slot)
        storeSettings()
      }
      if (hit('b')) {
        readyPads.delete(pad.slot)
        $('host-ready').focus()
      }
      if (up || down || left || right) navigateLobby(up, down, left)
      if (hit('start')) {
        unlockSound()
        const waiting = ui.some(row => row.enabled.checked && row.input.value !== 'keyboard' &&
          !readyPads.has(Number(row.input.value)))
        if (waiting) $('error').textContent = 'Alle tilmeldte gamepads skal melde klar med A/kryds.'
        else startMatch()
      }
    } else if (match.finished || paused) {
      const buttons = [...$('overlay').querySelectorAll('button')].filter(button => !button.hidden && !button.disabled)
      if (left || right || up || down) focusStep(buttons, left || up ? -1 : 1)
      if (hit('a') && buttons.includes(document.activeElement)) document.activeElement.click()
      else if (hit('start')) {
        if (match.finished) $('rematch').click()
        else togglePause()
      } else if (hit('b')) {
        if (match.finished) goBack()
        else togglePause()
      }
    } else if (hit('start') && match.snakes.some(snake => snake.pad === pad.slot)) togglePause()
  }
  previous = new Map(connected.map(pad => [pad.slot, pad]))
  if (!match) {
    $('host-ready').hidden = menuSlot === null
    for (const slot of readyPads) if (!pads.get(slot)?.active) readyPads.delete(slot)
    for (const player of ui) {
      const slot = Number(player.input.value)
      const status = player.enabled.checked && player.input.value !== 'keyboard'
        ? (!pads.get(slot)?.active ? 'Afbrudt' : readyPads.has(slot) ? 'Klar' : 'Tryk A/kryds')
        : ''
      if (player.status.textContent !== status) player.status.textContent = status
    }
  }
}

function joinOrReady(slot) {
  let player = ui.find(row => row.enabled.checked && row.input.value === String(slot))
  if (!player) {
    player = ui.find(row => !row.enabled.checked || row.input.value === 'keyboard')
    if (!player) return
    player.enabled.checked = true
    player.input.value = String(slot)
    readyPads.add(slot)
    storeSettings()
  } else if (!readyPads.delete(slot)) readyPads.add(slot)
  $('error').textContent = ''
}

function focusStep(elements, direction) {
  if (!elements.length) return
  const index = elements.indexOf(document.activeElement)
  const next = index < 0 ? (direction > 0 ? 0 : elements.length - 1)
    : (index + direction + elements.length) % elements.length
  elements[next].focus()
}

function navigateLobby(up, down, left) {
  const elements = [...$('lobby').querySelectorAll('#host-ready, #assign-pads, #controller-source, .sensitivity, .settings select, .settings input, .mutators input, footer button')]
    .filter(element => !element.hidden && !element.disabled)
  const selected = document.activeElement
  if (up || down || !elements.includes(selected)) focusStep(elements, up ? -1 : 1)
  else if (selected.matches('select, input[type=number]')) {
    const direction = left ? -1 : 1
    if (selected.matches('select')) {
      selected.selectedIndex = (selected.selectedIndex + direction + selected.length) % selected.length
    } else if (left) selected.stepDown()
    else selected.stepUp()
    selected.dispatchEvent(new Event('change', { bubbles: true }))
  } else if (selected.matches('input[type=checkbox]')) selected.click()
  else focusStep(elements, left ? -1 : 1)
}

const nameKeys = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ0123456789 ', '-', 'Lille/stor']
let lowerCase = false
const nameButtons = nameKeys.map(letter => {
  const button = document.createElement('button')
  button.textContent = letter === ' ' ? 'Mellemrum' : letter
  button.onclick = () => {
    if (letter === 'Lille/stor') {
      lowerCase = !lowerCase
      nameButtons.forEach((key, index) => {
        if (index < 29) key.textContent = lowerCase ? nameKeys[index].toLowerCase() : nameKeys[index]
      })
    } else if ($('name-edit').value.length < 16) {
      $('name-edit').value += lowerCase ? letter.toLowerCase() : letter
    }
  }
  $('name-keys').append(button)
  return button
})

function openNameEditor(player, slot) {
  naming = { player, slot }
  nameKey = 0
  const defaultName = 'Spiller ' + (ui.indexOf(player) + 1)
  $('name-edit').value = player.name.value === defaultName ? '' : player.name.value
  $('name-edit').placeholder = defaultName
  $('name-dialog').showModal()
  nameButtons[0].focus()
}

function editNameWithPad(hit) {
  if (hit('start')) {
    $('name-save').click()
    return
  }
  if (hit('name')) {
    closeNameEditor()
    return
  }
  if (hit('b')) $('name-delete').click()
  if (hit('a')) nameButtons[nameKey].click()
  const movement = hit('left') ? -1 : hit('right') ? 1 : hit('up') ? -8 : hit('down') ? 8 : 0
  if (movement) {
    nameKey = (nameKey + movement + nameButtons.length) % nameButtons.length
    nameButtons[nameKey].focus()
  }
}

function closeNameEditor() {
  naming = null
  $('name-dialog').close()
}

$('name-delete').onclick = () => { $('name-edit').value = Array.from($('name-edit').value).slice(0, -1).join('') }
$('name-save').onclick = () => {
  if (naming) {
    naming.player.name.value = $('name-edit').value.trim() || 'Spiller ' + (ui.indexOf(naming.player) + 1)
    storeSettings()
  }
  closeNameEditor()
}
$('name-cancel').onclick = closeNameEditor
$('name-dialog').addEventListener('cancel', event => {
  event.preventDefault()
  closeNameEditor()
})
$('name-edit').addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault()
    $('name-save').click()
  }
})

function setFullscreen() {
  if (window.desktop) window.desktop.toggleFullscreen()
  else if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen?.().catch(() => {})
}

function startMatch() {
  unlockSound()
  if (!$('bots').reportValidity()) return
  const entrants = ui.flatMap((player, index) => player.enabled.checked ? [{
    playerNumber: index + 1, name: player.name.value.trim() || 'Spiller ' + (index + 1),
    color: player.color.value, pattern: player.pattern.value,
    keys: keys[index], pad: player.input.value === 'keyboard' ? null : Number(player.input.value),
    stickDeadzone: sensitivities[player.sensitivity.value].deadzone,
    turnSensitivity: player.input.value === 'keyboard' ? 1 : sensitivities[player.sensitivity.value].turn
  }] : [])
  const ids = entrants.filter(p => p.pad !== null).map(p => p.pad)
  const botCount = Number($('bots').value)
  const error = entrants.length === 0 ? 'Vælg mindst én lokal spiller.'
    : new Set(ids).size !== ids.length ? 'Hver spiller skal have sin egen gamepad.'
    : ids.some(id => !pads.get(id)?.active) ? 'Aktivér hver valgt gamepad med et knaptryk.'
    : $('mode').value !== 'score' && entrants.length + botCount < 2 ? 'Sidste slange kræver mindst to deltagere.'
    : ''
  $('error').textContent = error
  if (error) {
    if (match) goBack()
    return
  }
  for (let i = 0; i < botCount; i++) {
    entrants.push({ bot: true, name: 'Bot ' + (i + 1), color: botColors[i % botColors.length], pattern: patterns[(i + 1) % patterns.length] })
  }
  const width = Number($('size').value)
  const options = { width, height: Math.round(width * 9 / 16), mode: $('mode').value === 'series' ? 'survival' : $('mode').value, steering: $('steering').value,
    snakeScale: Number($('snake-scale').value), pelletScale: Number($('pellet-scale').value),
    seconds: Number($('seconds').value), speed: Number($('speed').value),
    difficulty: $('difficulty').selectedIndex }
  for (const id of ['wrap', 'rocks', 'feast', 'boost', 'gold']) options[id] = $(id).checked
  options.selfPass = $('self-pass').checked
  storeSettings()
  series = $('mode').value === 'series' ? Arena.createSeries(entrants) : null
  if (series) options.seconds = 30
  seriesOptions = options
  seriesEntrants = entrants
  startRound()
}

function startRound() {
  match = Arena.createMatch(seriesOptions, seriesEntrants)
  $('round').hidden = !series
  if (series) $('round').textContent = 'Runde ' + (series.played + 1) + ' / 5'
  $('feed').hidden = true
  $('awards').hidden = true
  feedUntil = 0
  respawnMarkers.clear()
  effects.length = 0
  previousHeads.clear()
  segmentSprites.clear()
  paused = false
  missingPads = []
  pressed.clear()
  countdown = 3
  lastTime = performance.now()
  $('scores').replaceChildren()
  scoreItems = match.snakes.map(snake => {
    const span = document.createElement('span')
    span.className = 'score-item'
    const label = document.createElement('span')
    label.style.color = snake.color
    span.append(label)
    let meter
    if (match.options.boost && !snake.bot) {
      meter = document.createElement('progress')
      meter.max = 1
      meter.value = 1
      meter.style.accentColor = snake.color
      meter.setAttribute('aria-label', 'Turbo for ' + snake.name)
      span.append(meter)
    }
    $('scores').append(span)
    return { label, meter }
  })
  $('overlay').hidden = true
  $('lobby').hidden = true
  $('game').hidden = false
  $('pause').focus()
  resize()
}

function goBack() {
  match = null
  series = null
  $('game').hidden = true
  $('lobby').hidden = false
  $('start').focus()
}

function resize() {
  if (!match) return
  const { width, height } = match.options
  const board = $('board')
  const scale = Math.min((board.clientWidth - 2) / width, (board.clientHeight - 2) / height)
  if (scale <= 0) return
  canvas.style.width = width * scale + 2 + 'px'
  canvas.style.height = height * scale + 2 + 'px'
  canvas.width = Math.round(width * scale * devicePixelRatio)
  canvas.height = Math.round(height * scale * devicePixelRatio)
  background = document.createElement('canvas')
  background.width = canvas.width
  background.height = canvas.height
  const bg = background.getContext('2d')
  bg.scale(canvas.width / width, canvas.height / height)
  const floor = bg.createLinearGradient(0, 0, width, height)
  floor.addColorStop(0, '#25326a')
  floor.addColorStop(0.56, '#173957')
  floor.addColorStop(1, '#25305e')
  bg.fillStyle = floor
  bg.fillRect(0, 0, width, height)
  // Staggered tiles keep the arena visible without looking like a grid of legal moves.
  for (let y = 0; y <= height; y += 2) {
    for (let x = -2; x <= width; x += 3) {
      const offset = y % 4 ? 1.5 : 0
      bg.fillStyle = (x + y) % 3 ? '#77cfff12' : '#a69bff15'
      bg.beginPath()
      bg.roundRect(x + offset + 0.05, y + 0.05, 2.9, 1.9, 0.39)
      bg.fill()
    }
  }
  bg.strokeStyle = match.options.wrap ? '#9bfff089' : '#9baaff91'
  bg.lineWidth = 0.12
  bg.strokeRect(0.1, 0.1, width - 0.2, height - 0.2)
}

function dot(ctx, x, y, radius, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function segmentSprite(color, pattern) {
  const key = color + pattern
  if (segmentSprites.has(key)) return segmentSprites.get(key)
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 64
  const ctx = sprite.getContext('2d')
  const shine = ctx.createRadialGradient(23, 17, 3, 32, 30, 27)
  shine.addColorStop(0, '#ffffffaf')
  shine.addColorStop(0.43, '#ffffff10')
  shine.addColorStop(1, '#171b516c')
  dot(ctx, 33, 36, 27, '#101b404d')
  dot(ctx, 32, 30, 26, color)
  dot(ctx, 32, 30, 26, shine)
  if (pattern === 'Striber') {
    ctx.fillStyle = '#18154742'
    ctx.fillRect(28, 10, 8, 39)
  } else if (pattern === 'Prikker') {
    for (const [x, y] of [[23, 29], [36, 37], [38, 23]]) dot(ctx, x, y, 3.5, '#fff8')
  } else if (pattern === 'Skæl') {
    ctx.strokeStyle = '#322b645c'
    ctx.lineWidth = 2.6
    for (const x of [24, 38]) {
      ctx.beginPath()
      ctx.arc(x, 29, 8, -1.02, 1.02)
      ctx.stroke()
    }
  }
  segmentSprites.set(key, sprite)
  return sprite
}

function paintSnake(snake, time) {
  const body = snake.body
  if (!body.length) return
  const segment = segmentSprite(snake.color, snake.pattern)
  for (let i = body.length - 1; i > 0; i--) {
    const [x, y] = body[i]
    const size = match.options.snakeScale * Math.min(1.13, 0.66 + (body.length - i) * 0.15)
    context.drawImage(segment, x + 0.5 - size / 2, y + 0.5 - size / 2, size, size)
  }

  const [x, y] = body[0]
  const angle = match.options.steering === 'free' ? snake.angle : snake.direction * Math.PI / 2
  context.save()
  context.translate(x + 0.5, y + 0.5)
  context.rotate(angle)
  context.scale(match.options.snakeScale, match.options.snakeScale)
  if (snake.boosting) {
    for (let i = 1; i <= 3; i++) {
      dot(context, -0.49 - i * 0.21, Math.sin(time * 11 + i) * 0.15, 0.11 - i * 0.014,
        i % 2 ? '#fff191de' : snake.color)
    }
  }
  context.drawImage(segmentSprite(snake.color, 'Ensfarvet'), -0.72, -0.72, 1.44, 1.44)
  for (const side of [-1, 1]) {
    const eye = side * 0.22
    dot(context, 0.16, eye, 0.158, '#fff8e9')
    dot(context, 0.216, eye, 0.091, '#18203f')
    dot(context, 0.247, eye - 0.032, 0.033, '#fff')
  }
  context.strokeStyle = '#241c555e'
  context.lineWidth = 0.035
  context.beginPath()
  context.arc(0.25, 0, 0.12, -0.68, 0.68)
  context.stroke()
  context.restore()

  if (!snake.bot) {
    context.font = '600 0.61px system-ui'
    context.textAlign = 'center'
    context.lineWidth = 0.12
    context.strokeStyle = '#1c245c'
    context.strokeText(snake.name, x + 0.5, y - 0.25)
    context.fillStyle = '#fff8ed'
    context.fillText(snake.name, x + 0.5, y - 0.25)
  }
}

function draw() {
  const { width, height } = match.options
  if (!background) return
  const time = performance.now() / 1000
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.drawImage(background, 0, 0)
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
  for (const cell of match.obstacles) {
    const [x, y] = cell.split(',').map(Number)
    context.fillStyle = '#30265a'
    context.beginPath()
    context.roundRect(x + 0.08, y + 0.17, 0.84, 0.76, 0.17)
    context.fill()
    context.fillStyle = '#8077bc'
    context.beginPath()
    context.roundRect(x + 0.08, y + 0.08, 0.84, 0.74, 0.17)
    context.fill()
    context.fillStyle = '#a79ddd'
    context.fillRect(x + 0.24, y + 0.21, 0.45, 0.09)
  }
  for (const [id, [x, y]] of match.food) {
    const color = pelletColors[((Math.round(x * 3 + y * 5) % pelletColors.length) + pelletColors.length) % pelletColors.length]
    const radius = match.options.pelletScale * (0.245 + Math.sin(time * 4 + x + y) * 0.038)
    dot(context, x + 0.5, y + 0.5, radius + 0.12, color + '25')
    dot(context, x + 0.5, y + 0.5, radius, color)
    dot(context, x + 0.44, y + 0.43, radius * 0.29, '#fff9ec')
    const amount = match.foodAmounts.get(id) || 1
    if (amount > 1) {
      context.font = 'bold 0.32px system-ui'
      context.textAlign = 'center'
      context.fillStyle = '#182445'
      context.fillText(amount, x + 0.5, y + 0.61)
    }
  }
  if (match.gold) {
    const { point: [x, y], time: remaining } = match.gold
    const radius = (remaining > 0 ? 0.57 + Math.sin(time * 12) * 0.09 : 0.48) * match.options.pelletScale
    dot(context, x + 0.5, y + 0.5, radius + 0.27, '#ffe48845')
    if (remaining <= 0) dot(context, x + 0.5, y + 0.5, radius, '#ffca3b')
    context.strokeStyle = '#ffed95'
    context.lineWidth = 0.10
    context.beginPath()
    context.arc(x + 0.5, y + 0.5, radius, 0, Math.PI * 2)
    context.stroke()
    context.fillStyle = remaining > 0 ? '#fff0a2' : '#6a3913'
    context.font = 'bold 0.55px system-ui'
    context.textAlign = 'center'
    context.fillText(remaining > 0 ? Math.ceil(remaining) : '+5', x + 0.5, y + 0.69)
  }
  if (feedUntil && time > feedUntil) {
    $('feed').hidden = true
    feedUntil = 0
  }
  for (const snake of match.snakes) {
    const head = snake.body[0]
    if (head) previousHeads.set(snake.index, head)
    else if (previousHeads.has(snake.index)) {
      effects.push({ point: previousHeads.get(snake.index), color: snake.color, time })
      previousHeads.delete(snake.index)
    }
    if (snake.shield > 0) context.globalAlpha = Math.sin(time * 23) > 0 ? 0.48 : 0.85
    paintSnake(snake, time)
    context.globalAlpha = 1
    if (head && snake.playerNumber && (countdown > 0 || (respawnMarkers.get(snake.index) || 0) > time)) {
      const [x, y] = head
      const markerY = Math.max(0.85, y - 0.8)
      dot(context, x + 0.5, markerY, 0.55, snake.color)
      context.font = 'bold 0.73px system-ui'
      context.fillStyle = '#17203b'
      context.textAlign = 'center'
      context.fillText(snake.playerNumber, x + 0.5, markerY + 0.25)
    }
    const item = scoreItems[snake.index]
    const status = snake.alive ? '' : match.options.mode === 'score' && !match.finished
      ? ' · tilbage om ' + Math.max(1, Math.ceil(snake.respawn)) + ' s' : ' · ude'
    const label = snake.name + ' ' + snake.score + (series ? ' · ' + series.wins[snake.index] + ' vundne' : '')
      + (snake.eliminations ? ' · ' + snake.eliminations + ' slået ud' : '') + status
    if (item.label.textContent !== label) item.label.textContent = label
    if (item.meter && item.meter.value !== snake.energy) item.meter.value = snake.energy
  }
  while (effects.length && time - effects[0].time > 0.48) effects.shift()
  for (const effect of effects) {
    const age = (time - effect.time) / 0.48
    context.globalAlpha = 1 - age
    for (let i = 0; i < 9; i++) {
      const angle = i * Math.PI * 2 / 9
      const distance = 0.4 + age * 1.8
      dot(context, effect.point[0] + 0.5 + Math.cos(angle) * distance,
        effect.point[1] + 0.5 + Math.sin(angle) * distance, (1 - age) * 0.16 + 0.035, effect.color)
    }
  }
  context.globalAlpha = 1
  const seconds = Math.ceil(match.time)
  $('clock').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  if (countdown > 0) {
    context.font = 'bold 4px system-ui'
    context.textAlign = 'center'
    context.fillStyle = '#ffffff'
    context.fillText(Math.ceil(countdown), width / 2, height / 2 + 1)
  }
}

function readDirection(pad, direction, deadzone) {
  const opposite = (direction + 2) % 4
  const buttons = [pad.right, pad.down, pad.left, pad.up]
  if (buttons.some(Boolean)) return buttons.findIndex((held, index) => held && index !== opposite)
  const x = Math.abs(pad.x)
  const y = Math.abs(pad.y)
  const threshold = Math.min(0.65, deadzone + 0.20)
  if (Math.max(x, y) < threshold) return -1
  const horizontal = pad.x > 0 ? 0 : 2
  const vertical = pad.y > 0 ? 1 : 3
  const [primary, secondary] = x >= y ? [horizontal, vertical] : [vertical, horizontal]
  if (Math.min(x, y) >= threshold && Math.abs(x - y) < 0.18 &&
      primary === opposite) return secondary
  return primary
}

function readInputs() {
  const boosts = new Set()
  for (const snake of match.snakes) {
    if (snake.bot) continue
    const pad = pads.get(snake.pad)
    if (snake.pad !== null && !pad?.active) continue
    if (match.options.steering === 'free') {
      const held = i => pad ? [pad.right, pad.down, pad.left, pad.up][i] : pressed.has(snake.keys[i])
      let x = Number(Boolean(held(0))) - Number(Boolean(held(2)))
      let y = Number(Boolean(held(1))) - Number(Boolean(held(3)))
      if (pad && Math.hypot(pad.x, pad.y) >= snake.stickDeadzone) {
        x = pad.x
        y = pad.y
      }
      if (x || y) match.aim(snake, Math.atan2(y, x))
    } else {
      const direction = pad ? readDirection(pad, snake.direction, snake.stickDeadzone)
        : [...pressed].reverse().map(code => snake.keys.indexOf(code)).find(index =>
          index >= 0 && index < 4 && index !== (snake.direction + 2) % 4) ?? -1
      if (direction >= 0) match.steer(snake, direction)
    }
    if (pad ? pad.boost : pressed.has(snake.keys[4])) boosts.add(snake.index)
  }
  return boosts
}

function unlockSound() {
  if (!$('sound').checked || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') audio.resume().catch(() => {})
  } catch {}
}

function tone(type) {
  if (!$('sound').checked || audio?.state !== 'running') return
  const notes = { eat: [600, 960, 0.065, 0.032], gold: [640, 1300, 0.18, 0.065], out: [190, 78, 0.19, 0.075] }
  const [start, end, length, volume] = notes[type]
  const now = audio.currentTime
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.frequency.setValueAtTime(start, now)
  oscillator.frequency.exponentialRampToValueAtTime(end, now + length)
  gain.gain.setValueAtTime(volume, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + length)
  oscillator.connect(gain).connect(audio.destination)
  oscillator.start(now)
  oscillator.stop(now + length)
}

function crashLine(snake, event) {
  const name = snake.name
  const opponent = match.snakes[event.owner]?.name
  const lines = {
    wall: [
      name + ' try-hardede direkte ind i væggen som verdens største unc.',
      name + ' gik efter et speedrun. Kanten havde andre planer.',
      name + ' testede, om muren var kosmetisk. Den bestod testen.'
    ],
    rock: [
      name + ' tog en 1v1 mod en sten. Stenen behøvede ikke engang bevæge sig.',
      name + ' så en sten og tænkte: Den flytter sig nok.',
      name + ' har officielt tabt til banens mest stillesiddende spiller.'
    ],
    head: [
      name + ' gik all-in på øjenkontakt. Det blev dyrt.',
      name + ' spillede chicken. Ingen af slangerne havde læst reglerne.',
      name + ' og en modstander gik efter præcis samme pixel. Klassisk.'
    ],
    body: event.owner === snake.index ? [
      name + ' blev outplayed af sin egen hale.',
      name + ' tegnede en cirkel og glemte udgangen.',
      name + ' satte en fælde og kom selv først.'
    ] : [
      name + ' tog genvejen gennem ' + opponent + '. Den var lukket.',
      name + ' blev pakket pænt ind af ' + opponent + '.',
      opponent + ' byggede en mur. ' + name + ' stod for kvalitetstesten.'
    ]
  }[event.cause]
  const choices = lines.filter(line => line !== lastLine)
  lastLine = choices[Math.floor(Math.random() * choices.length)]
  return lastLine
}

function reactToEvents() {
  let sound
  const messages = []
  for (const event of match.events.splice(0)) {
    const snake = match.snakes[event.snake]
    if (event.type === 'respawn') {
      respawnMarkers.set(snake.index, performance.now() / 1000 + 1.35)
      continue
    }
    if (event.type === 'out') {
      messages.push(crashLine(snake, event))
      if (!snake.bot) {
        sound = 'out'
        if ($('vibration').checked && snake.pad != null) {
          if (useBrowserPads) {
            navigator.getGamepads?.()[snake.pad]?.vibrationActuator?.playEffect('dual-rumble', {
              duration: 150, strongMagnitude: 0.38, weakMagnitude: 0.23
            })?.catch(() => {})
          } else window.desktop?.rumble(snake.pad)
        }
      }
    } else if (event.type === 'gold') {
      messages.push(snake.name + ' så noget, der glimtede, og mistede al selvkontrol. +5!')
      if (sound !== 'out') sound = 'gold'
    } else if (!snake.bot && !sound) sound = 'eat'
  }
  if (sound) tone(sound)
  if (messages.length) {
    $('feed').textContent = messages.slice(-2).join('  /  ')
    $('feed').hidden = false
    feedUntil = performance.now() / 1000 + 2.5
  }
}

function showAwards() {
  const awards = $('awards')
  awards.replaceChildren()
  const totals = series?.totals ?? match.snakes
  for (const [label, field, unit] of [['Slikposerøver', 'eaten', 'piller'],
    ['Største ballademager', 'eliminations', 'slået ud'], ['Landets længste slange', 'longest', 'led']]) {
    const best = Math.max(...totals.map(player => player[field]))
    const names = match.snakes.filter(snake => totals[snake.index][field] === best).map(snake => snake.name)
    const title = document.createElement('dt')
    const value = document.createElement('dd')
    title.textContent = label
    value.textContent = best > 0 ? names.join(', ') + ' · ' + best + ' ' + unit : 'Ingen endnu'
    awards.append(title, value)
  }
  awards.hidden = false
}

function showOverlay() {
  const advancing = series && !series.finished && match.finished
  const winningSnakes = series?.finished ? series.winners : match.winners
  const winners = winningSnakes.map(s => s.name).join(' og ')
  $('result').textContent = !match.finished ? 'Pause' : advancing ? 'Runde ' + series.played + ' slut'
    : !winners ? 'Uafgjort' : winningSnakes.length > 1 ? 'Delt sejr' : series ? 'Serievinder' : 'Kampvinder'
  if (match.finished) {
    $('detail').textContent = (winners || 'Uafgjort') + (series ? ' · ' + series.wins.map((wins, i) =>
      match.snakes[i].name + ' ' + wins).join(' / ') : '')
    $('rematch').disabled = false
    $('rematch').textContent = advancing ? 'Næste runde' : 'Spil igen'
    showAwards()
  } else updatePauseDetail()
  $('resume').hidden = match.finished
  $('overlay').hidden = false
  $(match.finished ? 'rematch' : missingPads.length ? 'back' : 'resume').focus()
}

function updatePauseDetail() {
  $('resume').disabled = missingPads.length > 0
  $('rematch').disabled = missingPads.length > 0
  $('detail').textContent = missingPads.length
    ? 'Genforbind gamepad til ' + missingPads.map(s => s.name).join(', ') + ', og tryk på en knap.'
    : 'Tryk Start på din gamepad eller Esc for at fortsætte.'
}

function togglePause() {
  if (!match || match.finished || (paused && missingPads.length)) return
  paused = !paused
  if (paused) showOverlay()
  else {
    $('overlay').hidden = true
    $('pause').focus()
    lastTime = performance.now()
    countdown = Math.max(countdown, 1)
  }
}

function frame(now) {
  pollPads()
  if (match && !paused && !match.finished) {
    const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000))
    lastTime = now
    const boosts = readInputs()
    if (countdown > 0) countdown -= dt
    else {
      match.tick(dt, boosts)
      reactToEvents()
      if (match.finished && series) series.add(match)
    }
    draw()
    if (match.finished) showOverlay()
  }
  requestAnimationFrame(frame)
}

window.addEventListener('keydown', event => {
  if (!match) return
  if (keys.some(set => set.includes(event.code))) {
    event.preventDefault()
    pressed.add(event.code)
  }
  if (event.code === 'Escape' && !event.repeat) togglePause()
})
window.addEventListener('keyup', event => pressed.delete(event.code))
window.addEventListener('blur', () => {
  pressed.clear()
  if (match && !paused && !match.finished) togglePause()
})
new ResizeObserver(() => { resize(); if (match) draw() }).observe($('board'))
$('assign-pads').onclick = () => {
  const slots = [...pads.values()].filter(pad => pad.active && pad.slot < 5).map(pad => pad.slot).sort()
  for (const [index, player] of ui.entries()) {
    const slot = slots[index]
    player.input.value = slot === undefined ? 'keyboard' : String(slot)
    if (slot !== undefined) player.enabled.checked = true
  }
  storeSettings()
}
function describeRules() {
  $('rules').textContent = 'Spis piller for at vokse (+1). Får du en anden til at ramme din krop, får du +3. '
    + ($('mode').value === 'score' ? 'Du kommer tilbage som lille efter ca. 1,5 sekunder.' : 'Sidste slange i live vinder. Ved tidens udløb afgør point det blandt de overlevende.')
    + ($('mode').value === 'series' ? ' Op til fem runder à 30 s. Først til tre rundesejre vinder.' : '')
  $('seconds').disabled = $('mode').value === 'series'
}
$('mode').addEventListener('change', describeRules)
window.addEventListener('pointerdown', unlockSound)
window.addEventListener('keydown', unlockSound)
describeRules()
$('host-ready').onclick = () => { if (menuSlot !== null) joinOrReady(menuSlot) }
$('fullscreen').onclick = setFullscreen
$('start').onclick = startMatch
$('back').onclick = goBack
$('rematch').onclick = () => {
  if (series && !series.finished) {
    const missing = seriesEntrants.some(player => player.pad != null && !pads.get(player.pad)?.active)
    if (missing) {
      $('detail').textContent = 'Genforbind alle tilmeldte gamepads og prøv igen.'
      return
    }
    startRound()
  } else startMatch()
}
$('resume').onclick = $('pause').onclick = togglePause
requestAnimationFrame(frame)
if (window.desktop) {
  $('quit').hidden = false
  $('quit').onclick = () => window.desktop.quit()
}
