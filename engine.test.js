const assert = require('node:assert/strict')
const test = require('node:test')
const { createMatch } = require('./engine')

const options = {
  width: 32, height: 18, mode: 'score', seconds: 60, speed: 0.1,
  difficulty: 1, wrap: false, rocks: false, feast: false, boost: false
}
const entrants = Array.from({ length: 5 }, (_, index) => ({ name: 'Spiller ' + (index + 1) }))

test('five local players and ten bots spawn inside the same obstacle course', () => {
  let seed = 42
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const bots = Array.from({ length: 10 }, () => ({ bot: true }))
  const match = createMatch({ ...options, rocks: true, feast: true }, [...entrants, ...bots], random)
  const cells = match.snakes.flatMap(snake => {
    assert(snake.alive)
    return snake.body.map(point => point.join(','))
  })
  assert.equal(new Set(cells).size, 75)
  assert.equal(match.food.size, 66)
  assert(cells.every(cell => !match.obstacles.has(cell) && !match.food.has(cell)))
  for (let i = 0; i < 300; i++) match.tick(0.05)
  assert(match.snakes.some(snake => snake.bot && snake.score > 0))
})

test('head-on collision is simultaneous and can end survival in a draw', () => {
  const match = createMatch({ ...options, mode: 'survival' }, entrants.slice(0, 2))
  Object.assign(match.snakes[0], { body: [[9, 9]], direction: 0 })
  Object.assign(match.snakes[1], { body: [[11, 9]], direction: 2 })
  match.tick(0.1)
  assert(match.finished)
  assert.deepEqual(match.winners, [])
})

test('food is scored, turbo moves sooner, and open edges wrap', () => {
  const match = createMatch({ ...options, wrap: true, boost: true }, entrants.slice(0, 1))
  const [snake] = match.snakes
  Object.assign(snake, { body: [[31, 8], [30, 8]], direction: 0 })
  match.food.set('0,8', [0, 8])
  match.steer(snake, 2)
  match.tick(0.06, new Set([0]))
  assert.deepEqual(snake.body[0], [0, 8])
  assert.equal(snake.score, 1)
  assert.equal(snake.body.length, 3)
  assert(snake.energy < 1)
})

test('closed edges eliminate a snake and the score mode respawns it', () => {
  const match = createMatch(options, entrants.slice(0, 1))
  const [snake] = match.snakes
  Object.assign(snake, { body: [[31, 8]], direction: 0, score: 2 })
  match.tick(0.1)
  assert.equal(snake.alive, false)
  for (let i = 0; i < 16; i++) match.tick(0.1)
  assert(snake.alive)
  assert.equal(snake.score, 2)
})

test('a body takedown pays three points, drops food, and respawns the opponent small', () => {
  const match = createMatch(options, entrants.slice(0, 2))
  const [attacker, victim] = match.snakes
  match.food.clear()
  Object.assign(attacker, { body: [[10, 9], [10, 10], [10, 11]], direction: 3 })
  Object.assign(victim, { body: [[9, 10], [8, 10], [7, 10], [6, 10], [5, 10], [4, 10]], direction: 0, score: 7 })
  match.tick(0.1)
  assert.equal(attacker.eliminations, 1)
  assert.equal(attacker.score, 3)
  assert.equal(victim.alive, false)
  assert(match.food.has('9,10'))
  assert(match.food.has('6,10'))
  for (let i = 0; i < 149; i++) match.tick(0.01)
  assert.equal(victim.alive, false)
  match.tick(0.02)
  assert.equal(victim.alive, true)
  assert.equal(victim.body.length, 5)
  assert.equal(victim.score, 7)
})

test('the tail cell is free only when its snake is moving without growing', () => {
  for (const growth of [0, 1]) {
    const match = createMatch(options, entrants.slice(0, 2))
    const [hunter, leader] = match.snakes
    match.food.clear()
    Object.assign(hunter, { body: [[9, 8], [8, 8]], direction: 1 })
    Object.assign(leader, { body: [[11, 9], [10, 9], [9, 9]], direction: 0, growth })
    match.tick(0.1)
    assert.equal(hunter.alive, growth === 0)
    assert.equal(leader.eliminations, growth)
  }
})

test('head swaps eliminate both and do not award a takedown', () => {
  const match = createMatch(options, entrants.slice(0, 2))
  const [one, two] = match.snakes
  Object.assign(one, { body: [[9, 9], [8, 9]], direction: 0 })
  Object.assign(two, { body: [[10, 9], [11, 9]], direction: 2 })
  match.tick(0.1)
  assert(match.snakes.every(snake => !snake.alive && snake.score === 0))
})

test('fixed steps give the same turbo distance at different frame rates', () => {
  for (const frame of [1 / 60, 1 / 144]) {
    const match = createMatch({ ...options, wrap: true, boost: true }, entrants.slice(0, 1))
    const [snake] = match.snakes
    Object.assign(snake, { body: [[0, 9], [31, 9]], direction: 0 })
    match.food.clear()
    const boost = new Set([0])
    for (let dt = 0; dt < 0.8 - 1e-9; dt += frame) match.tick(Math.min(frame, 0.8 - dt), boost)
    assert.deepEqual(snake.body[0], [14, 9])
  }
})

