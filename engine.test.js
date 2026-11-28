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
