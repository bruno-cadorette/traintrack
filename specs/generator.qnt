/**
 * The board generator of TrainTrack: src/content/generator.ts, then makeSolvable
 * in src/content/solver.ts.
 *
 * The generator draws a route first and derives the puzzle from it:
 *
 *   1. walk at random from a random entry until the walk has gone through every
 *      row and every column and stands on the edge; start over at a dead end;
 *   2. when too many walks fail, take an L from one corner to the opposite one;
 *   3. impose the rails of its two ends;
 *   4. scatter stations, ice and obstacles around the finished route;
 *   5. a board that should have a bridge and has none tries the next seed;
 *   6. impose more rails of the route until no other route wins.
 *
 * What the model leaves out:
 *
 *   - The random numbers. Every draw is a free choice (`oneOf`), so what holds
 *     here holds for every seed. That one seed always gives the same board is
 *     therefore not something this spec can state.
 *   - The odds. The code takes a crossing within reach 3 times out of 4; here it
 *     may take it or not.
 *   - The clues. The code counts them along the finished route: they are no choice.
 *     Only `solutionsOf` looks at them, to tell which other routes win.
 *   - The order of stations, ice and obstacles, which the code sorts. They are
 *     sets here, picked one cell at a time instead of shuffled then cut.
 *   - The reasoning of the solver. The code imposes rails until its reasoning
 *     settles the board, which it only does when a single route wins. Here it may
 *     stop as soon as a single route wins, or go on.
 *
 * Commands, with one of the boards at the end of this file as BOARD:
 *
 *   quint test generator.qnt --main=scenarios
 *   quint run generator.qnt --main=BOARD --max-steps=300
 *   quint verify generator.qnt --main=BOARD --backend=tlc
 *   quint verify generator.qnt --main=BOARD --backend=tlc --temporal=terminates
 *
 * Those check one size of board at a time. The invariants and `terminates` are also proved
 * for every size and every option: the proofs are in generator.lean, and Veil checks them:
 *
 *   quint verify generator.qnt --main=generator --backend=veil --proofs=generator.lean \
 *     --invariants everyStepIsSound routeIsContinuous routeOnlyMeetsItselfOnTheBridge \
 *     groundIsWellPlaced onlyTheGroundAskedFor routeCanLeaveTheBoard endpointsOpenOutside \
 *     bridgeIsCrossedBothWays forcedCellsFollowTheRoute routeSolvesThePuzzle railsAreEnough \
 *     solutionIsUnique groundHasItsNumber everyLineIsEnoughToStop \
 *     --temporal terminates
 */
module generator {
  // ------------------------------------------------------------------ options

  /** Size of the board. */
  const ROWS: int
  const COLUMNS: int

  /** terrain.stations and terrain.ice, 0 when left out. */
  const STATIONS: int
  const ICE: int

  /** terrain.obstacleShare in percent, as Quint only has integers. */
  const OBSTACLE_PERCENT: int

  /** terrain.bridge */
  const BRIDGE: bool

  /** MIN_BRIDGE_BOARD_SIZE: 5 in the game, less here to check small boards. */
  const MIN_BRIDGE_SIZE: int

  /** MAX_BRIDGE_WALK_ATTEMPTS and MAX_WALK_ATTEMPTS: 2000 and 64 in the game. */
  const MAX_BRIDGE_WALKS: int
  const MAX_WALKS: int

  /**
   * BRIDGE_SEED_TRIES: 8 for generatePuzzleWithGround (weekly, free play and
   * Inferno boards), 1 for generateRandomPuzzle (daily and campaign boards),
   * which never tries another seed.
   */
  const SEED_TRIES: int

  /**
   * Whether a rail may still be imposed when a single route wins already: true in
   * the game, false to check a board faster.
   */
  const SPARE_RAILS: bool

  /** Any other size makes the code throw a RangeError. */
  assume validSize = ROWS > 0 and COLUMNS > 0 and ROWS * COLUMNS >= 2

  /** No negative number of stations, ice or obstacles is asked for. */
  assume validGround = STATIONS >= 0 and ICE >= 0 and OBSTACLE_PERCENT >= 0

  /** A bridge needs a cell off the edge: without one, the generator would wait for it forever. */
  assume validBridge = MIN_BRIDGE_SIZE >= 3

  // -------------------------------------------------------------------- board

  type Direction = North | East | South | West
  type Axis = Vertical | Horizontal
  type Position = { row: int, column: int }
  type Option[a] = Some(a) | None

  /** A cell on the edge and the side of it that opens to the outside. */
  type Endpoint = { position: Position, side: Direction }

  pure val DIRECTIONS: Set[Direction] = Set(North, East, South, West)

  pure val CELLS: Set[Position] =
    tuples(0.to(ROWS - 1), 0.to(COLUMNS - 1)).map(((row, column)) => { row: row, column: column })

  pure def move(position: Position, direction: Direction): Position =
    match direction {
      | North => { ...position, row: position.row - 1 }
      | East => { ...position, column: position.column + 1 }
      | South => { ...position, row: position.row + 1 }
      | West => { ...position, column: position.column - 1 }
    }

  pure def opposite(direction: Direction): Direction =
    match direction {
      | North => South
      | East => West
      | South => North
      | West => East
    }

  pure def axisOf(direction: Direction): Axis =
    if (direction == North or direction == South) Vertical else Horizontal

  /** directionTo: the two cells are always neighbors. */
  pure def directionTo(from: Position, target: Position): Direction =
    if (target.row < from.row) North
    else if (target.row > from.row) South
    else if (target.column > from.column) East
    else West

  pure def isInside(position: Position): bool =
    and {
      0 <= position.row, position.row < ROWS,
      0 <= position.column, position.column < COLUMNS,
    }

  pure def isBoundary(position: Position): bool =
    DIRECTIONS.exists(direction => not(isInside(move(position, direction))))

  /** boundaryPorts: a corner has two of them, a cell of a one-row board too. */
  pure val PORTS: Set[Endpoint] =
    tuples(CELLS, DIRECTIONS)
      .filter(((position, side)) => not(isInside(move(position, side))))
      .map(((position, side)) => { position: position, side: side })

