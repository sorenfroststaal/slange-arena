(function (root) {
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const key = (x, y) => x + ',' + y
  const respawnDelay = 1.5
  const eliminationPoints = 3
  const colors = ['#bafd68', '#5ce4ff', '#ff829a', '#ffd16a', '#b99eff']

  function createMatch(options, entrants, random = Math.random) {
    const { width, height } = options
    const obstacles = new Set()
    const food = new Map()
    const snakes = entrants.map((entrant, index) => ({
      ...entrant, index, score: 0, eliminations: 0, growth: 0, body: [], direction: 0,
      queued: null, alive: false, respawn: 0, energy: 1, turboLocked: false, boosting: false, moves: 0
    }))
    const match = { options, snakes, food, obstacles, time: options.seconds, finished: false, winners: [] }
    const area = width * height
    const foodTarget = Math.max(18, Math.round(area * 0.03)) + entrants.length
    let elapsed = 0
    const step = 1 / 120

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
      const dangerous = new Set(snakes.filter(other => other.alive).flatMap(other => {
        const [hx, hy] = other.body[0]
        return directions.flatMap(([dx, dy]) => {
          const point = cell(hx + dx, hy + dy)
          return point ? [key(...point)] : []
        })
      }))
      for (let n = 0; n < area * 4; n++) {
        const position = (origin + n) % area
        const x = position % width
        const y = Math.floor(position / width)
        if (x < 4 || y < 4 || x >= width - 4 || y >= height - 4) continue
        const direction = (snake.index + n + Math.floor(n / area)) % 4
        const [dx, dy] = directions[direction]
        const lane = Array.from({ length: 7 }, (_, i) => [x + (2 - i) * dx, y + (2 - i) * dy])
        if (lane.some(p => blocked.has(key(...p)) || dangerous.has(key(...p)))) continue
        snake.body = lane.slice(2)
        for (const p of lane) food.delete(key(...p))
        Object.assign(snake, { alive: true, direction, queued: null, growth: 0, energy: 1, turboLocked: false, boosting: false, moves: 0 })
        return true
      }
      return false
    }

    function replenish() {
      const blocked = occupied()
      const target = options.feast ? foodTarget * 2 : foodTarget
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
      if (!snake.alive || !directions[direction] || direction === snake.direction ||
          direction === (snake.direction + 2) % 4) return
      snake.queued = direction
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
      const bodies = new Map()
      for (const snake of snakes) {
        snake.body.forEach(point => bodies.set(key(...point), snake))
      }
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
        return { snake, point, id, head: key(x, y), grows: snake.growth > 0 || food.has(id) }
      })
      const destinations = new Map(moves.map(move => [move.head, move.id]))
      for (const { snake, grows } of moves) {
        if (!grows && snake.body.length > 1) bodies.delete(key(...snake.body.at(-1)))
      }

      const survivors = []
      const drops = []
      for (const move of moves) {
        const { snake, id, head } = move
        const owner = bodies.get(id)
        const headOn = claims.get(id) > 1 || destinations.get(id) === head
        if (id && !headOn && !owner && !obstacles.has(id)) {
          survivors.push(move)
          continue
        }
        if (!headOn && owner && owner !== snake) {
          owner.eliminations++
          owner.score += eliminationPoints
        }
        snake.alive = false
        snake.boosting = false
        snake.respawn = respawnDelay
        drops.push(...snake.body.filter((_point, index) => index % 3 === 0))
        snake.body = []
      }
      for (const { snake, point, id } of survivors) {
        snake.body.unshift(point)
        if (food.delete(id)) {
          snake.score++
          snake.growth += 2
        }
        if (snake.growth > 0) snake.growth--
        else snake.body.pop()
      }
      const occupiedAfterMove = occupied()
      for (const point of drops) {
        const id = key(...point)
        if (!occupiedAfterMove.has(id)) food.set(id, point)
      }
    }

    function advance(dt, boosts) {
      match.time = Math.max(0, match.time - dt)
      for (const snake of snakes) {
        if (!snake.alive) {
          snake.respawn = Math.max(0, snake.respawn - dt)
          if (options.mode === 'score' && snake.respawn === 0 && !spawn(snake)) {
            snake.respawn = 0.25
          }
          continue
        }
        const wantsTurbo = options.boost && boosts.has(snake.index)
        if (!wantsTurbo) snake.turboLocked = false
        snake.boosting = wantsTurbo && !snake.turboLocked && snake.energy >= dt
        if (wantsTurbo && !snake.boosting) snake.turboLocked = true
        snake.energy = Math.min(1, snake.energy + dt * (snake.boosting ? -1 : 0.25))
        snake.moves += dt * (snake.boosting ? 1.8 : 1)
      }
      const movers = snakes.filter(s => s.alive && s.moves + 1e-9 >= options.speed)
      for (const snake of movers) snake.moves -= options.speed
      if (movers.length) {
        move(movers)
        replenish()
      }
      const survivors = snakes.filter(s => s.alive)
      if (match.time < 1e-9 || (options.mode === 'survival' && survivors.length <= 1)) {
        if (match.time < 1e-9) match.time = 0
        match.finished = true
        const candidates = options.mode === 'survival' ? survivors : snakes
        if (options.mode === 'survival' && candidates.length === 1) match.winners = candidates
        else {
          const high = Math.max(...candidates.map(s => s.score))
          match.winners = candidates.filter(s => s.score === high)
        }
      }
    }

    function tick(dt, boosts = new Set()) {
      elapsed += dt
      while (elapsed + 1e-9 >= step && !match.finished) {
        advance(step, boosts)
        elapsed -= step
      }
    }

    return Object.assign(match, { steer, tick })
  }

  const api = { createMatch, colors }
  if (typeof module !== 'undefined') module.exports = api
  else root.Arena = api
})(globalThis)
