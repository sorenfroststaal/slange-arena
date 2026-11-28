'use strict'

const $ = id => document.getElementById(id)
const keys = [
  ['KeyD', 'KeyS', 'KeyA', 'KeyW', 'KeyQ', 'WASD · Q'],
  ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Slash', 'Pile · /'],
  ['KeyL', 'KeyK', 'KeyJ', 'KeyI', 'KeyU', 'IJKL · U'],
  ['Numpad6', 'Numpad2', 'Numpad4', 'Numpad8', 'Numpad0', 'Numpad · 0'],
  ['KeyN', 'KeyV', 'KeyC', 'KeyB', 'KeyX', 'BCVN · X']
]
const settings = ['bots', 'difficulty', 'steering', 'mode', 'seconds', 'speed', 'size', 'wrap', 'rocks', 'feast', 'boost']
const pressed = new Set()
let pads = new Map()
let activePads = new Map()
let useBrowserPads = !window.desktop
const activatedBrowserPads = new Set()
let previous = new Map()
let match, paused, countdown, lastTime, scoreItems
let missingPads = []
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
    const joined = [...pads.values()].filter(p => p.active && p.slot < 5).map(p => p.slot + 1).sort((a, b) => a - b)
    $('assign-pads').disabled = joined.length === 0
    const status = joined.length ? 'Aktive gamepads · ' + joined.join(', ') : 'Ingen aktive gamepads'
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
  for (const pad of pads.values()) {
    if (!pad.active || !pad.start || previous.get(pad.slot)) continue
    if (!match) {
      if (!ui.some(player => player.enabled.checked && player.input.value === String(pad.slot))) continue
      startMatch()
    } else {
      if (!match.snakes.some(snake => snake.pad === pad.slot)) continue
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
    entrants.push({ bot: true, name: 'Bot ' + (i + 1), color: botColors[i % botColors.length], pattern: patterns[(i + 1) % patterns.length] })
  }
  const width = Number($('size').value)
  const options = { width, height: Math.round(width * 9 / 16), mode: $('mode').value, steering: $('steering').value,
    seconds: Number($('seconds').value), speed: Number($('speed').value),
    difficulty: $('difficulty').selectedIndex }
  for (const id of ['wrap', 'rocks', 'feast', 'boost']) options[id] = $(id).checked
  storeSettings()
  match = Arena.createMatch(options, entrants)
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
    if (options.boost && !snake.bot) {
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
    const size = Math.min(1.13, 0.66 + (body.length - i) * 0.15)
    context.drawImage(segment, x + 0.5 - size / 2, y + 0.5 - size / 2, size, size)
  }

  const [x, y] = body[0]
  const angle = match.options.steering === 'free' ? snake.angle : snake.direction * Math.PI / 2
  context.save()
  context.translate(x + 0.5, y + 0.5)
  context.rotate(angle)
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
  for (const [x, y] of match.food.values()) {
    const color = pelletColors[(x * 3 + y * 5) % pelletColors.length]
    const radius = 0.245 + Math.sin(time * 4 + x + y) * 0.038
    dot(context, x + 0.5, y + 0.5, radius + 0.12, color + '25')
    dot(context, x + 0.5, y + 0.5, radius, color)
    dot(context, x + 0.44, y + 0.43, radius * 0.29, '#fff9ec')
  }
  for (const snake of match.snakes) {
    const head = snake.body[0]
    if (head) previousHeads.set(snake.index, head)
    else if (previousHeads.has(snake.index)) {
      effects.push({ point: previousHeads.get(snake.index), color: snake.color, time })
      previousHeads.delete(snake.index)
    }
    paintSnake(snake, time)
    const item = scoreItems[snake.index]
    const status = snake.alive ? '' : match.options.mode === 'score' && !match.finished
      ? ' · tilbage om ' + Math.max(1, Math.ceil(snake.respawn)) + ' s' : ' · ude'
    const label = snake.name + ' ' + snake.score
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

function readDirection(pad, direction) {
  const opposite = (direction + 2) % 4
  const buttons = [pad.right, pad.down, pad.left, pad.up]
  if (buttons.some(Boolean)) return buttons.findIndex((held, index) => held && index !== opposite)
  const x = Math.abs(pad.x)
  const y = Math.abs(pad.y)
  if (Math.max(x, y) < 0.45) return -1
  const horizontal = pad.x > 0 ? 0 : 2
  const vertical = pad.y > 0 ? 1 : 3
  const [primary, secondary] = x >= y ? [horizontal, vertical] : [vertical, horizontal]
  if (Math.min(x, y) >= 0.45 && Math.abs(x - y) < 0.18 &&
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
      if (pad && Math.hypot(pad.x, pad.y) >= 0.25) {
        x = pad.x
        y = pad.y
      }
      if (x || y) match.aim(snake, Math.atan2(y, x))
    } else {
      const direction = pad ? readDirection(pad, snake.direction)
        : [...pressed].reverse().map(code => snake.keys.indexOf(code)).find(index =>
          index >= 0 && index < 4 && index !== (snake.direction + 2) % 4) ?? -1
      if (direction >= 0) match.steer(snake, direction)
    }
    if (pad ? pad.boost : pressed.has(snake.keys[4])) boosts.add(snake.index)
  }
  return boosts
}

function showOverlay() {
  const winners = match.winners.map(s => s.name).join(' og ')
  $('result').textContent = !match.finished ? 'Pause'
    : !winners ? 'Uafgjort' : match.winners.length > 1 ? 'Delt sejr' : 'Kampvinder'
  if (match.finished) $('detail').textContent = winners
  else updatePauseDetail()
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
    else match.tick(dt, boosts)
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
}
$('mode').addEventListener('change', describeRules)
describeRules()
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