  pure def portsAt(position: Position): Set[Endpoint] =
    PORTS.filter(port => port.position == position)

  pure def last(route: List[Position]): Position = route[route.length() - 1]

  pure def cellsOf(route: List[Position]): Set[Position] =
    route.indices().map(index => route[index])

  pure def bridgeCells(bridge: Option[Position]): Set[Position] =
    match bridge {
      | Some(position) => Set(position)
      | None => Set()
    }

  // --------------------------------------------------------------- parameters

  pure val WANTS_BRIDGE: bool =
    BRIDGE and ROWS >= MIN_BRIDGE_SIZE and COLUMNS >= MIN_BRIDGE_SIZE

  /** minimumPathLength */
  pure val MIN_ROUTE_LENGTH: int = {
    pure val halfPerimeter = (ROWS + COLUMNS + 1) / 2
    pure val wanted = if (halfPerimeter > 3) halfPerimeter else 3
    if (wanted < ROWS * COLUMNS) wanted else ROWS * COLUMNS
  }

  /** Where a bridge can stand: it needs a neighbor on every side. */
  pure val BRIDGE_SITES: Set[Position] = CELLS.filter(position => not(isBoundary(position)))

  // -------------------------------------------------------------------- state

  type Phase =
    | ChoosingEntry
    | Walking
    | ChoosingExit
    | PlacingStations
    | PlacingRouteIce
    | PlacingGroundIce
    | PlacingObstacles
    | CheckingBridge
    | ImposingRails
    | Done

  type Generation = {
    phase: Phase,
    /** 0 for the seed itself, n for the derived seed `seed#n`. */
    seedTry: int,
    failedBridgeWalks: int,
    failedWalks: int,
    entry: Endpoint,
    exit: Endpoint,
    /** Entry first; the bridge appears twice once the route has crossed itself. */
    route: List[Position],
    /** The cell the current walk has to cross both ways, if any. */
    bridge: Option[Position],
    crossed: Set[Axis],
    stations: Set[Position],
    /** `ice` in two parts: on the route, where it runs straight, and off it. */
    routeIce: Set[Position],
    groundIce: Set[Position],
    obstacles: Set[Position],
    /** Cells of the route given from the start, on top of its two ends. */
    rails: Set[Position],
  }

  var gen: Generation

  /** Stands for an endpoint that is not chosen yet. */
  pure val NO_PORT: Endpoint = { position: { row: -1, column: -1 }, side: North }

  pure def startSeed(seedTry: int): Generation = {
    phase: ChoosingEntry,
    seedTry: seedTry,
    failedBridgeWalks: 0,
    failedWalks: 0,
    entry: NO_PORT,
    exit: NO_PORT,
    route: [],
    bridge: None,
    crossed: Set(),
    stations: Set(),
    routeIce: Set(),
    groundIce: Set(),
    obstacles: Set(),
    rails: Set(),
  }

  // ---------------------------------------------------------------- the walks

  /** One step of a walk: a neighbor, or the bridge and the cell right behind it. */
  type Move = { cells: List[Position], axis: Option[Axis] }

  /**
   * The candidates of createRandomWalk and the steps of createBridgeWalk. They
   * only differ around the bridge, which a plain walk does not have.
   */
  pure def movesFrom(g: Generation): Set[Move] = {
    pure val visited = cellsOf(g.route)
    pure def isFree(position: Position): bool = isInside(position) and not(position.in(visited))
    DIRECTIONS.map(direction => {
      pure val neighbor = move(last(g.route), direction)
      if (g.bridge == Some(neighbor)) {
        pure val beyond = move(neighbor, direction)
        if (not(axisOf(direction).in(g.crossed)) and isFree(beyond))
          Set({ cells: [neighbor, beyond], axis: Some(axisOf(direction)) })
        else Set()
      } else if (isFree(neighbor)) Set({ cells: [neighbor], axis: None })
      else Set()
    }).flatten()
  }

  pure def visitsEveryLine(route: List[Position]): bool = and {
    0.to(ROWS - 1).forall(row => cellsOf(route).exists(cell => cell.row == row)),
    0.to(COLUMNS - 1).forall(column => cellsOf(route).exists(cell => cell.column == column)),
  }

  /** The bridge, if the walk has one, is crossed both ways. */
  pure def hasCrossedBothWays(g: Generation): bool =
    g.bridge != None implies g.crossed == Set(Vertical, Horizontal)

  /** What stops a walk, looked at after every step. */
  pure def isFinished(g: Generation): bool = and {
    hasCrossedBothWays(g),
    g.route.length() >= MIN_ROUTE_LENGTH,
    visitsEveryLine(g.route),
    isBoundary(last(g.route)),
  }

  /** The same generation on another route. */
  pure def withRoute(g: Generation, route: List[Position], crossed: Set[Axis]): Generation =
    { ...g, route: route, crossed: crossed }

  /** The walk with one more step. */
  pure def goOn(g: Generation, chosen: Move): Generation =
    withRoute(g, g.route.concat(chosen.cells), match chosen.axis {
      | Some(axis) => g.crossed.union(Set(axis))
      | None => g.crossed
    })

  pure def take(g: Generation, chosen: Move): Generation = {
    pure val moved = goOn(g, chosen)
    { ...moved, phase: if (isFinished(moved)) ChoosingExit else Walking }
  }

  /** The line `step` lines away from one edge of the board, `start`, toward the other. */
  pure def awayFrom(start: int, lines: int, step: int): int =
    if (start == 0) step else lines - 1 - step

  /** The first `count` cells from a corner along its row. */
  pure def alongRow(corner: Position, count: int): List[Position] =
    range(0, count).foldl([], (route, step) =>
      route.append({ row: corner.row, column: awayFrom(corner.column, COLUMNS, step) }))

  /** The whole row of the corner, then the far column up to `count` rows. */
  pure def alongRowThenColumn(corner: Position, count: int): List[Position] =
    range(1, count).foldl(alongRow(corner, COLUMNS), (route, step) => route.append({
      row: awayFrom(corner.row, ROWS, step),
      column: awayFrom(corner.column, COLUMNS, COLUMNS - 1),
    }))

