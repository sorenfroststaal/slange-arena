(function (root) {
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const key = (x, y) => x + ',' + y
  const colors = ['#bafd68', '#5ce4ff', '#ff829a', '#ffd16a', '#b99eff']

  function createMatch(options, entrants, random = Math.random) {
    const { width, height } = options
    const obstacles = new Set()
    const food = new Map()
    const snakes = entrants.map((entrant, index) => ({
      ...entrant, index, score: 0, growth: 0, body: [], direction: 0,
      queued: null, alive: false, respawn: 0, energy: 1, moves: 0
    }))
    const match = { options, snakes, food, obstacles, time: options.seconds, finished: false, winners: [] }
    const area = width * height

    function cell(x, y) {
      if (options.wrap) return [(x + width) % width, (y + height) % height]
      return x < 0 || x >= width || y < 0 || y >= height ? null : [x, y]
    }

    function occupied() {
      return new Set([...obstacles, ...snakes.flatMap(s => s.body.map(p => key(...p)))])
    }

    function spawn(snake) {
      const blocked = occupied()
      const origin = Math.floor(random() * area)
      for (let n = 0; n < area; n++) {
        const position = (origin + n) % area
        const x = position % width
        const y = Math.floor(position / width)
        if (x < 4 || y < 4 || x >= width - 4 || y >= height - 4) continue
        const direction = (snake.index + n) % 4
        const [dx, dy] = directions[direction]
        const lane = Array.from({ length: 7 }, (_, i) => [x + (2 - i) * dx, y + (2 - i) * dy])
        if (lane.some(p => blocked.has(key(...p)))) continue
        snake.body = lane.slice(2)
        for (const p of lane) food.delete(key(...p))
        Object.assign(snake, { alive: true, direction, queued: null, growth: 0, energy: 1, moves: 0 })
        return true
      }
      return false
    }

    function replenish() {
      const blocked = occupied()
      const target = options.feast ? 40 : 18
      for (let n = 0; food.size < target && n < area; n++) {
        const x = Math.floor(random() * width)
        const y = Math.floor(random() * height)
        const id = key(x, y)
        if (!blocked.has(id) && !food.has(id)) food.set(id, [x, y])
      }
    }

    if (options.rocks) {
      for (let i = 0; i < 8; i++) {
        const x = 3 + Math.floor(random() * (width - 6))
        const y = 3 + Math.floor(random() * (height - 6))
        obstacles.add(key(x, y))
        obstacles.add(key(x + 1, y))
      }
    }
    snakes.forEach(spawn)
    replenish()

    function steer(snake, direction) {
      if (snake.alive && snake.queued === null && direction !== snake.direction &&
          direction !== (snake.direction + 2) % 4) snake.queued = direction
    }

    function botTurn(snake, blocked) {
      const [x, y] = snake.body[0]
      const depth = [1, 3, 6][options.difficulty]
      const noise = [12, 4, 0.8][options.difficulty]
      let best = -Infinity
      let choice = snake.direction
      for (const direction of [snake.direction, (snake.direction + 1) % 4, (snake.direction + 3) % 4]) {
        const [dx, dy] = directions[direction]
        let clear = 0
        let first
        for (let i = 1; i <= depth; i++) {
          const point = cell(x + dx * i, y + dy * i)
          if (!point || blocked.has(key(...point))) break
          first ??= point
          clear++
        }
        let score = -100
        if (first) {
          const distances = Array.from(food.values(), ([fx, fy]) => {
            const ax = Math.abs(fx - first[0])
            const ay = Math.abs(fy - first[1])
            return options.wrap ? Math.min(ax, width - ax) + Math.min(ay, height - ay) : ax + ay
          })
          score = clear * 1.4 - Math.min(30, ...distances) * 0.8 + random() * noise
        }
        if (score > best) { best = score; choice = direction }
      }
      steer(snake, choice)
    }

    function move(movers) {
      const blocked = occupied()
      const claims = new Map()
      const moves = movers.map(snake => {
        if (snake.bot) botTurn(snake, blocked)
        snake.direction = snake.queued ?? snake.direction
        snake.queued = null
        const [x, y] = snake.body[0]
        const [dx, dy] = directions[snake.direction]
        const point = cell(x + dx, y + dy)
        const id = point && key(...point)
        if (id) claims.set(id, (claims.get(id) || 0) + 1)
        return { snake, point, id }
      })
      for (const { snake, point, id } of moves) {
        if (!point || blocked.has(id) || claims.get(id) > 1) {
          snake.alive = false
          snake.respawn = 1.5
          snake.body.forEach((p, i) => { if (i % 3 === 0) food.set(key(...p), p) })
          snake.body = []
          continue
        }
        snake.body.unshift(point)
        if (food.delete(id)) { snake.score++; snake.growth += 2 }
        if (snake.growth > 0) snake.growth--
        else snake.body.pop()
      }
    }

    function tick(dt, boosts = new Set()) {
      if (match.finished) return
      match.time = Math.max(0, match.time - dt)
      for (const snake of snakes) {
        if (!snake.alive) {
          snake.respawn -= dt
          if (options.mode === 'score' && snake.respawn <= 0) spawn(snake)
          continue
        }
        const fast = options.boost && boosts.has(snake.index) && snake.energy >= dt
        snake.energy = Math.min(1, snake.energy + dt * (fast ? -1 : 0.25))
        snake.moves += dt * (fast ? 1.8 : 1)
      }
      const movers = snakes.filter(s => s.alive && s.moves >= options.speed)
      for (const snake of movers) snake.moves -= options.speed
      if (movers.length) {
        move(movers)
        replenish()
      }
      const survivors = snakes.filter(s => s.alive)
      if (match.time === 0 || (options.mode === 'survival' && survivors.length <= 1)) {
        match.finished = true
        const candidates = options.mode === 'survival' ? survivors : snakes
        if (options.mode === 'survival' && candidates.length === 1) match.winners = candidates
        else {
          const high = Math.max(...candidates.map(s => s.score))
          match.winners = candidates.filter(s => s.score === high)
        }
      }
    }

    return Object.assign(match, { steer, tick })
  }

  const api = { createMatch, colors }
  if (typeof module !== 'undefined') module.exports = api
  else root.Arena = api
})(globalThis)
