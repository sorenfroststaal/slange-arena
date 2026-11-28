'use strict'

const $ = id => document.getElementById(id)
const keys = [
  ['KeyD', 'KeyS', 'KeyA', 'KeyW', 'KeyQ', 'WASD · Q'],
  ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Slash', 'Pile · /'],
  ['KeyL', 'KeyK', 'KeyJ', 'KeyI', 'KeyU', 'IJKL · U'],
  ['Numpad6', 'Numpad2', 'Numpad4', 'Numpad8', 'Numpad0', 'Numpad · 0'],
  ['KeyN', 'KeyV', 'KeyC', 'KeyB', 'KeyX', 'BCVN · X']
]
const settings = ['bots', 'difficulty', 'mode', 'seconds', 'speed', 'size', 'wrap', 'rocks', 'feast', 'boost']
const pressed = new Set()
let pads = new Map()
let activePads = new Map()
let useBrowserPads = !window.desktop
const activatedBrowserPads = new Set()
let previous = new Map()
let match, paused, countdown, lastTime, scoreItems
const canvas = $('arena')
const context = canvas.getContext('2d')
let background
const ui = []
let saved = {}
try { saved = JSON.parse(localStorage.getItem('slange-arena-v1')) || {} } catch {}
const patterns = ['Ensfarvet', 'Striber', 'Prikker', 'Skæl']

for (let i = 0; i < 5; i++) {
  const row = document.createElement('div')
  row.className = 'row'
  row.innerHTML = '<input type="checkbox"><input maxlength="16"><input type="color"><select></select><select></select>'
  const [enabled, name, color, pattern, input] = row.children
  const player = saved.players?.[i] || {}
  for (const [element, label] of [[enabled, 'Aktiv'], [name, 'Navn'], [color, 'Farve'], [pattern, 'Mønster'], [input, 'Styring']]) {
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
  $('players').append(row)
  ui.push({ enabled, name, color, pattern, input })
}

for (const id of settings) {
  if (saved.settings?.[id] === undefined) continue
  if ($(id).type === 'checkbox') $(id).checked = saved.settings[id]
  else $(id).value = saved.settings[id]
}

function storeSettings() {
  const players = ui.map(({ enabled, name, color, pattern, input }) =>
    ({ enabled: enabled.checked, name: name.value, color: color.value, pattern: pattern.value, input: input.value }))
  const values = Object.fromEntries(settings.map(id => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value]))
  try { localStorage.setItem('slange-arena-v1', JSON.stringify({ players, settings: values })) } catch {}
}
$('lobby').addEventListener('change', storeSettings)

function readBrowserPads() {
  return Array.from(navigator.getGamepads?.() || []).flatMap(pad => {
    if (!pad?.connected || pad.mapping !== 'standard') return []
    const b = index => pad.buttons[index]?.pressed || false
    if (pad.buttons.some(button => button.pressed) || pad.axes.some(axis => Math.abs(axis) > 0.55)) activatedBrowserPads.add(pad.index)
    return [{
      slot: pad.index, x: pad.axes[0], y: pad.axes[1], right: b(15), down: b(13),
      left: b(14), up: b(12), boost: b(0) || b(7), start: b(9),
      active: activatedBrowserPads.has(pad.index)
    }]
  })
}

window.desktop?.onPads(state => {
  useBrowserPads = state === null
  activePads = new Map((state || []).map(pad => [pad.slot, pad]))
})
window.addEventListener("gamepaddisconnected", ({ gamepad }) => activatedBrowserPads.delete(gamepad.index))

function pollPads() {
  if (!document.hasFocus()) {
    previous.clear()
    return
  }
  pads = useBrowserPads ? new Map(readBrowserPads().map(pad => [pad.slot, pad])) : activePads
  if (!match) {
    const joined = [...pads.values()].filter(p => p.active).map(p => p.slot + 1).sort((a, b) => a - b)
    $('assign-pads').disabled = joined.length === 0
    const status = joined.length ? 'Aktive gamepads · ' + joined.join(', ') : 'Ingen aktive gamepads'
    if ($('pads').textContent !== status) $('pads').textContent = status
  }
  for (const pad of pads.values()) {
    if (!pad.start || previous.get(pad.slot)) continue
    if (!match) {
      if (ui.some(player => player.enabled.checked && player.input.value === String(pad.slot))) startMatch()
    } else if (match.snakes.some(snake => snake.pad === pad.slot)) {
      if (match.finished) startMatch()
      else togglePause()
    }
    break
  }
  previous = new Map([...pads].map(([slot, pad]) => [slot, pad.start]))
}

function setFullscreen() {
  if (window.desktop) window.desktop.toggleFullscreen()
  else if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen?.().catch(() => {})
}