  /** createFallbackPath: along the row of the corner, then along the far column. */
  pure def fallbackRoute(corner: Position): List[Position] = alongRowThenColumn(corner, ROWS)

  pure val CORNERS: Set[Position] =
    tuples(Set(0, ROWS - 1), Set(0, COLUMNS - 1))
      .map(((row, column)) => { row: row, column: column })

  action startBridgeWalkAt(port: Endpoint, bridge: Position): bool = all {
    gen.phase == ChoosingEntry,
    WANTS_BRIDGE,
    gen.failedBridgeWalks < MAX_BRIDGE_WALKS,
    gen' = { ...gen, phase: Walking, entry: port, route: [port.position], bridge: Some(bridge) },
  }

  action startWalkAt(port: Endpoint): bool = all {
    gen.phase == ChoosingEntry,
    WANTS_BRIDGE implies gen.failedBridgeWalks >= MAX_BRIDGE_WALKS,
    gen.failedWalks < MAX_WALKS,
    gen' = { ...gen, phase: Walking, entry: port, route: [port.position] },
  }

  action advance(chosen: Move): bool = all {
    gen.phase == Walking,
    chosen.in(movesFrom(gen)),
    gen' = take(gen, chosen),
  }

  /**
   * A dead end: the walk is thrown away. The code also gives up on a walk as
   * long as the board, but such a walk has no free cell left to go to either.
   */
  action giveUpWalk = all {
    gen.phase == Walking,
    movesFrom(gen) == Set(),
    gen' = {
      ...startSeed(gen.seedTry),
      failedBridgeWalks: gen.failedBridgeWalks + (if (gen.bridge != None) 1 else 0),
      failedWalks: gen.failedWalks + (if (gen.bridge == None) 1 else 0),
    },
  }

  /** Every walk failed. This route never has a bridge, even when one was asked for. */
  action fallBackFrom(port: Endpoint): bool = all {
    gen.phase == ChoosingEntry,
    WANTS_BRIDGE implies gen.failedBridgeWalks >= MAX_BRIDGE_WALKS,
    gen.failedWalks >= MAX_WALKS,
    port.position.in(CORNERS),
    gen' = { ...gen, phase: ChoosingExit, entry: port, route: fallbackRoute(port.position) },
  }

  action leaveBy(port: Endpoint): bool = all {
    gen.phase == ChoosingExit,
    port.in(portsAt(last(gen.route))),
    gen' = { ...gen, phase: PlacingStations, exit: port },
  }

  // --------------------------------------------------------------- the ground

  /** Cells off the route. */
  pure def groundCells(g: Generation): Set[Position] = CELLS.exclude(cellsOf(g.route))

  /** Cells of the route that can be special: neither an end nor the bridge. */
  pure def innerCells(g: Generation): Set[Position] =
    cellsOf(g.route)
      .exclude(Set(g.route[0], last(g.route)))
      .exclude(bridgeCells(g.bridge))

  pure def runsStraightAt(route: List[Position], cell: Position): bool =
    1.to(route.length() - 2).exists(index => and {
      route[index] == cell,
      or {
        route[index - 1].row == route[index + 1].row,
        route[index - 1].column == route[index + 1].column,
      },
    })

  // The free cells left for each ground, in the order the code places them.
  pure def stationSites(g: Generation): Set[Position] = innerCells(g).exclude(g.stations)

  pure def routeIceSites(g: Generation): Set[Position] =
    innerCells(g)
      .filter(cell => runsStraightAt(g.route, cell))
      .exclude(g.stations)
      .exclude(g.routeIce)

  pure def groundIceSites(g: Generation): Set[Position] = groundCells(g).exclude(g.groundIce)

  pure def obstacleSites(g: Generation): Set[Position] =
    groundCells(g).exclude(g.groundIce).exclude(g.obstacles)

  /** Math.ceil(ice / 2) */
  pure val GROUND_ICE: int = (ICE + 1) / 2

  /**
   * Math.round(offRoute.length * obstacleShare): a share of all the ground, even
   * of the part that ice already covers.
   */
  pure def obstacleCount(g: Generation): int =
    (2 * groundCells(g).size() * OBSTACLE_PERCENT + 100) / 200

  // Each ground takes cells until it has its number or no cell is left for it.
  action placeStation(cell: Position): bool = all {
    gen.phase == PlacingStations,
    gen.stations.size() < STATIONS,
    cell.in(stationSites(gen)),
    gen' = { ...gen, stations: gen.stations.union(Set(cell)) },
  }

  action placeRouteIce(cell: Position): bool = all {
    gen.phase == PlacingRouteIce,
    gen.routeIce.size() < ICE,
    cell.in(routeIceSites(gen)),
    gen' = { ...gen, routeIce: gen.routeIce.union(Set(cell)) },
  }

  action placeGroundIce(cell: Position): bool = all {
    gen.phase == PlacingGroundIce,
    gen.groundIce.size() < GROUND_ICE,
    cell.in(groundIceSites(gen)),
    gen' = { ...gen, groundIce: gen.groundIce.union(Set(cell)) },
  }

  action placeObstacle(cell: Position): bool = all {
    gen.phase == PlacingObstacles,
    gen.obstacles.size() < obstacleCount(gen),
    cell.in(obstacleSites(gen)),
    gen' = { ...gen, obstacles: gen.obstacles.union(Set(cell)) },
  }

  /** The next phase once a ground takes no more cells; until then, the same phase. */
  pure def phaseAfterGround(g: Generation): Phase =
    if (g.phase == PlacingStations and (g.stations.size() >= STATIONS or stationSites(g) == Set()))
      PlacingRouteIce
    else if (g.phase == PlacingRouteIce and (g.routeIce.size() >= ICE or routeIceSites(g) == Set()))
      PlacingGroundIce
    else if (
      g.phase == PlacingGroundIce and
        (g.groundIce.size() >= GROUND_ICE or groundIceSites(g) == Set())
    )
      PlacingObstacles
    else if (
      g.phase == PlacingObstacles and
        (g.obstacles.size() >= obstacleCount(g) or obstacleSites(g) == Set())
    )
      CheckingBridge
    else g.phase

  action finishGround = all {
    phaseAfterGround(gen) != gen.phase,
    gen' = { ...gen, phase: phaseAfterGround(gen) },
  }

  /** The loop of generatePuzzleWithGround. */
  action keepOrReseed = all {
    gen.phase == CheckingBridge,
    if (WANTS_BRIDGE and gen.bridge == None and gen.seedTry + 1 < SEED_TRIES)
      gen' = startSeed(gen.seedTry + 1)
    else
      gen' = { ...gen, phase: ImposingRails },
  }

  // ------------------------------------------- a single solution (solver.ts)

  /** Every inner cell of the route can be given, but the bridge: its track is known. */
  action imposeRail(cell: Position): bool = all {
    gen.phase == ImposingRails,
    cell.in(innerCells(gen).exclude(gen.rails)),
    gen' = { ...gen, rails: gen.rails.union(Set(cell)) },
  }

  /** The code stops when its reasoning settles the board: a single route wins. */
  action finishRails = all {
    gen.phase == ImposingRails,
    hasASingleSolution(gen),
    gen' = { ...gen, phase: Done },
  }

  // ------------------------------------------------------------ state machine

  action init = gen' = startSeed(0)

  action step = any {
    {
      nondet port = PORTS.oneOf()
      nondet bridge = BRIDGE_SITES.oneOf()
      startBridgeWalkAt(port, bridge)
    },
    {
      nondet port = PORTS.oneOf()
      startWalkAt(port)
    },
    all {
      gen.phase == Walking,
      {
        nondet chosen = movesFrom(gen).oneOf()
        advance(chosen)
      },
    },
    giveUpWalk,
    {
      nondet port = PORTS.oneOf()
      fallBackFrom(port)
    },
    {
      nondet port = PORTS.oneOf()
      leaveBy(port)
    },
    {
      nondet cell = CELLS.oneOf()
      any {
        placeStation(cell),
        placeRouteIce(cell),
        placeGroundIce(cell),
        placeObstacle(cell),
      }
    },
    all {
      gen.phase == ImposingRails,
      SPARE_RAILS or not(hasASingleSolution(gen)),
      {
        nondet cell = innerCells(gen).exclude(gen.rails).oneOf()
        imposeRail(cell)
      },
    },
    finishGround,
    keepOrReseed,
    finishRails,
  }

  // --------------------------------------------------------------- the puzzle

  type ForcedCell = { position: Position, connections: Set[Direction] }

  type Puzzle = {
    entry: Endpoint,
    exit: Endpoint,
    forcedCells: Set[ForcedCell],
    stations: Set[Position],
    ice: Set[Position],
    obstacles: Set[Position],
    bridges: Set[Position],
  }

  /** What the generator returns once it is done, without the clues. */
  pure def puzzleOf(g: Generation): Puzzle = {
    entry: g.entry,
    exit: g.exit,
    forcedCells: {
      pure val track = trackAlong(g.route, g.entry, g.exit)
      Set(g.entry.position, g.exit.position).union(g.rails)
        .map(cell => { position: cell, connections: track.get(cell) })
    },
    stations: g.stations,
    ice: g.routeIce.union(g.groundIce),
    obstacles: g.obstacles,
    bridges: bridgeCells(g.bridge),
  }

  // -------------------------------------- the rules of the game (rules.ts)

  /** The cells that carry track, and the sides each of them reaches. */
  type Track = Position -> Set[Direction]

  /** The side a route comes to its cell number `index` by. */
  pure def sideBefore(route: List[Position], entry: Endpoint, index: int): Direction =
    if (index == 0) entry.side else directionTo(route[index], route[index - 1])

  /** The side a route leaves its cell number `index` by. */
  pure def sideAfter(route: List[Position], exit: Endpoint, index: int): Direction =
    if (index == route.length() - 1) exit.side else directionTo(route[index], route[index + 1])

  /** The track a player lays to follow a route from the entry to the exit. */
  pure def trackAlong(route: List[Position], entry: Endpoint, exit: Endpoint): Track =
    cellsOf(route).mapBy(cell =>
      route.indices().filter(index => route[index] == cell)
        .map(index => Set(sideBefore(route, entry, index), sideAfter(route, exit, index)))
        .flatten())

  /** Where the train is. Going in, `at.side` is the side it comes from. */
  type Train = { at: Endpoint, passes: int, isOut: bool }

  /** The side the train leaves its cell by: straight over a bridge, else along the rail. */
  pure def sideOut(puzzle: Puzzle, track: Track, at: Endpoint): Direction =
    if (at.position.in(puzzle.bridges)) opposite(at.side)
    else track.get(at.position).exclude(Set(at.side)).getOnlyElement()

  /** The train one cell further, or out of the board. */
  pure def rideOn(puzzle: Puzzle, track: Track, train: Train): Train =
    if (train.isOut) train
    else {
      pure val side = sideOut(puzzle, track, train.at)
      pure val neighbor = move(train.at.position, side)
      if (isInside(neighbor))
        { ...train, at: { position: neighbor, side: opposite(side) }, passes: train.passes + 1 }
      else
        { at: { position: train.at.position, side: side }, passes: train.passes + 1, isOut: true }
    }

  /** The train after `count` cells from the entry. */
  pure def rideFor(puzzle: Puzzle, track: Track, count: int): Train =
    range(0, count).foldl(
      { at: puzzle.entry, passes: 0, isOut: false },
      (train, _) => rideOn(puzzle, track, train)
    )

  /**
   * checkPath: rides the track from the entry, straight over a bridge, until it
   * leaves the board. A bridge counts once per crossing. The track has to be
   * well connected, which `isSolved` checks first.
   */
  pure def ride(puzzle: Puzzle, track: Track): Train =
    rideFor(puzzle, track, 2 * ROWS * COLUMNS)

  /** analyzeGrid(...).isSolved, without the clues, for a board whose cells are all decided. */
  pure def isSolved(puzzle: Puzzle, track: Track): bool = {
    pure val cells = track.keys()
    and {
      // Two sides for a rail, four for a bridge; no turn on ice.
      cells.forall(cell =>
        if (cell.in(puzzle.bridges)) track.get(cell) == DIRECTIONS
        else track.get(cell).size() == 2),
      cells.intersect(puzzle.ice).forall(cell =>
        track.get(cell).map(side => axisOf(side)).size() == 1),
      // Neighbors agree, and only the entry and the exit open to the outside.
      cells.forall(cell => track.get(cell).forall(side => {
        pure val neighbor = move(cell, side)
        if (isInside(neighbor)) neighbor.in(cells) and opposite(side).in(track.get(neighbor))
        else { position: cell, side: side }.in(Set(puzzle.entry, puzzle.exit))
      })),
      Set(puzzle.entry, puzzle.exit).forall(end =>
        end.position.in(cells) and end.side.in(track.get(end.position))),
      puzzle.forcedCells.forall(forced =>
        forced.position.in(cells) and track.get(forced.position) == forced.connections),
      cells.intersect(puzzle.obstacles) == Set(),
      puzzle.stations.subseteq(cells.exclude(puzzle.bridges)),
      // One single path, with no loop left beside it.
      ride(puzzle, track) == {
        at: puzzle.exit,
        passes: cells.size() + puzzle.bridges.size(),
        isOut: true,
      },
    }
  }

  // --------------------------------------------------------------- invariants

  val isDone = gen.phase == Done
  val puzzle = puzzleOf(gen)

  /** The route goes from neighbor to neighbor and stays on the board. */
  pure def isContinuous(route: List[Position]): bool = and {
    cellsOf(route).subseteq(CELLS),
    1.to(route.length() - 1).forall(index =>
      DIRECTIONS.exists(direction => move(route[index - 1], direction) == route[index])),
  }

  invariant routeIsContinuous = isContinuous(gen.route)

  /** The axis a route comes to its cell number `index` along. */
  pure def axisInto(route: List[Position], index: int): Axis =
    axisOf(directionTo(route[index - 1], route[index]))

  /** Where the route is on the bridge, by index. */
  pure def crossingsOf(g: Generation): Set[int] =
    g.route.indices().filter(index => g.bridge == Some(g.route[index]))

  /**
   * No cell is taken twice but the bridge, which the walk only takes straight
   * across, and along another axis each time.
   */
  pure def onlyMeetsItselfOnTheBridge(g: Generation): bool = and {
    tuples(g.route.indices(), g.route.indices()).forall(((first, second)) =>
      first < second and g.route[first] == g.route[second] implies and {
        g.bridge == Some(g.route[first]),
        axisInto(g.route, first) != axisInto(g.route, second),
      }),
    crossingsOf(g).forall(index => and {
      index > 0,
      index < g.route.length() - 1,
      directionTo(g.route[index - 1], g.route[index]) ==
        directionTo(g.route[index], g.route[index + 1]),
    }),
    g.crossed == crossingsOf(g).map(index => axisInto(g.route, index)),
  }

  invariant routeOnlyMeetsItselfOnTheBridge = onlyMeetsItselfOnTheBridge(gen)

  /**
   * Two tests of the code never decide when a walk stops. The rows a walk has
   * seen are always next to each other, and so are the columns: the last one to
   * be reached lies on the edge, and by then the walk is long enough. Only a
   * bridge walk, which may still have a crossing to do, needs the edge test.
   */
  invariant everyLineIsEnoughToStop =
    gen.route != [] and visitsEveryLine(gen.route) implies and {
      gen.route.length() >= MIN_ROUTE_LENGTH,
      gen.bridge == None implies isBoundary(last(gen.route)),
    }

  /** A finished walk stands on the edge: randomPortAt never throws. */
  invariant routeCanLeaveTheBoard =
    gen.phase == ChoosingExit implies portsAt(last(gen.route)) != Set()

  /** The route joins two different cells, each open to the outside. */
  invariant endpointsOpenOutside = isDone implies and {
    puzzle.entry.in(PORTS),
    puzzle.exit.in(PORTS),
    puzzle.entry.position == gen.route[0],
    puzzle.exit.position == last(gen.route),
    puzzle.entry.position != puzzle.exit.position,
  }

  /** The rails given from the start are real rails: both ends, then cells of the route. */
  invariant forcedCellsFollowTheRoute = isDone implies {
    val given = puzzle.forcedCells.map(forced => forced.position)
    and {
      Set(gen.entry.position, gen.exit.position).subseteq(given),
      given.subseteq(cellsOf(gen.route).exclude(bridgeCells(gen.bridge))),
      puzzle.forcedCells.size() == given.size(),
      puzzle.forcedCells.forall(forced => forced.connections.size() == 2),
    }
  }

  /** A cell has one special ground at most, where that ground is allowed. */
  pure def isWellPlaced(g: Generation): bool = {
    pure val grounds = [g.stations, g.routeIce, g.groundIce, g.obstacles, bridgeCells(g.bridge)]
    pure val ends = Set(g.entry.position, g.exit.position)
    and {
      tuples(grounds.indices(), grounds.indices()).forall(((first, second)) =>
        first == second or grounds[first].intersect(grounds[second]) == Set()),
      g.stations.union(g.routeIce).subseteq(cellsOf(g.route).exclude(ends)),
      g.routeIce.forall(cell => runsStraightAt(g.route, cell)),
      g.groundIce.union(g.obstacles).subseteq(groundCells(g)),
      bridgeCells(g.bridge).subseteq(BRIDGE_SITES),
    }
  }

  invariant groundIsWellPlaced = isWellPlaced(gen)

  /** An option that is off leaves no special cell of its kind on the board. */
  pure def onlyHasTheGroundAskedFor(g: Generation): bool = and {
    STATIONS == 0 implies g.stations == Set(),
    ICE == 0 implies g.routeIce.union(g.groundIce) == Set(),
    OBSTACLE_PERCENT == 0 implies g.obstacles == Set(),
    not(BRIDGE) implies g.bridge == None,
  }

  invariant onlyTheGroundAskedFor = onlyHasTheGroundAskedFor(gen)

  pure def smaller(a: int, b: int): int = if (a < b) a else b

  // Each ground has the number of cells asked for, or every cell it can have.
  pure def hasItsStations(g: Generation): bool =
    g.stations.size() == smaller(STATIONS, innerCells(g).size())

  pure def hasItsRouteIce(g: Generation): bool = {
    pure val straight = innerCells(g).filter(cell => runsStraightAt(g.route, cell))
    g.routeIce.size() == smaller(ICE, straight.exclude(g.stations).size())
  }

  pure def hasItsGroundIce(g: Generation): bool =
    g.groundIce.size() == smaller(GROUND_ICE, groundCells(g).size())

  pure def hasItsObstacles(g: Generation): bool =
    g.obstacles.size() == smaller(obstacleCount(g), groundCells(g).exclude(g.groundIce).size())

  /** Never more ground than asked for, and less only for want of room. */
  invariant groundHasItsNumber = isDone implies and {
    hasItsStations(gen),
    hasItsRouteIce(gen),
    hasItsGroundIce(gen),
    hasItsObstacles(gen),
  }

  /** A bridge is only there when asked for, and is then really crossed both ways. */
  invariant bridgeIsCrossedBothWays = isDone and gen.bridge != None implies and {
    WANTS_BRIDGE,
    gen.crossed == Set(Vertical, Horizontal),
  }

  /** The point of it all: the board can be won, by following the route. */
  invariant routeSolvesThePuzzle =
    isDone implies isSolved(puzzleOf(gen), trackAlong(gen.route, gen.entry, gen.exit))

  /** The clues of a route: how many of its cells a row or a column holds. */
  pure def rowClue(route: List[Position], row: int): int =
    cellsOf(route).filter(cell => cell.row == row).size()

  pure def columnClue(route: List[Position], column: int): int =
    cellsOf(route).filter(cell => cell.column == column).size()

  /** The lines of the last cell of a walk are not over the clues of `g`. */
  pure def fitsTheClues(g: Generation, walk: Generation): bool = {
    pure val cell = last(walk.route)
    and {
      rowClue(walk.route, cell.row) <= rowClue(g.route, cell.row),
      columnClue(walk.route, cell.column) <= columnClue(g.route, cell.column),
    }
  }

  /**
   * Every walk of `known` with one more step, whatever the step, as long as it
   * fits the clues. The clues give the length of every solution: a walk as long as
   * the route stays as it is.
   */
  pure def searchOn(g: Generation, known: Set[Generation]): Set[Generation] =
    known
      .map(walk =>
        if (walk.route.length() == g.route.length()) Set(walk)
        else movesFrom(walk).map(chosen => goOn(walk, chosen)))
      .flatten()
      .filter(walk => fitsTheClues(g, walk))

  /** Every walk from the entry after `count` steps. */
  pure def searchFor(g: Generation, count: int): Set[Generation] =
    range(0, count).foldl(
      Set(withRoute(g, [g.entry.position], Set())),
      (known, _) => searchOn(g, known)
    )

  /**
   * Every route that wins the board. They all start like the walk of the
   * generator, from the entry and over the bridge if there is one.
   */
  pure def solutionsOf(g: Generation): Set[List[Position]] = {
    pure val walks = searchFor(g, g.route.length() - 1)
    walks.map(walk => walk.route).filter(route => and {
      last(route) == g.exit.position,
      0.to(ROWS - 1).forall(row => rowClue(route, row) == rowClue(g.route, row)),
      0.to(COLUMNS - 1).forall(column =>
        columnClue(route, column) == columnClue(g.route, column)),
      isSolved(puzzleOf(g), trackAlong(route, g.entry, g.exit)),
    })
  }

  /** The route of the generator is the only one that wins. */
  pure def hasASingleSolution(g: Generation): bool = solutionsOf(g) == Set(g.route)

  /** Every board the generator returns has a single solution. */
  invariant solutionIsUnique = isDone implies hasASingleSolution(gen)

  /** Every rail together leaves a single solution: imposing more always ends well. */
  invariant railsAreEnough = gen.phase == ImposingRails implies
    hasASingleSolution({ ...gen, rails: innerCells(gen) })

  // --------------------------------------------- what holds at every step

  // These describe no rule of the generator. They say what a generation looks like
  // between two steps, and the proofs of generator.lean start from them.

  /** The route is a walk from the entry, finished or not. */
  pure def isAWalk(g: Generation): bool = and {
    g.route != [],
    g.route[0] == g.entry.position,
    isContinuous(g.route),
    onlyMeetsItselfOnTheBridge(g),
  }

  /** The walk comes in from the outside. Its bridge was asked for and has a neighbor on every side. */
  pure def startsWell(g: Generation): bool = and {
    g.entry.in(PORTS),
    g.bridge != None implies WANTS_BRIDGE,
    bridgeCells(g.bridge).subseteq(BRIDGE_SITES),
    isAWalk(g),
  }

  /** The walk goes on to another cell, where it leaves the board. */
  pure def joinsTheEnds(g: Generation): bool = and {
    startsWell(g),
    g.route.length() >= 2,
    g.exit.in(portsAt(last(g.route))),
  }

  /** Nothing is placed around the route yet. */
  pure def isBare(g: Generation): bool = and {
    g.stations == Set(),
    g.routeIce == Set(),
    g.groundIce == Set(),
    g.obstacles == Set(),
    g.rails == Set(),
  }

  /** The stations come before the ice of the route, and the ground ice before the obstacles. */
  pure def groundsComeInOrder(g: Generation): bool = and {
    g.phase == PlacingStations implies g.routeIce == Set(),
    g.phase.in(Set(PlacingStations, PlacingRouteIce, PlacingGroundIce)) implies
      g.obstacles == Set(),
  }

  /** No ground ever has too many cells, and each has its number once the next one starts. */
  pure def groundsHaveTheirNumber(g: Generation): bool = and {
    g.stations.size() <= STATIONS,
    g.routeIce.size() <= ICE,
    g.groundIce.size() <= GROUND_ICE,
    g.obstacles.size() <= obstacleCount(g),
    g.phase == PlacingStations or hasItsStations(g),
    g.phase.in(Set(PlacingStations, PlacingRouteIce)) or hasItsRouteIce(g),
    g.phase.in(Set(PlacingStations, PlacingRouteIce, PlacingGroundIce)) or hasItsGroundIce(g),
    g.phase.in(Set(PlacingStations, PlacingRouteIce, PlacingGroundIce, PlacingObstacles)) or
      hasItsObstacles(g),
  }

  /** What each phase can count on. */
  pure def isSound(g: Generation): bool =
    match g.phase {
      | ChoosingEntry => and { isBare(g), g.route == [], g.bridge == None, g.crossed == Set() }
      | Walking => and {
        isBare(g),
        startsWell(g),
        // Without a bridge, the walk stops as soon as it has seen every line.
        g.bridge == None implies not(visitsEveryLine(g.route)),
        // If this walk fails, it still counts as one of those allowed.
        if (g.bridge == None) g.failedWalks < MAX_WALKS
        else g.failedBridgeWalks < MAX_BRIDGE_WALKS,
      }
      | ChoosingExit => and {
        isBare(g),
        startsWell(g),
        g.route.length() >= 2,
        isBoundary(last(g.route)),
        hasCrossedBothWays(g),
      }
      | _ => and {
        joinsTheEnds(g),
        hasCrossedBothWays(g),
        isWellPlaced(g),
        groundsComeInOrder(g),
        g.rails.subseteq(innerCells(g)),
        onlyHasTheGroundAskedFor(g),
        groundsHaveTheirNumber(g),
      }
    }

  invariant everyStepIsSound = isSound(gen)

  // -------------------------------------------------------------- the end

  /** How many phases come after this one, up to the end. */
  pure def phasesLeft(phase: Phase): int =
    match phase {
      | ChoosingEntry => 9
      | Walking => 8
      | ChoosingExit => 7
      | PlacingStations => 6
      | PlacingRouteIce => 5
      | PlacingGroundIce => 4
      | PlacingObstacles => 3
      | CheckingBridge => 2
      | ImposingRails => 1
      | Done => 0
    }

  /** The cells that the phase can still take. */
  pure def cellsLeft(g: Generation): Set[Position] =
    match g.phase {
      | Walking => groundCells(g)
      | PlacingStations => stationSites(g)
      | PlacingRouteIce => routeIceSites(g)
      | PlacingGroundIce => groundIceSites(g)
      | PlacingObstacles => obstacleSites(g)
      | ImposingRails => innerCells(g).exclude(g.rails)
      | _ => Set()
    }

  /** What is left before the end: seeds to try, walks that may fail, phases, cells. */
  pure def leftToDo(g: Generation): List[int] = [
    SEED_TRIES - g.seedTry,
    MAX_BRIDGE_WALKS - g.failedBridgeWalks,
    MAX_WALKS - g.failedWalks,
    phasesLeft(g.phase),
    cellsLeft(g).size(),
  ]

  /**
   * One step closer to the end: the first number of `leftToDo` that changes goes down,
   * and not below 0. The next ones may go up: another seed starts every walk again.
   */
  pure def isCloser(after: Generation, before: Generation): bool = {
    pure val left = leftToDo(after)
    pure val wasLeft = leftToDo(before)
    left.indices().exists(i => and {
      0 <= left[i],
      left[i] < wasLeft[i],
      left.indices().forall(j => j < i implies left[j] == wasLeft[j]),
    })
  }

  /**
   * The generator always ends, given that it keeps running: it can always take a step until
   * it is done, and every step brings it closer to the end.
   */
  temporal terminates = weakFair(step, gen) implies eventually(isDone)

  // ------------------------------------------------------------- observations

  // What the algorithm allows on some boards. The boards below tell which.
  val walkedIntoADeadEnd = gen.phase == Walking and movesFrom(gen) == Set()
  val fellBackToAnL = isDone and gen.failedWalks == MAX_WALKS
  val triedAnotherSeed = gen.seedTry > 0
  val finishedWithABridge = isDone and gen.bridge != None
  val finishedWithoutItsBridge = isDone and WANTS_BRIDGE and gen.bridge == None
  val finishedWithLessRouteIce = isDone and gen.routeIce.size() < ICE
  val neededARail = gen.phase == ImposingRails and not(hasASingleSolution(gen))
}