test('holding a depleted turbo does not stutter between speeds', () => {
  const match = createMatch({ ...options, wrap: true, boost: true }, entrants.slice(0, 1))
  const [snake] = match.snakes
  Object.assign(snake, { body: [[0, 9], [31, 9]], direction: 0 })
  match.tick(1.1, new Set([0]))
  assert(snake.turboLocked)
  match.tick(0.5, new Set([0]))
  assert(!snake.boosting)
  match.tick(0.1)
  match.tick(0.025, new Set([0]))
  assert(snake.boosting)
})

function placeFree(snake, x, y, angle) {
  const parts = Array.from({ length: 5 }, (_, i) => ({
    x: x - i * 0.68 * Math.cos(angle),
    y: y - i * 0.68 * Math.sin(angle),
    d: -i * 0.68
  }))
  Object.assign(snake, {
    position: [x, y], body: parts.map(p => [p.x, p.y]), trail: parts.reverse(),
    angle, targetAngle: angle, distance: 0
  })
}

test('free steering follows an arbitrary analog angle and keeps body spacing', () => {
  const match = createMatch({ ...options, steering: 'free' }, entrants.slice(0, 1), () => 0)
  const snake = match.snakes[0]
  placeFree(snake, 14, 7, 0)
  match.aim(snake, 0.39)
  match.tick(0.7)
  assert(Math.abs(snake.angle - 0.39) < 1e-9)
  assert(snake.body[0][0] > 19 && snake.body[0][1] > 8)
  for (let i = 1; i < snake.body.length; i++) {
    const [x, y] = snake.body[i]
    const [previousX, previousY] = snake.body[i - 1]
    assert(Math.abs(Math.hypot(x - previousX, y - previousY) - 0.68) < 0.03)
  }
})

test('free movement eats and grows while crossing a wrapped edge', () => {
  const match = createMatch({ ...options, steering: 'free', wrap: true }, entrants.slice(0, 1))
  const snake = match.snakes[0]
  placeFree(snake, 31.25, 7, 0)
  match.food.clear()
  match.food.set('0,7', [0, 7])
  match.tick(0.14)
  assert(snake.alive)
  assert.equal(snake.score, 1)
  assert.equal(snake.body.length, 7)
  assert(snake.body[0][0] < 1)
})

test('free heads collide simultaneously, even across the wrap seam', () => {
  const match = createMatch({ ...options, steering: 'free', wrap: true, mode: 'survival' }, entrants.slice(0, 2))
  placeFree(match.snakes[0], 30.75, 8, 0)
  placeFree(match.snakes[1], 0.75, 8, Math.PI)
  match.tick(0.1)
  assert(match.finished)
  assert.deepEqual(match.winners, [])
  assert(match.snakes.every(snake => !snake.alive))
})

test('free combat awards the body owner a takedown and respawns at base length', () => {
  const match = createMatch({ ...options, steering: 'free' }, entrants.slice(0, 2))
  const [owner, victim] = match.snakes
  placeFree(owner, 14, 9, 0)
  placeFree(victim, 13.3, 7.8, Math.PI / 2)
  victim.score = 5
  match.food.clear()
  match.tick(0.08)
  assert(!victim.alive)
  assert.equal(owner.eliminations, 1)
  assert.equal(owner.score, 3)
  match.tick(1.55)
  assert(victim.alive)
  assert.equal(victim.score, 5)
  assert.equal(victim.length, 5)
})

test('five players and ten bots can play the free mode with rocks and food', () => {
  let seed = 43
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const bots = Array.from({ length: 10 }, () => ({ bot: true }))
  const match = createMatch({ ...options, steering: 'free', rocks: true, feast: true }, [...entrants, ...bots], random)
  assert(match.snakes.every(snake => snake.alive))
  for (let i = 0; i < 300; i++) match.tick(1 / 60)
  assert(match.snakes.some(snake => snake.bot && snake.score > 0))
  assert(match.snakes.flatMap(snake => snake.body).flat().every(Number.isFinite))
})

test('free pellets use off-grid positions spread across the arena', () => {
  let seed = 57
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const match = createMatch({ ...options, steering: 'free', feast: true, rocks: true }, entrants, random)
  const points = [...match.food.values()]
  assert(points.every(([x, y]) => !Number.isInteger(x) && !Number.isInteger(y)))
  assert(points.every(([x, y]) => !match.obstacles.has(Math.round(x) + ',' + Math.round(y))))
  assert(new Set(points.map(([x, y]) => Math.floor(x / 8) + ',' + Math.floor(y / 8))).size >= 8)
})