function startMatch() {
  if (!$('bots').reportValidity()) return
  const entrants = ui.flatMap((player, index) => player.enabled.checked ? [{
    name: player.name.value.trim() || 'Spiller ' + (index + 1),
    color: player.color.value, pattern: player.pattern.value,
    keys: keys[index], pad: player.input.value === 'keyboard' ? null : Number(player.input.value)
  }] : [])
  const ids = entrants.filter(p => p.pad !== null).map(p => p.pad)
  const botCount = Number($('bots').value)
  const error = entrants.length === 0 ? 'Vælg mindst én lokal spiller.'
    : new Set(ids).size !== ids.length ? 'Hver spiller skal have sin egen gamepad.'
    : ids.some(id => !pads.get(id)?.active) ? 'Aktivér hver valgt gamepad med et knaptryk.'
    : $('mode').value === 'survival' && entrants.length + botCount < 2 ? 'Sidste slange kræver mindst to deltagere.'
    : ''
  $('error').textContent = error
  if (error) {
    if (match) goBack()
    return
  }
  for (let i = 0; i < botCount; i++) {
    entrants.push({ bot: true, name: 'Bot ' + (i + 1), color: '#b9c9c6', pattern: 'Prikker' })
  }
  const width = Number($('size').value)
  const options = { width, height: Math.round(width * 9 / 16), mode: $('mode').value,
    seconds: Number($('seconds').value), speed: Number($('speed').value),
    difficulty: $('difficulty').selectedIndex }
  for (const id of ['wrap', 'rocks', 'feast', 'boost']) options[id] = $(id).checked
  storeSettings()
  match = Arena.createMatch(options, entrants)
  paused = false
  countdown = 3
  lastTime = performance.now()
  $('scores').replaceChildren()
  scoreItems = match.snakes.map(snake => {
    const span = document.createElement('span')
    span.style.color = snake.color
    $('scores').append(span)
    return span
  })
  $('overlay').hidden = true
  $('lobby').hidden = true
  $('game').hidden = false
  $('pause').focus()
  resize()
}

function goBack() {
  match = null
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
  bg.fillStyle = '#0b2023'
  bg.fillRect(0, 0, width, height)
  bg.fillStyle = '#284548'
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) bg.fillRect(x + 0.46, y + 0.46, 0.08, 0.08)
  }
}

function disc(x, y, radius, color) {
  context.fillStyle = color
  context.beginPath()
  context.arc(x, y, radius, 0, Math.PI * 2)
  context.fill()
}

function draw() {
  const { width, height } = match.options
  if (!background) return
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.drawImage(background, 0, 0)
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
  for (const cell of match.obstacles) {
    const [x, y] = cell.split(',').map(Number)
    context.fillStyle = '#636b83'
    context.fillRect(x + 0.12, y + 0.12, 0.76, 0.76)
  }
  for (const [x, y] of match.food.values()) {
    disc(x + 0.5, y + 0.5, 0.28, '#f7b07c')
    disc(x + 0.43, y + 0.43, 0.10, '#ffead3')
  }
  for (const snake of match.snakes) {
    snake.body.forEach(([x, y], i) => {
      disc(x + 0.5, y + 0.5, i ? 0.47 : 0.5, snake.color)
      if (i === 0) {
        const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][snake.direction]
        for (const side of [-1, 1]) disc(x + 0.5 + dx * 0.2 + dy * 0.17 * side,
          y + 0.5 + dy * 0.2 + dx * 0.17 * side, 0.09, '#081316')
      } else if (snake.pattern === 'Striber' && i % 2 === 0) {
        context.fillStyle = '#071e2477'
        context.fillRect(x + 0.36, y + 0.16, 0.28, 0.68)
      } else if (snake.pattern === 'Prikker' || snake.pattern === 'Skæl') {
        disc(x + 0.5, y + 0.5, snake.pattern === 'Skæl' ? 0.29 : 0.14, '#071e2477')
      }
    })
    const label = snake.name + ' ' + snake.score + (snake.alive ? '' : ' ×')
    if (scoreItems[snake.index].textContent !== label) scoreItems[snake.index].textContent = label
  }
  const seconds = Math.ceil(match.time)
  $('clock').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  if (countdown > 0) {
    context.font = 'bold 4px system-ui'
    context.textAlign = 'center'
    context.fillStyle = '#ffffff'
    context.fillText(Math.ceil(countdown), width / 2, height / 2 + 1)
  }
}

function readDirection(pad) {
  if (pad.right) return 0
  if (pad.down) return 1
  if (pad.left) return 2
  if (pad.up) return 3
  if (Math.max(Math.abs(pad.x), Math.abs(pad.y)) < 0.5) return -1
  return Math.abs(pad.x) >= Math.abs(pad.y) ? (pad.x > 0 ? 0 : 2) : (pad.y > 0 ? 1 : 3)
}

function readInputs() {
  const boosts = new Set()
  for (const snake of match.snakes) {
    if (snake.bot) continue
    const pad = pads.get(snake.pad)
    if (snake.pad !== null && !pad?.active) continue
    const direction = pad ? readDirection(pad) : snake.keys.slice(0, 4).findIndex(code => pressed.has(code))
    if (direction >= 0) match.steer(snake, direction)
    if (pad ? pad.boost : pressed.has(snake.keys[4])) boosts.add(snake.index)
  }
  return boosts
}

function showOverlay() {
  const winners = match.winners.map(s => s.name).join(' og ')
  $('result').textContent = !match.finished ? 'Pause'
    : !winners ? 'Uafgjort' : match.winners.length > 1 ? 'Delt sejr' : 'Kampvinder'
  $('detail').textContent = match.finished ? winners : 'Tryk Start på din gamepad eller Esc for at fortsætte.'
  $('resume').hidden = match.finished
  $('overlay').hidden = false
  $(match.finished ? 'rematch' : 'resume').focus()
}

function togglePause() {
  if (!match || match.finished) return
  paused = !paused
  if (paused) showOverlay()
  else {
    $('overlay').hidden = true
    $('pause').focus()
    lastTime = performance.now()
  }
}

function frame(now) {
  pollPads()
  if (match && !paused && !match.finished) {
    const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000))
    lastTime = now
    if (countdown > 0) countdown -= dt
    else match.tick(dt, readInputs())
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
$('fullscreen').onclick = setFullscreen
$('start').onclick = startMatch
$('back').onclick = goBack
$('rematch').onclick = startMatch
$('resume').onclick = $('pause').onclick = togglePause
requestAnimationFrame(frame)
if (window.desktop) {
  $('quit').hidden = false
  $('quit').onclick = () => window.desktop.quit()
}