// ---------------------------------------------------------------------- boards

// Small enough for `quint verify` to go through every board. One or two tries of
// each kind are as good as 2000: any walk can already succeed or fail on the first.

/** The smallest board of the campaign, without special ground. */
module plain3x3 {
  import generator(
    ROWS = 3, COLUMNS = 3, STATIONS = 0, ICE = 0, OBSTACLE_PERCENT = 0,
    BRIDGE = false, MIN_BRIDGE_SIZE = 5, MAX_BRIDGE_WALKS = 2, MAX_WALKS = 2, SEED_TRIES = 1,
    SPARE_RAILS = true
  ).*

  observation deadEnd = walkedIntoADeadEnd
  observation fallback = fellBackToAnL
}

/** A size up, where some boards have several solutions and need one more rail. */
module plain4x4 {
  import generator(
    ROWS = 4, COLUMNS = 4, STATIONS = 0, ICE = 0, OBSTACLE_PERCENT = 0,
    BRIDGE = false, MIN_BRIDGE_SIZE = 5, MAX_BRIDGE_WALKS = 1, MAX_WALKS = 1, SEED_TRIES = 1,
    SPARE_RAILS = false
  ).*

  observation extraRail = neededARail
}

/** One row: every cell is on the edge twice. */
module line1x4 {
  import generator(
    ROWS = 1, COLUMNS = 4, STATIONS = 1, ICE = 1, OBSTACLE_PERCENT = 40,
    BRIDGE = true, MIN_BRIDGE_SIZE = 5, MAX_BRIDGE_WALKS = 2, MAX_WALKS = 2, SEED_TRIES = 2,
    SPARE_RAILS = true
  ).*

