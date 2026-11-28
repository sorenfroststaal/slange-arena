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
  assert.equal(match.food.size, 40)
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
