(function (root) {
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  const key = (x, y) => x + ',' + y
  const spacing = 0.68
  const tau = 2 * Math.PI
  const angleDifference = (target, current) => Math.atan2(Math.sin(target - current), Math.cos(target - current))
  const respawnDelay = 1.5
  const eliminationPoints = 3
  const colors = ['#bafd68', '#5ce4ff', '#ff829a', '#ffd16a', '#b99eff']

  function createMatch(options, entrants, random = Math.random) {
    const { width, height } = options
    const free = options.steering === "free"
    const obstacles = new Set()
    const food = new Map()
    const snakes = entrants.map((entrant, index) => ({
      ...entrant, index, score: 0, eliminations: 0, eaten: 0, longest: 0, shield: 0, growth: 0, body: [], direction: 0,
      queued: null, alive: false, respawn: 0, energy: 1, turboLocked: false, boosting: false, moves: 0
    }))
    const match = { options, snakes, food, foodAmounts: new Map(), obstacles, time: options.seconds, finished: false, winners: [], gold: null, events: [] }
    const area = width * height
    const foodTarget = Math.max(18, Math.round(area * 0.03)) + entrants.length
    let elapsed = 0
    const step = 1 / 120
    let refill = 0
    let goldClock = 12
    const wrapAxis = (value, size) => ((value + 0.5) % size + size) % size - 0.5
    const canonical = (x, y) => options.wrap ? [wrapAxis(x, width), wrapAxis(y, height)] : [x, y]
    const gridKey = ([x, y]) => key(Math.round(x), Math.round(y))
    function delta(a, b) {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      return options.wrap
        ? [dx - Math.round(dx / width) * width, dy - Math.round(dy / height) * height]
        : [dx, dy]
    }
    function distance(a, b) {
      const [x, y] = delta(a, b)
      return Math.hypot(x, y)
    }

    function cell(x, y) {
      if (options.wrap) return [(x + width) % width, (y + height) % height]
      return x < 0 || x >= width || y < 0 || y >= height ? null : [x, y]
    }

    function occupied() {
      return new Set([...obstacles, ...snakes.flatMap(s => s.body.map(gridKey))])
    }

    function spawn(snake) {
      const blocked = occupied()
      const origin = Math.floor(random() * area)
      const dangerous = new Set(snakes.filter(other => other.alive).flatMap(other => {
        const [hx, hy] = other.body[0].map(Math.round)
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
        Object.assign(snake, { alive: true, direction, queued: null, growth: 0, energy: 1, turboLocked: false, boosting: false, moves: 0 })
        if (free) {
          snake.angle = direction * Math.PI / 2
          snake.targetAngle = snake.angle
          snake.length = 5
          snake.position = [x, y]
          snake.distance = 0
          snake.decision = 0
          snake.trail = Array.from({ length: snake.length }, (_, i) =>
            ({ x: x - i * spacing * dx, y: y - i * spacing * dy, d: -i * spacing })).reverse()
          snake.body = snake.trail.map(point => [point.x, point.y]).reverse()
        }
        snake.longest = Math.max(snake.longest, snake.body.length)
        return true
      }
      return false
    }

    function replenish() {
      const blocked = occupied()
      const target = options.feast ? foodTarget * 2 : foodTarget
      if (food.size >= target) return
      const cells = new Set(Array.from(food.values(), gridKey))
      const occupiedZones = new Map()
      const zone = ([x, y]) => key(Math.floor(x / 8), Math.floor(y / 8))
      for (const point of food.values()) occupiedZones.set(zone(point), (occupiedZones.get(zone(point)) || 0) + 1)
      let cluster
      let clusterLeft = 0
      for (let n = 0; food.size < target && n < area; n++) {
        let point = [Math.floor(random() * width), Math.floor(random() * height)]
        if (clusterLeft) {
          point = [cluster[0] + Math.floor(random() * 5) - 2, cluster[1] + Math.floor(random() * 5) - 2]
          clusterLeft--
        } else if (random() < 0.16) {
          cluster = point
          clusterLeft = 4
        } else {
          const alternate = [Math.floor(random() * width), Math.floor(random() * height)]
          if ((occupiedZones.get(zone(alternate)) || 0) < (occupiedZones.get(zone(point)) || 0)) point = alternate
        }
        const id = gridKey(point)
        if (!cell(...point) || blocked.has(id) || cells.has(id) || (match.gold && id === gridKey(match.gold.point))) continue
        const bucket = zone(point)
        occupiedZones.set(bucket, (occupiedZones.get(bucket) || 0) + 1)
        cells.add(id)
        if (free) point = point.map(value => value + (random() - 0.5) * 0.78)
        food.set(key(...point), point)
      }
    }

    function emit(event) {
      match.events.push(event)
      if (match.events.length > 80) match.events.shift()
    }

    function collect(snake, gold, amount = 1) {
      snake.eaten += amount
      snake.score += gold ? 5 : amount
      emit({ type: gold ? 'gold' : 'eat', snake: snake.index })
      if (gold) {
        match.gold = null
        goldClock = 12 + random() * 8
      }
      return gold ? 4 : 2 * amount
    }

    function eat(snake, id) {
      if (!food.delete(id)) return 0
      const amount = match.foodAmounts.get(id) || 1
      match.foodAmounts.delete(id)
      return collect(snake, false, amount)
    }

    function leaveFood(snake) {
      for (const point of snake.body) {
        const [x, y] = free
          ? [Math.max(0, Math.min(width - 1, point[0])), Math.max(0, Math.min(height - 1, point[1]))]
          : point
        const id = key(x, y)
        const amount = food.has(id) ? match.foodAmounts.get(id) || 1 : 0
        food.set(id, [x, y])
        match.foodAmounts.set(id, amount + 1)
      }
    }

    function updateGold(dt) {
      if (!options.gold) return
      if (match.gold) {
        match.gold.time -= dt
        if (match.gold.time <= -8) {
          match.gold = null
          goldClock = 12 + random() * 8
        }
        return
      }
      goldClock -= dt
      if (goldClock > 0) return
      const blocked = occupied()
      for (const point of food.values()) blocked.add(gridKey(point))
      const offset = Math.floor(random() * area)
      for (let i = 0; i < area; i++) {
        const position = (offset + i) % area
        const point = [position % width, Math.floor(position / width)]
        if (blocked.has(gridKey(point))) continue
        match.gold = { point, time: 2 }
        return
      }
      goldClock = 1
    }

    function eliminate(snake, cause, owner) {
      if (owner && owner !== snake) {
        owner.eliminations++
        owner.score += eliminationPoints
      }
      emit({ type: 'out', snake: snake.index, cause, owner: owner?.index })
      Object.assign(snake, { alive: false, boosting: false, respawn: respawnDelay, body: [] })
    }

    function proximityPenalty(snake, point) {
      let nearest = 3
      for (const other of snakes) {
        if (other !== snake && other.alive && !other.shield) {
          nearest = Math.min(nearest, distance(point, other.body[0]))
        }
      }
      return (3 - nearest) * 1.4
    }

    function intercept(snake) {
      let target
      let nearest = 13
      for (const other of snakes) {
        if (!other.alive || other === snake || other.shield > 0) continue
        const head = other.body[0]
        const angle = free ? other.angle : other.direction * Math.PI / 2
        const ahead = canonical(head[0] + Math.cos(angle) * 3, head[1] + Math.sin(angle) * 3)
        const gap = distance(snake.body[0], ahead)
        if (gap >= nearest || hitsWall(ahead)) continue
        nearest = gap
        target = ahead
      }
      return target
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
      if (snake.decision > 0) {
        const [dx, dy] = directions[snake.direction]
        const next = cell(x + dx, y + dy)
        if (next && !blocked.has(key(...next))) return
      }
      snake.decision = [0.25, 0.16, 0.21][options.difficulty]
      const target = options.difficulty === 2 ? intercept(snake) : null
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
          score = clear * (options.difficulty === 0 ? 0.65 : 1.4) - Math.min(30, ...distances) * 0.8 + random() * noise
          if (options.difficulty === 1) score -= proximityPenalty(snake, first)
          if (target) score -= distance(first, target) * 2
        }
        if (score > best) { best = score; choice = direction }
      }
      steer(snake, choice)
    }

    function move(movers) {
      const blocked = occupied()
      const bodies = new Map()
      for (const snake of snakes) {
        if (snake.shield) continue
        for (const point of snake.body) {
          const id = key(...point)
          if (!bodies.has(id)) bodies.set(id, new Set())
          bodies.get(id).add(snake)
        }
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
        if (id && !snake.shield) claims.set(id, (claims.get(id) || 0) + 1)
        const gold = match.gold && match.gold.time <= 0 && id === gridKey(match.gold.point)
        return { snake, point, id, gold, head: key(x, y), grows: snake.growth > 0 || food.has(id) || gold }
      })
      const destinations = new Map(moves.filter(move => !move.snake.shield).map(move => [move.head, move.id]))
      for (const { snake, grows } of moves) {
        if (!snake.shield && !grows && snake.body.length > 1) {
          const tail = key(...snake.body.at(-1))
          if (!snake.body.slice(0, -1).some(point => key(...point) === tail)) bodies.get(tail)?.delete(snake)
        }
      }

      const survivors = []
      for (const move of moves) {
        const { snake, id, head } = move
        const owner = snake.shield ? null : [...(bodies.get(id) || [])].find(other => other !== snake)
          ?? (options.selfPass ? null : bodies.get(id)?.has(snake) ? snake : null)
        const headOn = !snake.shield && (claims.get(id) > 1 || destinations.get(id) === head)
        if (id && !headOn && !owner && !obstacles.has(id)) {
          survivors.push(move)
          continue
        }
        leaveFood(snake)
        eliminate(snake, headOn ? 'head' : !id ? 'wall' : owner ? 'body' : 'rock', headOn ? null : owner)
      }
      for (const { snake, point, id, gold } of survivors) {
        snake.body.unshift(point)
        if (gold && match.gold) snake.growth += collect(snake, true)
        else snake.growth += eat(snake, id)
        if (snake.growth > 0) snake.growth--
        else snake.body.pop()
        snake.longest = Math.max(snake.longest, snake.body.length)
      }
    }

    function aim(snake, angle) {
      if (free && snake.alive && Number.isFinite(angle)) snake.targetAngle = angle
    }

    function freeBotTurn(snake, arena) {
      const head = snake.body[0]
      const difficulty = options.difficulty
      let target
      let nearest = Infinity
      for (const pellet of food.values()) {
        const gap = distance(head, pellet)
        if (gap < nearest) {
          nearest = gap
          target = pellet
        }
      }
      if (difficulty === 2) target = intercept(snake) ?? target
      let best = -Infinity
      for (const offset of [0, -0.42, 0.42, -0.85, 0.85, -1.45, 1.45]) {
        const angle = snake.angle + offset
        let clearance = 0
        let point = head
        const depth = [2, 4, 6][difficulty]
        for (let i = 1; i <= depth; i++) {
          const next = canonical(head[0] + Math.cos(angle) * i, head[1] + Math.sin(angle) * i)
          if (hitsWall(next) || contacts(next, arena).some(contact => contact.owner !== snake || (!options.selfPass && contact.segment >= 5))) break
          clearance++
          point = next
        }
        const safety = difficulty === 1 ? proximityPenalty(snake, point) : 0
        const value = clearance * (difficulty === 0 ? 1.2 : 2) - (target ? distance(point, target) : 0) * 0.8
          - Math.abs(offset) * 0.48 - safety + random() * [2.8, 1.1, 0.35][difficulty]
        if (value > best) {
          best = value
          aim(snake, angle)
        }
      }
      snake.decision = [0.23, 0.12, 0.20][difficulty]
    }

    function hitsWall([x, y]) {
      return !options.wrap && (x < -0.12 || y < -0.12 || x > width - 0.88 || y > height - 0.88)
    }

    function indexArena(obstaclePoints, includeHeads = false) {
      const index = new Map()
      function add(point, owner, segment) {
        const id = gridKey(point)
        if (!index.has(id)) index.set(id, [])
        index.get(id).push({ point, owner, segment })
      }
      for (const point of obstaclePoints) add(point, null, -1)
      for (const snake of snakes) {
        if (snake.shield) continue
        snake.body.forEach((point, i) => {
          if (i > 0 || includeHeads) add(point, snake, i)
        })
      }
      return index
    }

    function contacts(point, arena) {
      const x = Math.round(point[0])
      const y = Math.round(point[1])
      const result = []
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nearby = cell(x + dx, y + dy)
          if (!nearby) continue
          for (const contact of arena.get(key(...nearby)) || []) {
            const gap = distance(point, contact.point)
            if (gap < (contact.owner ? 0.72 : 0.84)) result.push({ ...contact, gap })
          }
        }
      }
      return result
    }

    function followTrail(snake, stride) {
      const [x, y] = snake.position
      const trail = snake.trail
      snake.distance += stride
      trail.push({ x, y, d: snake.distance })
      let cursor = trail.length - 1
      const nextBody = [canonical(x, y)]
      for (let segment = 1; segment < snake.length; segment++) {
        const target = snake.distance - segment * spacing
        while (cursor > 1 && trail[cursor - 1].d > target) cursor--
        const older = trail[cursor - 1]
        const newer = trail[cursor]
        const blend = Math.max(0, (target - older.d) / (newer.d - older.d))
        nextBody.push(canonical(older.x + (newer.x - older.x) * blend, older.y + (newer.y - older.y) * blend))
      }
      if (cursor > 1) trail.splice(0, cursor - 1)
      snake.body = nextBody
    }

    let obstaclePoints
    function moveFree(ready, dt) {
      obstaclePoints ??= [...obstacles].map(id => id.split(',').map(Number))
      let previousArena
      for (const snake of ready) {
        if (snake.bot) {
          if (snake.decision <= 0) {
            previousArena ??= indexArena(obstaclePoints, true)
            freeBotTurn(snake, previousArena)
          }
        }
      }
      for (const snake of ready) {
        const stride = dt * (snake.boosting ? 1.8 : 1) / options.speed
        const limit = stride * 0.75 * (snake.turnSensitivity ?? 1)
        const turn = angleDifference(snake.targetAngle, snake.angle)
        snake.angle = (snake.angle + Math.max(-limit, Math.min(limit, turn))) % tau
        snake.position[0] += Math.cos(snake.angle) * stride
        snake.position[1] += Math.sin(snake.angle) * stride
        followTrail(snake, stride)
      }
      const arena = indexArena(obstaclePoints)
      const alive = snakes.filter(snake => snake.alive)
      const clashes = new Set()
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          if (!alive[i].shield && !alive[j].shield && distance(alive[i].body[0], alive[j].body[0]) < 0.86) {
            clashes.add(alive[i])
            clashes.add(alive[j])
          }
        }
      }
      for (const snake of alive) {
        const head = snake.body[0]
        const hit = contacts(head, arena).filter(contact => !contact.owner || (!snake.shield && (contact.owner !== snake || (!options.selfPass && contact.segment >= 5))))
          .sort((a, b) => a.gap - b.gap)[0]
        if (clashes.has(snake) || hitsWall(head) || hit) {
          const cause = clashes.has(snake) ? 'head' : hitsWall(head) ? 'wall' : hit?.owner ? 'body' : 'rock'
          leaveFood(snake)
          eliminate(snake, cause, cause === 'body' ? hit.owner : null)
          continue
        }
        if (match.gold && match.gold.time <= 0 && distance(head, match.gold.point) <= 0.69) {
          snake.length += collect(snake, true)
        }
        snake.longest = Math.max(snake.longest, snake.body.length)
        for (const [id, point] of food) {
          if (distance(head, point) > 0.63) continue
          snake.length += eat(snake, id)
          break
        }
      }
      refill += dt
      if (refill >= 0.15) {
        replenish()
        refill = 0
      }
    }

    function advance(dt, boosts) {
      match.time = Math.max(0, match.time - dt)
      updateGold(dt)
      const ready = []
      for (const snake of snakes) {
        if (!snake.alive) {
          snake.respawn = Math.max(0, snake.respawn - dt)
          if (options.mode === 'score' && snake.respawn === 0) {
            if (spawn(snake)) {
              snake.shield = 1
              emit({ type: 'respawn', snake: snake.index })
            } else snake.respawn = 0.25
          }
          continue
        }
        snake.shield = Math.max(0, snake.shield - dt)
        snake.decision = Math.max(0, (snake.decision || 0) - dt)
        const wantsTurbo = options.boost && boosts.has(snake.index)
        if (!wantsTurbo) snake.turboLocked = false
        snake.boosting = wantsTurbo && !snake.turboLocked && snake.energy >= dt
        if (wantsTurbo && !snake.boosting) snake.turboLocked = true
        snake.energy = Math.min(1, snake.energy + dt * (snake.boosting ? -1 : 0.25))
        if (!free) snake.moves += dt * (snake.boosting ? 1.8 : 1)
        ready.push(snake)
      }
      if (free) moveFree(ready, dt)
      else {
        const movers = ready.filter(snake => snake.moves + 1e-9 >= options.speed)
        for (const snake of movers) snake.moves -= options.speed
        if (movers.length) {
          move(movers)
          replenish()
        }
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

    return Object.assign(match, { steer, aim, tick })
  }

  function createSeries(entrants) {
    const wins = entrants.map(() => 0)
    const totals = entrants.map(() => ({ eaten: 0, eliminations: 0, longest: 0 }))
    return {
      wins, totals, played: 0, finished: false, winners: [],
      add(match) {
        if (!match.finished || this.finished) return
        this.played++
        if (match.winners.length === 1) wins[match.winners[0].index]++
        for (const snake of match.snakes) {
          const total = totals[snake.index]
          total.eaten += snake.eaten
          total.eliminations += snake.eliminations
          total.longest = Math.max(total.longest, snake.longest)
        }
        const high = Math.max(...wins)
        this.finished = high >= 3 || this.played >= 5
        if (this.finished && high > 0) this.winners = match.snakes.filter(snake => wins[snake.index] === high)
      }
    }
  }

  const api = { createMatch, createSeries, colors }
  if (typeof module !== 'undefined') module.exports = api
  else root.Arena = api
})(globalThis)