  observation fallback = fellBackToAnL
}

/** Every ground but the bridge. */
module grounds3x4 {
  import generator(
    ROWS = 3, COLUMNS = 4, STATIONS = 1, ICE = 1, OBSTACLE_PERCENT = 40,
    BRIDGE = false, MIN_BRIDGE_SIZE = 5, MAX_BRIDGE_WALKS = 1, MAX_WALKS = 1, SEED_TRIES = 1,
    SPARE_RAILS = false
  ).*

  observation lessRouteIce = finishedWithLessRouteIce
}

/** Every ground but the stations. */
module withoutStations3x3 {
  import generator(
    ROWS = 3, COLUMNS = 3, STATIONS = 0, ICE = 1, OBSTACLE_PERCENT = 40,
    BRIDGE = true, MIN_BRIDGE_SIZE = 3, MAX_BRIDGE_WALKS = 1, MAX_WALKS = 1, SEED_TRIES = 1,
    SPARE_RAILS = false
  ).*
}

/** Every ground but the ice. */
module withoutIce3x3 {
  import generator(
    ROWS = 3, COLUMNS = 3, STATIONS = 1, ICE = 0, OBSTACLE_PERCENT = 40,
    BRIDGE = true, MIN_BRIDGE_SIZE = 3, MAX_BRIDGE_WALKS = 1, MAX_WALKS = 1, SEED_TRIES = 1,
    SPARE_RAILS = false
  ).*
}