test('spawn protection lets both snakes pass through, then expires', () => {
  for (const steering of ['grid', 'free']) {
    const match = createMatch({ ...options, steering, wrap: true }, entrants.slice(0, 2))
    const [one, two] = match.snakes
    if (steering === 'free') {
      placeFree(one, 9, 9, 0)
      placeFree(two, 11, 9, Math.PI)
    } else {
      Object.assign(one, { body: [[9, 9], [8, 9]], direction: 0 })
      Object.assign(two, { body: [[11, 9], [12, 9]], direction: 2 })
    }
    two.shield = 1
    match.food.clear()
    match.tick(0.11)
    assert(one.alive && two.alive)
    assert(match.events.every(event => event.type !== 'out'))
    match.tick(0.91)
    assert.equal(two.shield, 0)
  }
})

test('gold is announced, then collectible for five points', () => {
  const match = createMatch({ ...options, gold: true, wrap: true }, entrants.slice(0, 1), () => 0)
  const [snake] = match.snakes
  match.tick(12.1)
  assert(match.gold.time > 0)
  const [x, y] = match.gold.point
  const previous = (x + options.width - 1) % options.width
  function align() {
    Object.assign(snake, { body: [[previous, y], [(previous + options.width - 1) % options.width, y]],
      alive: true, direction: 0, growth: 0, moves: 0, queued: null })
  }
  align()
  const old = snake.score
  match.tick(0.1)
  assert.equal(snake.score, old)
  match.tick(2)
  assert(match.gold.time <= 0)
  align()
  const before = snake.score
  const eaten = snake.eaten
  match.tick(0.1)
  assert.equal(snake.score, before + 5)
  assert.equal(snake.eaten, eaten + 1)
  assert.equal(snake.growth, 3)
  assert.equal(match.gold, null)
  assert(match.events.some(event => event.type === 'gold'))
})

test('series ends at three wins or five rounds and aggregates awards', () => {
  const { createSeries } = require('./engine')
  const players = entrants.slice(0, 2).map((e, index) => ({ ...e, index, eaten: 2, eliminations: 1, longest: 9 }))
  const result = winners => ({ finished: true, winners, snakes: players })
  const sweep = createSeries(players)
  for (let i = 0; i < 3; i++) sweep.add(result([players[0]]))
  assert.equal(sweep.played, 3)
  assert.deepEqual(sweep.winners, [players[0]])
  assert.deepEqual(sweep.totals[0], { eaten: 6, eliminations: 3, longest: 9 })
  const tied = createSeries(players)
  for (const winners of [[players[0]], [players[1]], [], [players[0]], [players[1]]]) tied.add(result(winners))
  assert(tied.finished)
  assert.deepEqual(tied.wins, [2, 2])
  assert.equal(tied.winners.length, 2)
})

test('self-passage is optional in both steering modes and preserves other-body collisions', () => {
  for (const steering of ['grid', 'free']) {
    for (const selfPass of [false, true]) {
      const match = createMatch({ ...options, steering, selfPass }, entrants.slice(0, 1), () => 0)
      const [snake] = match.snakes
      if (steering === 'grid') {
        Object.assign(snake, { direction: 0, body: [[9, 9], [8, 9], [8, 10], [9, 10], [10, 10], [10, 9], [11, 9]] })
      } else {
        placeFree(snake, 9, 9, 0)
        snake.length = 6
        snake.distance = 4
        snake.trail = [
          { x: 9.5, y: 9, d: 0 }, { x: 9.5, y: 9.15, d: 0.65 },
          { x: 8, y: 10.5, d: 1.4 }, { x: 9, y: 9, d: 4 }
        ]
      }
      match.tick(steering === 'grid' ? 0.1 : 1 / 120)
      assert.equal(snake.alive, selfPass)
    }
  }
  const match = createMatch({ ...options, selfPass: true }, entrants.slice(0, 2), () => 0)
  const [one, two] = match.snakes
  Object.assign(one, { body: [[31, 8], [30, 8], [30, 9]], direction: 0 })
  Object.assign(two, { body: [[29, 8], [28, 8]], direction: 0 })
  match.tick(0.1)
  assert(!two.alive)
  assert.equal(one.eliminations, 1)
})

test('every visible body segment becomes collectible food even on overlapping cells', () => {
  const match = createMatch({ ...options, selfPass: true }, entrants.slice(0, 2), () => 0)
  const [one, two] = match.snakes
  Object.assign(one, { body: [[31, 8], [30, 8], [31, 8], [30, 8], [29, 8]], direction: 0 })
  Object.assign(two, { body: [[20, 4], [19, 4]], direction: 0 })
  match.tick(0.1)
  assert.equal([...match.foodAmounts.values()].reduce((sum, value) => sum + value, 0), 5)
  Object.assign(two, { body: [[29, 8], [28, 8]], direction: 0 })
  match.tick(0.1)
  assert.equal(two.eaten, 2)
  assert.equal(two.score, 2)
})

test('free steering sensitivity changes how far one stick command turns the same snake', () => {
  const turns = [0.72, 1.35].map(turnSensitivity => {
    const match = createMatch({ ...options, steering: 'free' }, entrants.slice(0, 1), () => 0)
    const [snake] = match.snakes
    placeFree(snake, 10, 8, 0)
    snake.turnSensitivity = turnSensitivity
    match.aim(snake, Math.PI / 2)
    match.tick(0.08)
    return snake.angle
  })
  assert(turns[1] > turns[0])
})