/** Every ground but the obstacles. */
module withoutObstacles3x3 {
  import generator(
    ROWS = 3, COLUMNS = 3, STATIONS = 1, ICE = 1, OBSTACLE_PERCENT = 0,
    BRIDGE = true, MIN_BRIDGE_SIZE = 3, MAX_BRIDGE_WALKS = 1, MAX_WALKS = 1, SEED_TRIES = 1,
    SPARE_RAILS = false
  ).*
}

/** Every ground, on a board the game would find too small for a bridge. */
module bridge3x4 {
  import generator(
    ROWS = 3, COLUMNS = 4, STATIONS = 1, ICE = 1, OBSTACLE_PERCENT = 40,
    BRIDGE = true, MIN_BRIDGE_SIZE = 3, MAX_BRIDGE_WALKS = 1, MAX_WALKS = 1, SEED_TRIES = 2,
    SPARE_RAILS = false
  ).*

  observation withBridge = finishedWithABridge
  observation otherSeed = triedAnotherSeed
  observation withoutBridge = finishedWithoutItsBridge
}

// A board of the game with its own limits, for `quint run`.

/** The daily puzzle on its largest days. */
module daily6x6 {
  import generator(
    ROWS = 6, COLUMNS = 6, STATIONS = 0, ICE = 0, OBSTACLE_PERCENT = 0,
    BRIDGE = false, MIN_BRIDGE_SIZE = 5, MAX_BRIDGE_WALKS = 2000, MAX_WALKS = 64, SEED_TRIES = 1,
    SPARE_RAILS = false
  ).*
}

// ------------------------------------------------------------------- scenarios

module scenarios {
  import generator(
    ROWS = 3, COLUMNS = 3, STATIONS = 1, ICE = 1, OBSTACLE_PERCENT = 50,
    BRIDGE = true, MIN_BRIDGE_SIZE = 3, MAX_BRIDGE_WALKS = 1, MAX_WALKS = 1, SEED_TRIES = 1,
    SPARE_RAILS = true
  ).*

  pure def at(row: int, column: int): Position = { row: row, column: column }
  pure def stepTo(row: int, column: int): Move = { cells: [at(row, column)], axis: None }
  pure def crossTo(cells: List[Position], axis: Axis): Move = { cells: cells, axis: Some(axis) }

  /**
   * East over the bridge, round the top right corner and back down over the
   * bridge. The board of tests/game/terrain.test.ts goes on to the last corner;
   * the generator stops as soon as it stands on the edge.
   */
  run bridgeBoardTest =
    init
      .then(startBridgeWalkAt({ position: at(1, 0), side: West }, at(1, 1)))
      .then(advance(crossTo([at(1, 1), at(1, 2)], Horizontal)))
      .then(advance(stepTo(0, 2)))
      .then(advance(stepTo(0, 1)))
      // On the edge with one crossing left to do: the walk goes on.
      .expect(gen.phase == Walking)
      .then(advance(crossTo([at(1, 1), at(2, 1)], Vertical)))
      // Every row, every column and both crossings: the walk stops at once.
      .expect(gen.phase == ChoosingExit)
      .then(leaveBy({ position: at(2, 1), side: South }))
      .then(placeStation(at(0, 1)))
      .then(finishGround)
      // The only straight cells of this route are its ends and its bridge.
      .expect(routeIceSites(gen) == Set())
      .then(finishGround)
      .then(placeGroundIce(at(0, 0)))
      .then(finishGround)
      // Half of three cells of ground, rounded up.
      .then(placeObstacle(at(2, 0)))
      .then(placeObstacle(at(2, 2)))
      .then(finishGround)
      .then(keepOrReseed)
      .then(finishRails)
      .expect(and {
        isDone,
        routeSolvesThePuzzle,
      })

  /** Both kinds of walk run into a dead end, so the route is an L. */
  run fallbackTest =
    init
      .then(startBridgeWalkAt({ position: at(0, 1), side: North }, at(1, 1)))
      .then(advance(stepTo(0, 0)))
      .then(advance(stepTo(1, 0)))
      .then(advance(crossTo([at(1, 1), at(1, 2)], Horizontal)))
      .then(advance(stepTo(2, 2)))
      .then(advance(stepTo(2, 1)))
      .then(advance(stepTo(2, 0)))
      .then(giveUpWalk)
      // The bridge walk used its only try: the plain walk gets the next one.
      .then(startWalkAt({ position: at(0, 1), side: North }))
      .then(advance(stepTo(0, 0)))
      .then(advance(stepTo(1, 0)))
      .then(advance(stepTo(1, 1)))
      .then(advance(stepTo(1, 2)))
      .then(advance(stepTo(0, 2)))
      .then(giveUpWalk)
      .then(fallBackFrom({ position: at(2, 0), side: West }))
      .expect(and {
        gen.route == [at(2, 0), at(2, 1), at(2, 2), at(1, 2), at(0, 2)],
        gen.bridge == None,
      })
}
