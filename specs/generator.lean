import Quint

/-!
The proofs of generator.qnt, for every size of board and every option:

  quint verify generator.qnt --main=generator --backend=veil --proofs=generator.lean \
    --invariants everyStepIsSound routeIsContinuous routeOnlyMeetsItselfOnTheBridge groundIsWellPlaced \
    onlyTheGroundAskedFor routeCanLeaveTheBoard endpointsOpenOutside bridgeIsCrossedBothWays \
    forcedCellsFollowTheRoute routeSolvesThePuzzle railsAreEnough solutionIsUnique groundHasItsNumber \
    everyLineIsEnoughToStop \
    --temporal terminates

`quint_module` reads the spec itself: when the spec changes, the proofs are checked against the new one. This file
defines nothing: every word of the theorems comes from the spec.

  1. `everyStepIsSound`: each step of the generator keeps what `isSound` asks for in its phase (`sound_step`).
     The route is a walk, from neighbor to neighbor and never twice on a cell but the bridge, crossed straight. The
     invariants on the route, its two ends, the bridge, the grounds and the given cells follow from it.
  2. `routeSolvesThePuzzle`: such a route always wins its board (`route_solved`).
  3. Another route that wins has the same rails on every given cell. It starts at the same entry, so it comes to
     the same cells by the same sides and leaves them by the same sides, up to the exit (`route_unique`).
  4. `railsAreEnough`: the search of `solutionsOf` therefore finds the route, and nothing else (`single_solution`).
  5. `solutionIsUnique`: the generator only stops once a single route wins, and stopping changes no solution
     (`hasASingleSolution_phase`).
  6. `groundHasItsNumber`: a ground gives way to the next one with its number of cells or with no room left
     (`next_number`), and nothing changes it afterwards.
  7. `everyLineIsEnoughToStop`: each step of a walk sees one more line at most, so a walk that has seen them all is
     long enough (`walk_long_enough`), and the step that sees the last one ends on the edge (`last_line_on_edge`).
  8. `terminates`: each step brings the generator closer to the end as `isCloser` counts it (`step_closer`), which
     cannot last forever (`closer_wf`), and until it is done the generator can always take one (`can_go_on`).
-/

quint_module "generator.qnt" (main := generator) (invariants := [everyStepIsSound, routeIsContinuous,
  routeOnlyMeetsItselfOnTheBridge, groundIsWellPlaced, onlyTheGroundAskedFor, routeCanLeaveTheBoard,
  endpointsOpenOutside, bridgeIsCrossedBothWays, forcedCellsFollowTheRoute, routeSolvesThePuzzle, railsAreEnough,
  solutionIsUnique, groundHasItsNumber, everyLineIsEnoughToStop]) (temporalProps := [terminates])
  (declared := false)

end generator

namespace generator

open Quint (Set Map)
open Quint.List (nth length)

section

/-! ## Cells and directions -/

@[grind =] theorem move_row (p : Position) (d : Direction) :
    (move p d).row = match d with | .North => p.row - 1 | .South => p.row + 1 | _ => p.row := by
  cases d <;> rfl

@[grind =] theorem move_column (p : Position) (d : Direction) :
    (move p d).column = match d with | .East => p.column + 1 | .West => p.column - 1 | _ => p.column := by
  cases d <;> rfl

theorem Position.ext' {p q : Position} (h1 : p.row = q.row) (h2 : p.column = q.column) : p = q := by
  cases p; cases q; simp_all

theorem move_inj {p : Position} {d d' : Direction} (h : move p d = move p d') : d = d' := by
  have h1 := congrArg Position.row h
  have h2 := congrArg Position.column h
  simp only [move_row, move_column] at h1 h2
  cases d <;> cases d' <;> simp_all <;> omega

@[simp] theorem opposite_opposite (d : Direction) : opposite (opposite d) = d := by cases d <;> rfl

theorem move_opposite (p : Position) (d : Direction) : move (move p d) (opposite d) = p := by
  apply Position.ext' <;> cases d <;> simp [move_row, move_column, opposite]

theorem move_ne (p : Position) (d : Direction) : move p d ≠ p := by
  intro h
  have h1 := congrArg Position.row h
  have h2 := congrArg Position.column h
  simp only [move_row, move_column] at h1 h2
  cases d <;> simp_all <;> omega

@[simp] theorem directionTo_move (p : Position) (d : Direction) : directionTo p (move p d) = d := by
  unfold directionTo
  cases d <;> simp only [move_row, move_column, decide_eq_true_eq] <;>
    simp [show p.row - 1 < p.row by omega, show p.row < p.row + 1 by omega,
      show ¬ p.row + 1 < p.row by omega, show ¬ p.column < p.column - 1 by omega,
      show p.column < p.column + 1 by omega]

@[simp] theorem directionTo_move' (p : Position) (d : Direction) : directionTo (move p d) p = opposite d := by
  have h := directionTo_move (move p d) (opposite d)
  rwa [move_opposite] at h

theorem axisOf_opposite (d : Direction) : axisOf (opposite d) = axisOf d := by cases d <;> rfl

theorem axis_eq {d d' : Direction} (h : axisOf d = axisOf d') : d' = d ∨ d' = opposite d := by
  cases d <;> cases d' <;> simp_all [axisOf, opposite]

theorem mem_DIRECTIONS (d : Direction) : d ∈ DIRECTIONS := by
  unfold DIRECTIONS; cases d <;> simp

/-! ## Lists of cells -/

@[simp] theorem mem_cellsOf (p : Position) (r : List Position) : p ∈ cellsOf r ↔ p ∈ r := by
  unfold cellsOf
  simp only [Quint.Set.mem_map, Quint.List.mem_indices]
  constructor
  · rintro ⟨i, ⟨h0, h1⟩, rfl⟩
    exact Quint.List.nth_mem h0 h1
  · intro h
    obtain ⟨n, hn, rfl⟩ := List.getElem_of_mem h
    refine ⟨n, ⟨by omega, by simp [length]; omega⟩, ?_⟩
    simp [Quint.List.nth_eq, hn, show ¬ ((n : Int) < 0) by omega]

theorem mem_iff_nth {p : Position} {r : List Position} : p ∈ r ↔ ∃ i, 0 ≤ i ∧ i < length r ∧ nth r i = p := by
  rw [← mem_cellsOf]
  unfold cellsOf
  simp only [Quint.Set.mem_map, Quint.List.mem_indices, and_assoc]

theorem list_ext {r s : List Position} (hl : length r = length s)
    (h : ∀ i, 0 ≤ i → i < length r → nth r i = nth s i) : r = s := by
  apply List.ext_getElem
  · simp [length] at hl; omega
  · intro n h1 h2
    have := h n (by omega) (by simp [length]; omega)
    simpa [Quint.List.nth_eq, h1, h2, show ¬ ((n : Int) < 0) by omega] using this

theorem last_eq (r : List Position) : last r = nth r (length r - 1) := rfl

theorem last_append (r : List Position) (p : Position) : last (r ++ [p]) = p := by
  simp [last_eq]

theorem range_succ {i j : Int} (h : i ≤ j) : Quint.List.range i (j + 1) = Quint.List.range i j ++ [j] := by
  unfold Quint.List.range
  rw [show (j + 1 - i).toNat = (j - i).toNat + 1 by omega, List.range_succ, List.map_append]
  simp; omega

theorem range_self (i : Int) : Quint.List.range i i = [] := by simp [Quint.List.range]

/-! ## What the definitions of the spec say -/

theorem mem_bridgeCells (p : Position) (b : Option Position) : p ∈ bridgeCells b ↔ b = some p := by
  cases b <;> simp [bridgeCells, eq_comm]

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

theorem isInside_iff (p : Position) :
    isInside p th = true ↔ 0 ≤ p.row ∧ p.row < ROWS ∧ 0 ≤ p.column ∧ p.column < COLUMNS := by
  cases th
  show (decide _ && decide _ && decide _ && decide _) = true ↔ _
  simp [and_assoc]

/-- A cell between two cells of the board, in a straight line, is on the board. -/
theorem isInside_between {p : Position} {d : Direction} (h : isInside p th) (h' : isInside (move (move p d) d) th) :
    isInside (move p d) th := by
  rw [isInside_iff] at *
  simp only [move_row, move_column] at *
  cases d <;> simp_all <;> omega

theorem mem_CELLS (p : Position) : p ∈ CELLS th ↔ isInside p th := by
  rw [isInside_iff]
  cases th
  show p ∈ Quint.Set.map _ _ ↔ _
  simp only [Quint.Set.mem_map, Quint.Set.mem_tuples2, Quint.Set.mem_to]
  constructor
  · rintro ⟨⟨r, c⟩, h, rfl⟩
    dsimp only at *; omega
  · intro h
    exact ⟨(p.row, p.column), by dsimp only; omega, rfl⟩

theorem isBoundary_iff (p : Position) : isBoundary p th = true ↔ ∃ d, ¬ isInside (move p d) th := by
  cases th
  show Quint.Set.exists _ _ = true ↔ _
  simp only [Quint.Set.exists_eq_true, Bool.not_eq_true', mem_DIRECTIONS, true_and]
  simp

theorem mem_PORTS (e : Endpoint) :
    e ∈ PORTS th ↔ isInside e.position th ∧ ¬ isInside (move e.position e.side) th := by
  cases th
  show e ∈ Quint.Set.map (Quint.Set.filter _ _) _ ↔ _
  simp only [Quint.Set.mem_map, Quint.Set.mem_filter, Quint.Set.mem_tuples2, mem_CELLS, mem_DIRECTIONS, and_true,
    Bool.not_eq_true']
  constructor
  · rintro ⟨⟨p, d⟩, ⟨h1, h2⟩, rfl⟩
    exact ⟨h1, by simpa using h2⟩
  · rintro ⟨h1, h2⟩
    exact ⟨(e.position, e.side), ⟨h1, by simpa using h2⟩, rfl⟩

theorem mem_portsAt (e : Endpoint) (p : Position) : e ∈ portsAt p th ↔ e ∈ PORTS th ∧ e.position = p := by
  cases th
  show e ∈ Quint.Set.filter _ _ ↔ _
  simp

theorem mem_BRIDGE_SITES (p : Position) :
    p ∈ BRIDGE_SITES th ↔ isInside p th ∧ ∀ d, isInside (move p d) th := by
  cases th
  show p ∈ Quint.Set.filter _ _ ↔ _
  simp only [Quint.Set.mem_filter, mem_CELLS, Bool.not_eq_true', ← Bool.not_eq_true, isBoundary_iff]
  simp

theorem mem_movesFrom (g : Generation) (m : Move) : m ∈ movesFrom g th ↔ ∃ d,
    (g.bridge ≠ some (move (last g.route) d) ∧ isInside (move (last g.route) d) th ∧
        move (last g.route) d ∉ g.route ∧ m = ⟨none, [move (last g.route) d]⟩) ∨
      (g.bridge = some (move (last g.route) d) ∧ axisOf d ∉ g.crossed ∧
        isInside (move (move (last g.route) d) d) th ∧ move (move (last g.route) d) d ∉ g.route ∧
        m = ⟨some (axisOf d), [move (last g.route) d, move (move (last g.route) d) d]⟩) := by
  cases th
  show m ∈ Quint.Set.flatten (Quint.Set.map _ _) ↔ _
  have key : ∀ (f : Direction → Std.ExtTreeSet Move compare),
      (∃ s, (∃ x, f x = s) ∧ m ∈ s) ↔ ∃ d, m ∈ f d := fun f =>
    ⟨fun ⟨_, ⟨d, hd⟩, h⟩ => ⟨d, hd ▸ h⟩, fun ⟨d, h⟩ => ⟨_, ⟨d, rfl⟩, h⟩⟩
  simp only [Quint.Set.mem_flatten, Quint.Set.mem_map, mem_DIRECTIONS, true_and, key]
  refine exists_congr fun d => ?_
  by_cases hb : g.bridge = some (move (last g.route) d)
  · simp only [hb, decide_true, ↓reduceIte, ne_eq, not_true_eq_false, false_and, true_and, false_or]
    split
    · rename_i h
      simp only [Bool.and_eq_true, Bool.not_eq_true', ← Bool.not_eq_true, Quint.Set.mem_eq_true, mem_cellsOf] at h
      simp [h]
    · rename_i h
      simp only [Bool.and_eq_true, Bool.not_eq_true', ← Bool.not_eq_true, Quint.Set.mem_eq_true, mem_cellsOf] at h
      simp only [Quint.Set.mem_ofList, List.not_mem_nil, false_iff]
      rintro ⟨h1, h2, h3, -⟩
      exact h ⟨h1, h2, h3⟩
  · simp only [hb, decide_false, Bool.false_eq_true, ↓reduceIte, ne_eq, not_false_eq_true, true_and, false_and,
      or_false]
    split
    · rename_i h
      simp only [Bool.and_eq_true, Bool.not_eq_true', ← Bool.not_eq_true, Quint.Set.mem_eq_true, mem_cellsOf] at h
      simp [h]
    · rename_i h
      simp only [Bool.and_eq_true, Bool.not_eq_true', ← Bool.not_eq_true, Quint.Set.mem_eq_true, mem_cellsOf] at h
      simp only [Quint.Set.mem_ofList, List.not_mem_nil, false_iff]
      rintro ⟨h1, h2, -⟩
      exact h ⟨h1, h2⟩

end

section

/-! ## Walks -/

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  {th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE}
  {g : Generation} {r : List Position} {c : Std.ExtTreeSet Axis compare} {d : Direction}

/-- What `isAWalk` asks for, one line for each rule. -/
theorem isAWalk_iff : isAWalk g th = true ↔
    0 < length g.route ∧ nth g.route 0 = g.entry.position ∧ (∀ p ∈ g.route, isInside p th) ∧
    (∀ i, 0 ≤ i → i + 1 < length g.route → ∃ d, nth g.route (i + 1) = move (nth g.route i) d) ∧
    (∀ i j, 0 ≤ i → i < j → j < length g.route → nth g.route i = nth g.route j →
      g.bridge = some (nth g.route i) ∧ axisInto g.route i ≠ axisInto g.route j) ∧
    (∀ i, 0 ≤ i → i < length g.route → g.bridge = some (nth g.route i) → 0 < i ∧ i + 1 < length g.route ∧
      directionTo (nth g.route (i - 1)) (nth g.route i) = directionTo (nth g.route i) (nth g.route (i + 1))) ∧
    (∀ a, a ∈ g.crossed ↔ ∃ i, 0 ≤ i ∧ i < length g.route ∧ g.bridge = some (nth g.route i) ∧
      axisInto g.route i = a) := by
  have hne : g.route ≠ [] ↔ 0 < length g.route := by
    cases g.route <;> simp [length]
  have hin : isContinuous g.route th = true ↔ (∀ p ∈ g.route, isInside p th) ∧
      ∀ i, 0 ≤ i → i + 1 < length g.route → ∃ d, nth g.route (i + 1) = move (nth g.route i) d := by
    have hc := mem_CELLS th
    cases th
    show (Quint.Set.subseteq _ _ && Quint.Set.forall _ _) = true ↔ _
    simp only [Bool.and_eq_true, Quint.Set.subseteq_eq_true, Quint.Set.forall_eq_true, Quint.Set.exists_eq_true,
      Quint.Set.mem_to, decide_eq_true_eq, mem_cellsOf, hc, mem_DIRECTIONS, true_and]
    refine and_congr Iff.rfl ⟨fun h i h0 h1 => ?_, fun h i hi => ?_⟩
    · obtain ⟨d, hd⟩ := h (i + 1) (by omega)
      rw [show i + 1 - 1 = i by omega] at hd
      exact ⟨d, hd.symm⟩
    · obtain ⟨d, hd⟩ := h (i - 1) (by omega) (by omega)
      rw [show i - 1 + 1 = i by omega] at hd
      exact ⟨d, hd.symm⟩
  have hon : onlyMeetsItselfOnTheBridge g = true ↔
      (∀ i j, 0 ≤ i → i < j → j < length g.route → nth g.route i = nth g.route j →
        g.bridge = some (nth g.route i) ∧ axisInto g.route i ≠ axisInto g.route j) ∧
      (∀ i, 0 ≤ i → i < length g.route → g.bridge = some (nth g.route i) → 0 < i ∧ i + 1 < length g.route ∧
        directionTo (nth g.route (i - 1)) (nth g.route i) = directionTo (nth g.route i) (nth g.route (i + 1))) ∧
      (∀ a, a ∈ g.crossed ↔ ∃ i, 0 ≤ i ∧ i < length g.route ∧ g.bridge = some (nth g.route i) ∧
        axisInto g.route i = a) := by
    have hset : ∀ s t : Std.ExtTreeSet Axis compare, s = t ↔ ∀ a, a ∈ s ↔ a ∈ t :=
      fun s t => ⟨fun h a => by rw [h], fun h => Std.ExtTreeSet.ext_mem h⟩
    unfold onlyMeetsItselfOnTheBridge crossingsOf
    simp only [Bool.and_eq_true, Quint.Set.forall_eq_true, Quint.Set.mem_tuples2, Quint.List.mem_indices,
      Quint.Set.mem_filter, decide_eq_true_eq, Bool.or_eq_true, Bool.not_eq_true', hset, Quint.Set.mem_map, and_assoc]
    refine and_congr ?_ (and_congr ?_ ?_)
    · constructor
      · intro h i j h0 h1 h2 h3
        have := h (i, j) (by dsimp only; omega)
        simpa [h1, h3] using this
      · rintro h ⟨i, j⟩ hij
        dsimp only at hij ⊢
        by_cases h1 : i < j ∧ nth g.route i = nth g.route j
        · right; exact h i j (by omega) h1.1 (by omega) h1.2
        · left; simpa using h1
    · constructor
      · intro h i h0 h1 h2
        have := h i ⟨h0, h1, h2⟩
        exact ⟨this.1, by omega, this.2.2⟩
      · intro h i hi
        have := h i hi.1 hi.2.1 hi.2.2
        exact ⟨this.1, by omega, this.2.2⟩
    · exact Iff.rfl
  rw [← hne, ← and_assoc (a := ∀ p ∈ g.route, _), ← hin, ← hon]
  cases th
  show (((decide _ && decide _) && _) && _) = true ↔ _
  simp only [Bool.and_eq_true, decide_eq_true_eq, and_assoc]

theorem axisInto_append {s : List Position} {i : Int} (h : i < length r) : axisInto (r ++ s) i = axisInto r i := by
  unfold axisInto
  rw [Quint.List.nth_append_left _ (by omega), Quint.List.nth_append_left _ h]

/-- A walk starts as one cell, inside and off the bridge. -/
theorem walk_start (hi : isInside g.entry.position th) (hb : g.bridge ≠ some g.entry.position) :
    isAWalk (withRoute g [g.entry.position] (Quint.Set.ofList [])) th = true := by
  rw [isAWalk_iff]
  dsimp only [withRoute]
  have hl : length [g.entry.position] = 1 := rfl
  have h0 : nth [g.entry.position] 0 = g.entry.position := rfl
  rw [hl]
  refine ⟨by omega, h0, by simpa using hi, fun i _ _ => by omega, fun i j _ _ _ => by omega, ?_, ?_⟩
  · intro i _ _ h
    obtain rfl : i = 0 := by omega
    exact absurd h hb
  · intro a
    simp only [Quint.Set.mem_ofList, List.not_mem_nil, false_iff]
    rintro ⟨i, _, _, h, _⟩
    obtain rfl : i = 0 := by omega
    exact absurd h hb

theorem walk_last_mem (h : isAWalk (withRoute g r c) th = true) : last r ∈ r := by
  have := (isAWalk_iff.mp h).1
  dsimp only [withRoute] at this
  exact Quint.List.nth_mem (by omega) (by omega)

/-- A step to a free neighbor keeps a walk a walk. -/
theorem walk_plain (h : isAWalk (withRoute g r c) th = true) (hb : g.bridge ≠ some (move (last r) d))
    (hi : isInside (move (last r) d) th) (hv : move (last r) d ∉ r) :
    isAWalk (withRoute g (r ++ [move (last r) d]) c) th = true := by
  rw [isAWalk_iff] at h ⊢
  dsimp only [withRoute] at h ⊢
  obtain ⟨hl, h1, h2, h3, h4, h5, h6⟩ := h
  have hlast : last r = nth r (length r - 1) := rfl
  have hnew : nth (r ++ [move (last r) d]) (length r) = move (last r) d := by simp
  have hold : ∀ i, i < length r → nth (r ++ [move (last r) d]) i = nth r i :=
    fun i hi => Quint.List.nth_append_left _ hi
  have hll : length (r ++ [move (last r) d]) = length r + 1 := by simp
  rw [hll]
  refine ⟨by omega, by rw [hold _ hl, h1], ?_, ?_, ?_, ?_, ?_⟩
  · intro p hp; simp at hp; rcases hp with hp | rfl; exacts [h2 p hp, hi]
  · intro i h0 h7
    rcases Int.lt_or_eq_of_le (show i + 1 ≤ length r by omega) with h | h
    · rw [hold _ h, hold _ (by omega)]; exact h3 i h0 h
    · rw [h, hnew, hold i (by omega), hlast, show length r - 1 = i by omega]; exact ⟨d, rfl⟩
  · intro i j h0 h7 h8 heq
    rcases Int.lt_or_eq_of_le (show j ≤ length r by omega) with h | h
    · rw [hold _ h, hold _ (by omega)] at heq
      rw [hold _ (by omega), axisInto_append h, axisInto_append (by omega)]; exact h4 i j h0 h7 h heq
    · rw [h, hnew, hold i (by omega)] at heq
      exact absurd (heq ▸ Quint.List.nth_mem h0 (by omega)) hv
  · intro i h0 h7 hbi
    rcases Int.lt_or_eq_of_le (show i ≤ length r by omega) with h | h
    · rw [hold _ h] at hbi
      obtain ⟨h8, h9, h10⟩ := h5 i h0 h hbi
      refine ⟨h8, by omega, ?_⟩
      rw [hold _ h, hold _ (by omega), hold _ h9]; exact h10
    · rw [h, hnew] at hbi; exact absurd hbi hb
  · intro a
    rw [h6]
    constructor
    · rintro ⟨i, h0, h7, h8, h9⟩
      exact ⟨i, h0, by omega, by rw [hold _ h7]; exact h8, by rw [axisInto_append h7]; exact h9⟩
    · rintro ⟨i, h0, h7, h8, h9⟩
      rcases Int.lt_or_eq_of_le (show i ≤ length r by omega) with h | h
      · rw [hold _ h] at h8; rw [axisInto_append h] at h9; exact ⟨i, h0, h, h8, h9⟩
      · rw [h, hnew] at h8; exact absurd h8 hb

/-- Crossing the bridge along a new axis keeps a walk a walk. -/
theorem walk_cross (h : isAWalk (withRoute g r c) th = true) (hb : g.bridge = some (move (last r) d))
    (hx : axisOf d ∉ c) (hi : isInside (move (move (last r) d) d) th) (hv : move (move (last r) d) d ∉ r) :
    isAWalk (withRoute g (r ++ [move (last r) d, move (move (last r) d) d])
      (Quint.Set.union c (Quint.Set.ofList [axisOf d]))) th = true := by
  have hmem := walk_last_mem h
  rw [isAWalk_iff] at h ⊢
  dsimp only [withRoute] at h ⊢
  obtain ⟨hl, h1, h2, h3, h4, h5, h6⟩ := h
  have hlast : last r = nth r (length r - 1) := rfl
  have hnew : nth (r ++ [move (last r) d, move (move (last r) d) d]) (length r) = move (last r) d := by simp
  have hnew' : nth (r ++ [move (last r) d, move (move (last r) d) d]) (length r + 1) = move (move (last r) d) d := by
    rw [Quint.List.nth_append_right _ (by omega), show length r + 1 - length r = 1 by omega]; rfl
  have hold : ∀ i, i < length r → nth (r ++ [move (last r) d, move (move (last r) d) d]) i = nth r i :=
    fun i hi => Quint.List.nth_append_left _ hi
  have hll : length (r ++ [move (last r) d, move (move (last r) d) d]) = length r + 2 := by simp
  have hax : axisInto (r ++ [move (last r) d, move (move (last r) d) d]) (length r) = axisOf d := by
    unfold axisInto; rw [hnew, hold _ (by omega), ← hlast, directionTo_move]
  have hne : g.bridge ≠ some (move (move (last r) d) d) := by
    rw [hb]; exact fun h => move_ne _ _ (Option.some.inj h).symm
  rw [hll]
  refine ⟨by omega, by rw [hold _ hl, h1], ?_, ?_, ?_, ?_, ?_⟩
  · intro p hp; simp at hp
    rcases hp with hp | rfl | rfl
    exacts [h2 p hp, isInside_between th (h2 _ hmem) hi, hi]
  · intro i h0 h7
    rcases Int.lt_trichotomy (i + 1) (length r) with h | h | h
    · rw [hold _ h, hold _ (by omega)]; exact h3 i h0 h
    · rw [h, hnew, hold i (by omega), hlast, show length r - 1 = i by omega]; exact ⟨d, rfl⟩
    · obtain rfl : i = length r := by omega
      rw [hnew', hnew]; exact ⟨d, rfl⟩
  · intro i j h0 h7 h8 heq
    rcases Int.lt_trichotomy j (length r) with h | h | h
    · rw [hold _ h, hold _ (by omega)] at heq
      rw [hold _ (by omega), axisInto_append h, axisInto_append (by omega)]; exact h4 i j h0 h7 h heq
    · subst h
      rw [hnew, hold _ h7] at heq
      rw [hold _ h7, hax, axisInto_append h7, heq]
      refine ⟨hb, fun he => hx ?_⟩
      rw [← he]
      exact (h6 _).mpr ⟨i, h0, h7, by rw [heq]; exact hb, rfl⟩
    · obtain rfl : j = length r + 1 := by omega
      rw [hnew'] at heq
      rcases Int.lt_or_eq_of_le (show i ≤ length r by omega) with h' | h'
      · rw [hold _ h'] at heq
        exact absurd (heq ▸ Quint.List.nth_mem h0 h') hv
      · rw [h', hnew] at heq; exact absurd heq.symm (move_ne _ _)
  · intro i h0 h7 hbi
    rcases Int.lt_trichotomy i (length r) with h | h | h
    · rw [hold _ h] at hbi
      obtain ⟨h8, h9, h10⟩ := h5 i h0 h hbi
      refine ⟨h8, by omega, ?_⟩
      rw [hold _ h, hold _ (by omega), hold _ h9]; exact h10
    · subst h
      refine ⟨by omega, by omega, ?_⟩
      rw [hnew, hnew', hold _ (by omega), ← hlast, directionTo_move, directionTo_move]
    · obtain rfl : i = length r + 1 := by omega
      rw [hnew'] at hbi; exact absurd hbi hne
  · intro a
    rw [Quint.Set.mem_union, h6]
    constructor
    · rintro (⟨i, h0, h7, h8, h9⟩ | h)
      · exact ⟨i, h0, by omega, by rw [hold _ h7]; exact h8, by rw [axisInto_append h7]; exact h9⟩
      · simp only [Quint.Set.mem_ofList, List.mem_singleton] at h
        exact ⟨length r, by omega, by omega, by rw [hnew]; exact hb, by rw [hax, h]⟩
    · rintro ⟨i, h0, h7, h8, h9⟩
      rcases Int.lt_trichotomy i (length r) with h | h | h
      · rw [hold _ h] at h8; rw [axisInto_append h] at h9; exact Or.inl ⟨i, h0, h, h8, h9⟩
      · subst h; rw [hax] at h9; right; simp [h9]
      · obtain rfl : i = length r + 1 := by omega
        rw [hnew'] at h8; exact absurd h8 hne

theorem eq_nil_or_append {α : Type} (l : List α) : l = [] ∨ ∃ k a, l = k ++ [a] := by
  rcases List.eq_nil_or_concat l with h | ⟨k, a, h⟩
  · exact Or.inl h
  · exact Or.inr ⟨k, a, by simpa using h⟩

/-- A walk is a single cell, or a shorter walk and one move. -/
theorem walk_undo (h : isAWalk (withRoute g r c) th = true) :
    (r = [g.entry.position] ∧ c = Quint.Set.ofList []) ∨
    (∃ r' d, r = r' ++ [move (last r') d] ∧ isAWalk (withRoute g r' c) th = true ∧
      g.bridge ≠ some (move (last r') d) ∧ isInside (move (last r') d) th ∧ move (last r') d ∉ r') ∨
    (∃ r' c' d, r = r' ++ [move (last r') d, move (move (last r') d) d] ∧
      c = Quint.Set.union c' (Quint.Set.ofList [axisOf d]) ∧ isAWalk (withRoute g r' c') th = true ∧
      g.bridge = some (move (last r') d) ∧ axisOf d ∉ c' ∧ isInside (move (move (last r') d) d) th ∧
      move (move (last r') d) d ∉ r') := by
  have h' := h
  rw [isAWalk_iff] at h
  dsimp only [withRoute] at h
  obtain ⟨hl, h1, h2, h3, h4, h5, h6⟩ := h
  rcases eq_nil_or_append r with rfl | ⟨l, p, rfl⟩
  · simp [length] at hl
  have hll : length (l ++ [p]) = length l + 1 := by simp
  have hp : nth (l ++ [p]) (length l) = p := by simp
  have hold : ∀ i, i < length l → nth (l ++ [p]) i = nth l i := fun i hi => Quint.List.nth_append_left _ hi
  rw [hll] at h3 h4 h5 h6
  have hl0 : 0 ≤ length l := Int.natCast_nonneg _
  have hbp : g.bridge ≠ some p := fun hb => by
    have := h5 (length l) (by omega) (by omega) (by rw [hp]; exact hb)
    omega
  rcases eq_nil_or_append l with rfl | ⟨k, q, rfl⟩
  · left
    have hp0 : p = g.entry.position := h1
    refine ⟨by rw [hp0]; rfl, Std.ExtTreeSet.ext_mem fun a => ?_⟩
    rw [h6]
    simp only [Quint.Set.mem_ofList, List.not_mem_nil, iff_false]
    rintro ⟨i, h0, h7, h8, -⟩
    have := h5 i h0 h7 h8
    have : length ([] : List Position) = 0 := rfl
    omega
  right
  have hlk : length (k ++ [q]) = length k + 1 := by simp
  have hk0 : 0 ≤ length k := Int.natCast_nonneg _
  have hq : nth (k ++ [q]) (length k) = q := by simp
  have hlq : last (k ++ [q]) = q := last_append _ _
  have hpv : ∀ i, 0 ≤ i → i < length (k ++ [q]) → nth (k ++ [q]) i ≠ p := by
    intro i h0 h7 he
    have := (h4 i _ h0 h7 (by omega) (by rw [hp, hold _ h7]; exact he)).1
    rw [hold _ h7, he] at this
    exact hbp this
  have hpv' : p ∉ k ++ [q] := by
    intro hm
    obtain ⟨i, h0, h7, h8⟩ := mem_iff_nth.mp hm
    exact hpv i h0 h7 h8
  obtain ⟨d, hd⟩ := h3 (length k) (by omega) (by omega)
  rw [← hlk, hp, hold _ (by omega), hq] at hd
  by_cases hbq : g.bridge = some q
  · right
    obtain ⟨h7, h8, h9⟩ := h5 (length k) (by omega) (by omega) (by rw [hold _ (by omega), hq]; exact hbq)
    have hold' : ∀ i, i < length k → nth ((k ++ [q]) ++ [p]) i = nth k i := fun i hi => by
      rw [hold _ (by omega)]; exact Quint.List.nth_append_left _ hi
    have hqq : nth ((k ++ [q]) ++ [p]) (length k) = q := by rw [hold _ (by omega), hq]
    obtain ⟨d', hd'⟩ := h3 (length k - 1) (by omega) (by omega)
    rw [show length k - 1 + 1 = length k by omega, hqq, hold' _ (by omega)] at hd'
    change q = move (last k) d' at hd'
    have hdd : d' = d := by
      rw [← hlk, hp, hqq, hold' _ (by omega)] at h9
      change directionTo (last k) q = _ at h9
      rw [hd, directionTo_move, hd', directionTo_move] at h9
      exact h9
    subst hdd
    have hax : axisInto ((k ++ [q]) ++ [p]) (length k) = axisOf d' := by
      unfold axisInto
      rw [hqq, hold' _ (by omega)]
      change axisOf (directionTo (last k) q) = _
      rw [hd', directionTo_move]
    have hcut : ∀ i, i < length k → axisInto ((k ++ [q]) ++ [p]) i = axisInto k i := fun i hi => by
      rw [axisInto_append (by omega), axisInto_append hi]
    have hmem : axisOf d' ∈ c := (h6 _).mpr ⟨length k, by omega, by omega, by rw [hqq]; exact hbq, hax⟩
    refine ⟨k, Quint.Set.exclude c (Quint.Set.ofList [axisOf d']), d', ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩
    · rw [← hd', ← hd]; simp
    · apply Std.ExtTreeSet.ext_mem
      intro a
      simp only [Quint.Set.mem_union, Quint.Set.mem_exclude, Quint.Set.mem_ofList, List.mem_singleton]
      by_cases ha : a = axisOf d'
      · subst ha; simp [hmem]
      · simp [ha]
    · rw [isAWalk_iff]
      dsimp only [withRoute]
      refine ⟨by omega, by rw [← hold' _ (by omega)]; exact h1, fun p' hp' => h2 p' (by simp [hp']), ?_, ?_, ?_, ?_⟩
      · intro i h10 h11
        have := h3 i h10 (by omega)
        rwa [hold' _ h11, hold' _ (by omega)] at this
      · intro i j h10 h11 h12 h13
        have := h4 i j h10 h11 (by omega) (by rw [hold' _ h12, hold' _ (by omega)]; exact h13)
        rwa [hold' _ (by omega), hcut _ h12, hcut _ (by omega)] at this
      · intro i h10 h11 h12
        obtain ⟨h13, h14, h15⟩ := h5 i h10 (by omega) (by rw [hold' _ h11]; exact h12)
        have hik : i + 1 < length k := by
          refine Classical.byContradiction fun hn => ?_
          obtain rfl : i = length k - 1 := by omega
          have e : last k = q := Option.some.inj (h12.symm.trans hbq)
          rw [e] at hd'
          exact move_ne _ _ hd'.symm
        refine ⟨h13, hik, ?_⟩
        rwa [hold' _ h11, hold' _ (by omega), hold' _ hik] at h15
      · intro a
        simp only [Quint.Set.mem_exclude, Quint.Set.mem_ofList, List.mem_singleton, h6]
        constructor
        · rintro ⟨⟨i, h10, h11, h12, h13⟩, h14⟩
          rcases Int.lt_trichotomy i (length k) with h15 | h15 | h15
          · exact ⟨i, h10, h15, by rw [← hold' _ h15]; exact h12, by rw [← hcut _ h15]; exact h13⟩
          · rw [h15, hax] at h13; exact absurd h13.symm h14
          · rw [show i = length (k ++ [q]) by omega, hp] at h12; exact absurd h12 hbp
        · rintro ⟨i, h10, h11, h12, h13⟩
          refine ⟨⟨i, h10, by omega, by rw [hold' _ h11]; exact h12, by rw [hcut _ h11]; exact h13⟩, ?_⟩
          have := (h4 i (length k) h10 h11 (by omega) (by
            rw [hold' _ h11, hqq]; exact Option.some.inj (h12.symm.trans hbq))).2
          rwa [hcut _ h11, hax, h13] at this
    · rw [← hd']; exact hbq
    · simp
    · rw [← hd', ← hd]; exact h2 p (by simp)
    · rw [← hd', ← hd]; exact fun hm => hpv' (by simp [hm])
  · left
    refine ⟨k ++ [q], d, by rw [hlq, hd], ?_, by rw [hlq, ← hd]; exact hbp, by rw [hlq, ← hd]; exact h2 p (by simp),
      by rw [hlq, ← hd]; exact hpv'⟩
    rw [isAWalk_iff]
    dsimp only [withRoute]
    refine ⟨by omega, by rw [← hold _ (by omega)]; exact h1, fun p' hp' => h2 p' (List.mem_append_left _ hp'), ?_, ?_, ?_, ?_⟩
    · intro i h10 h11
      have := h3 i h10 (by omega)
      rwa [hold _ h11, hold _ (by omega)] at this
    · intro i j h10 h11 h12 h13
      have := h4 i j h10 h11 (by omega) (by rw [hold _ h12, hold _ (by omega)]; exact h13)
      rwa [hold _ (by omega), axisInto_append h12, axisInto_append (by omega)] at this
    · intro i h10 h11 h12
      obtain ⟨h13, h14, h15⟩ := h5 i h10 (by omega) (by rw [hold _ h11]; exact h12)
      have hik : i + 1 < length (k ++ [q]) := by
        refine Classical.byContradiction fun hn => ?_
        rw [show i = length k by omega, hq] at h12
        exact hbq h12
      refine ⟨h13, hik, ?_⟩
      rwa [hold _ h11, hold _ (by omega), hold _ hik] at h15
    · intro a
      rw [h6]
      constructor
      · rintro ⟨i, h10, h11, h12, h13⟩
        rcases Int.lt_or_eq_of_le (show i ≤ length (k ++ [q]) by omega) with h15 | h15
        · exact ⟨i, h10, h15, by rw [← hold _ h15]; exact h12, by rw [← axisInto_append h15]; exact h13⟩
        · rw [h15, hp] at h12; exact absurd h12 hbp
      · rintro ⟨i, h10, h11, h12, h13⟩
        exact ⟨i, h10, by omega, by rw [hold _ h11]; exact h12, by rw [axisInto_append h11]; exact h13⟩

/-- What holds for a single cell and is kept by every move holds for every walk. -/
theorem walk_induction {motive : ∀ r c, isAWalk (withRoute g r c) th = true → Prop}
    (start : ∀ h, motive [g.entry.position] (Quint.Set.ofList []) h)
    (plain : ∀ r c d hw, g.bridge ≠ some (move (last r) d) → isInside (move (last r) d) th = true →
      move (last r) d ∉ r → motive r c hw → ∀ h, motive (r ++ [move (last r) d]) c h)
    (cross : ∀ r c d hw, g.bridge = some (move (last r) d) → axisOf d ∉ c →
      isInside (move (move (last r) d) d) th = true → move (move (last r) d) d ∉ r → motive r c hw →
      ∀ h, motive (r ++ [move (last r) d, move (move (last r) d) d]) (Quint.Set.union c (Quint.Set.ofList [axisOf d])) h)
    {r c} (h : isAWalk (withRoute g r c) th = true) : motive r c h := by
  suffices H : ∀ n (r : List Position) c, r.length ≤ n → ∀ h : isAWalk (withRoute g r c) th = true, motive r c h from
    H r.length r c (Nat.le_refl _) h
  intro n
  induction n with
  | zero =>
    intro r c hn h
    have := (isAWalk_iff.mp h).1
    simp [withRoute, length] at this
    omega
  | succ n ih =>
    intro r c hn h
    rcases walk_undo h with ⟨rfl, rfl⟩ | ⟨r', d, rfl, h1, h2, h3, h4⟩ | ⟨r', c', d, rfl, rfl, h1, h2, h3, h4, h5⟩
    · exact start h
    · exact plain r' c d h1 h2 h3 h4 (ih r' c (by simp at hn; omega) h1) h
    · exact cross r' c' d h1 h2 h3 h4 h5 (ih r' c' (by simp at hn; omega) h1) h

/-- A cell is met once at most, but the bridge, met once for each axis. -/
theorem walk_count (he : g.bridge ≠ some g.entry.position) (h : isAWalk (withRoute g r c) th = true) :
    (∀ p, g.bridge ≠ some p → r.count p ≤ 1) ∧ (∀ p, g.bridge = some p → (r.count p : Int) = Quint.Set.size c) := by
  induction h using walk_induction with
  | start _ =>
    constructor
    · intro p _; exact List.count_le_length
    · intro p hp
      have : ¬ g.entry.position = p := fun h => he (by rw [h, hp])
      simp [this, Quint.Set.size_ofList]
  | plain r c d _ hb hi hv ih _ =>
    constructor
    · intro p hp
      rw [List.count_append, List.count_singleton]
      by_cases h : move (last r) d = p
      · subst h; simp [List.count_eq_zero_of_not_mem hv]
      · simpa [h] using ih.1 p hp
    · intro p hp
      rw [List.count_append, List.count_singleton]
      have : ¬ move (last r) d = p := fun h => hb (by rw [hp, h])
      simpa [this] using ih.2 p hp
  | cross r c d _ hb hx hi hv ih _ =>
    constructor
    · intro p hp
      have : ¬ move (last r) d = p := fun h => hp (by rw [hb, h])
      rw [List.count_append, List.count_cons, List.count_singleton]
      by_cases h : move (move (last r) d) d = p
      · subst h; simp [List.count_eq_zero_of_not_mem hv, this]
      · simpa [h, this] using ih.1 p hp
    · intro p hp
      have h1 : move (last r) d = p := Option.some.inj (hb.symm.trans hp)
      have h2 : ¬ move (move (last r) d) d = p := fun h => move_ne _ d (h.trans h1.symm)
      rw [List.count_append, List.count_cons, List.count_singleton]
      have h3 : Quint.Set.size (Quint.Set.union c (Quint.Set.ofList [axisOf d])) = Quint.Set.size c + 1 := by
        have : Quint.Set.union c (Quint.Set.ofList [axisOf d]) = Quint.Set.insert (axisOf d) c := by
          apply Std.ExtTreeSet.ext_mem; intro a; simp [or_comm]
        rw [this, Quint.Set.size_eq, Quint.Set.insert, Std.ExtTreeSet.size_insert]
        simp [hx, Quint.Set.size_eq]
      rw [h3]
      have := ih.2 p hp
      rw [h1] at h2 ⊢; simp [h2]; omega

end

section

/-! ## Routes and their track -/

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  {th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE}

/-! ### What a walk says of each cell -/

variable {g : Generation} {r s : List Position} {c c' : Std.ExtTreeSet Axis compare}

theorem walk_pos (h : isAWalk (withRoute g r c) th = true) : 0 < length r := (isAWalk_iff.mp h).1

theorem walk_first (h : isAWalk (withRoute g r c) th = true) : nth r 0 = g.entry.position := (isAWalk_iff.mp h).2.1

theorem walk_inside (h : isAWalk (withRoute g r c) th = true) : ∀ p ∈ r, isInside p th := (isAWalk_iff.mp h).2.2.1

theorem walk_next (h : isAWalk (withRoute g r c) th = true) :
    ∀ i, 0 ≤ i → i + 1 < length r → ∃ d, nth r (i + 1) = move (nth r i) d := (isAWalk_iff.mp h).2.2.2.1

theorem walk_once (h : isAWalk (withRoute g r c) th = true) :
    ∀ i j, 0 ≤ i → i < j → j < length r → nth r i = nth r j → g.bridge = some (nth r i) :=
  fun i j h0 h1 h2 h3 => ((isAWalk_iff.mp h).2.2.2.2.1 i j h0 h1 h2 h3).1

theorem axisInto_eq {i : Int} {d : Direction} (h : nth r i = move (nth r (i - 1)) d) : axisInto r i = axisOf d := by
  unfold axisInto; rw [h, directionTo_move]

theorem walk_straight (h : isAWalk (withRoute g r c) th = true) : ∀ i, 0 ≤ i → i < length r → g.bridge = some (nth r i) →
    0 < i ∧ i + 1 < length r ∧ ∃ d, nth r i = move (nth r (i - 1)) d ∧ nth r (i + 1) = move (nth r i) d ∧ axisOf d ∈ c := by
  intro i h0 h1 hb
  obtain ⟨h2, h3, h4⟩ := (isAWalk_iff.mp h).2.2.2.2.2.1 i h0 h1 hb
  obtain ⟨d, hd⟩ := walk_next h (i - 1) (by omega) (by omega)
  obtain ⟨d', hd'⟩ := walk_next h i h0 h3
  rw [show i - 1 + 1 = i by omega] at hd
  dsimp only [withRoute] at h3 h4
  have e : d = d' := by rwa [hd', directionTo_move, hd, directionTo_move] at h4
  subst e
  exact ⟨h2, h3, d, hd, hd', ((isAWalk_iff.mp h).2.2.2.2.2.2 _).mpr ⟨i, h0, h1, hb, axisInto_eq hd⟩⟩

theorem walk_axes (h : isAWalk (withRoute g r c) th = true) : ∀ i j d d', 0 < i → i < j → j < length r →
    g.bridge = some (nth r i) → g.bridge = some (nth r j) →
    nth r i = move (nth r (i - 1)) d → nth r j = move (nth r (j - 1)) d' → axisOf d ≠ axisOf d' := by
  intro i j d d' h0 h1 h2 hi hj hd hd'
  rw [← axisInto_eq hd, ← axisInto_eq hd']
  exact ((isAWalk_iff.mp h).2.2.2.2.1 i j (by omega) h1 h2 (Option.some.inj (hi.symm.trans hj))).2

/-- Every axis the bridge was crossed along was, at some index. -/
theorem walk_axis_met (h : isAWalk (withRoute g r c) th = true) : ∀ a ∈ c, ∃ i d, 0 < i ∧ i + 1 < length r ∧
    g.bridge = some (nth r i) ∧ nth r i = move (nth r (i - 1)) d ∧ axisOf d = a := by
  intro a ha
  obtain ⟨i, h0, h1, h2, h3⟩ := ((isAWalk_iff.mp h).2.2.2.2.2.2 a).mp ha
  obtain ⟨h4, h5, d, h6, -⟩ := walk_straight h i h0 h1 h2
  exact ⟨i, d, h4, h5, h2, h6, (axisInto_eq h6).symm.trans h3⟩

theorem mem_keys_track (r : List Position) (en ex : Endpoint) (p : Position) :
    p ∈ Quint.Map.keys (trackAlong r en ex) ↔ p ∈ r := by
  unfold trackAlong; simp

theorem mem_track {r : List Position} {en ex : Endpoint} {p : Position} (hp : p ∈ r) (d : Direction) :
    d ∈ Quint.Map.get (trackAlong r en ex) p ↔
      ∃ i, 0 ≤ i ∧ i < length r ∧ nth r i = p ∧ (d = sideBefore r en i ∨ d = sideAfter r ex i) := by
  unfold trackAlong
  rw [Quint.Map.get_mapBy _ ((mem_cellsOf p r).mpr hp)]
  simp only [Quint.Set.mem_flatten, Quint.Set.mem_map, Quint.Set.mem_filter, Quint.List.mem_indices, decide_eq_true_eq]
  constructor
  · rintro ⟨s, ⟨i, ⟨⟨h0, h1⟩, h2⟩, rfl⟩, hd⟩
    simp only [Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false] at hd
    exact ⟨i, h0, h1, h2, hd⟩
  · rintro ⟨i, h0, h1, h2, hd⟩
    refine ⟨_, ⟨i, ⟨⟨h0, h1⟩, h2⟩, rfl⟩, ?_⟩
    simp only [Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]
    exact hd

/-! ### What a finished walk says of its two ends -/

theorem startsWell_iff {g : Generation} : startsWell g th = true ↔
    g.entry ∈ PORTS th ∧ (∀ p, g.bridge = some p → p ∈ BRIDGE_SITES th ∧ WANTS_BRIDGE th = true) ∧ isAWalk g th = true := by
  have e : startsWell g th = (Quint.Set.mem g.entry (PORTS th) && (!decide (g.bridge ≠ none) || WANTS_BRIDGE th) &&
      Quint.Set.subseteq (bridgeCells g.bridge) (BRIDGE_SITES th) && isAWalk g th) := by cases th; rfl
  rw [e]
  simp only [Bool.and_eq_true, Quint.Set.mem_eq_true, Quint.Set.subseteq_eq_true, mem_bridgeCells, and_assoc]
  refine and_congr Iff.rfl ?_
  rw [← and_assoc]
  refine and_congr ?_ Iff.rfl
  cases g.bridge <;> simp [and_comm]

theorem joinsTheEnds_iff {g : Generation} : joinsTheEnds g th = true ↔
    startsWell g th = true ∧ 2 ≤ length g.route ∧ g.exit ∈ portsAt (last g.route) th := by
  have e : joinsTheEnds g th = (startsWell g th && decide (length g.route ≥ 2) &&
      Quint.Set.mem g.exit (portsAt (last g.route) th)) := by cases th; rfl
  rw [e]
  simp only [Bool.and_eq_true, Quint.Set.mem_eq_true, decide_eq_true_eq, and_assoc, ge_iff_le]

theorem route_walk (h : joinsTheEnds (withRoute g r c) th = true) : isAWalk (withRoute g r c) th = true :=
  (startsWell_iff.mp (joinsTheEnds_iff.mp h).1).2.2

theorem route_entry (h : joinsTheEnds (withRoute g r c) th = true) : g.entry ∈ PORTS th :=
  (startsWell_iff.mp (joinsTheEnds_iff.mp h).1).1

theorem route_bridge (h : joinsTheEnds (withRoute g r c) th = true) : 
    ∀ p, g.bridge = some p → p ∈ BRIDGE_SITES th ∧ WANTS_BRIDGE th = true :=
  (startsWell_iff.mp (joinsTheEnds_iff.mp h).1).2.1

theorem route_two (h : joinsTheEnds (withRoute g r c) th = true) : 2 ≤ length r := (joinsTheEnds_iff.mp h).2.1

theorem route_exit (h : joinsTheEnds (withRoute g r c) th = true) : g.exit ∈ portsAt (last r) th :=
  (joinsTheEnds_iff.mp h).2.2

theorem route_en_in (h : joinsTheEnds (withRoute g r c) th = true) : isInside g.entry.position th := ((mem_PORTS th _).mp (route_entry h)).1

theorem route_en_out (h : joinsTheEnds (withRoute g r c) th = true) : ¬ isInside (move g.entry.position g.entry.side) th := ((mem_PORTS th _).mp (route_entry h)).2

theorem route_ex_out (h : joinsTheEnds (withRoute g r c) th = true) : ¬ isInside (move g.exit.position g.exit.side) th :=
  ((mem_PORTS th _).mp ((mem_portsAt th _ _).mp (route_exit h)).1).2

theorem route_ex_last (h : joinsTheEnds (withRoute g r c) th = true) : g.exit.position = last r := ((mem_portsAt th _ _).mp (route_exit h)).2

theorem route_bridge_in (h : joinsTheEnds (withRoute g r c) th = true) : ∀ p, g.bridge = some p → ∀ d, isInside (move p d) th :=
  fun p hp => ((mem_BRIDGE_SITES th p).mp (route_bridge h p hp).1).2

theorem route_entry_ne (h : joinsTheEnds (withRoute g r c) th = true) : g.bridge ≠ some g.entry.position :=
  fun hb => route_en_out h (route_bridge_in h _ hb _)

theorem route_first (h : joinsTheEnds (withRoute g r c) th = true) : nth r 0 = g.entry.position := walk_first (route_walk h)

theorem route_inside (h : joinsTheEnds (withRoute g r c) th = true) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r) : isInside (nth r i) th :=
  walk_inside (route_walk h) _ (Quint.List.nth_mem h0 h1)

theorem route_next_move (h : joinsTheEnds (withRoute g r c) th = true) {i : Int} (h0 : 0 ≤ i) (h1 : i + 1 < length r) :
    nth r (i + 1) = move (nth r i) (sideAfter r g.exit i) := by
  obtain ⟨d, hd⟩ := walk_next (route_walk h) i h0 h1
  unfold sideAfter
  rw [ite_eq_right (by rw [decide_eq_true_eq]; omega), hd, directionTo_move]

theorem route_prev_move (h : joinsTheEnds (withRoute g r c) th = true) {i : Int} (h0 : 0 < i) (h1 : i < length r) :
    nth r (i - 1) = move (nth r i) (sideBefore r g.entry i) := by
  obtain ⟨d, hd⟩ := walk_next (route_walk h) (i - 1) (by omega) (by omega)
  rw [show i - 1 + 1 = i by omega] at hd
  unfold sideBefore
  rw [ite_eq_right (by rw [decide_eq_true_eq]; omega), hd, directionTo_move', move_opposite]

theorem route_prev_next (h : joinsTheEnds (withRoute g r c) th = true) {i : Int} (h0 : 0 ≤ i) (h1 : i + 1 < length r) :
    sideBefore r g.entry (i + 1) = opposite (sideAfter r g.exit i) := by
  have := route_next_move h h0 h1
  unfold sideBefore
  rw [ite_eq_right (by rw [decide_eq_true_eq]; omega), show i + 1 - 1 = i by omega, this, directionTo_move']

theorem route_prev_out (h : joinsTheEnds (withRoute g r c) th = true) : ¬ isInside (move (nth r 0) (sideBefore r g.entry 0)) th := by
  rw [(route_first h)]; simpa [sideBefore] using (route_en_out h)

theorem route_next_out (h : joinsTheEnds (withRoute g r c) th = true) : ¬ isInside (move (nth r (length r - 1)) (sideAfter r g.exit (length r - 1))) th := by
  have : nth r (length r - 1) = g.exit.position := (route_ex_last h).symm
  rw [this]; simpa [sideAfter] using (route_ex_out h)

/-- A route never ends where it starts. -/
theorem route_ends_ne (h : joinsTheEnds (withRoute g r c) th = true) : g.entry.position ≠ g.exit.position := by
  intro e
  have h2 := route_two h
  have := walk_once (route_walk h) 0 (length r - 1) (by omega) (by omega) (by omega)
    (by rw [route_first h, e, route_ex_last h]; rfl)
  rw [route_first h] at this
  exact route_entry_ne h this

/-- The bridge is crossed straight. -/
theorem route_bridge_straight (h : joinsTheEnds (withRoute g r c) th = true) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r)
    (hb : g.bridge = some (nth r i)) : 0 < i ∧ i + 1 < length r ∧ sideAfter r g.exit i = opposite (sideBefore r g.entry i) := by
  obtain ⟨h2, h3, d, h4, h5, -⟩ := walk_straight (route_walk h) i h0 h1 hb
  refine ⟨h2, h3, ?_⟩
  have e1 : sideAfter r g.exit i = d := move_inj ((route_next_move h h0 h3).symm.trans h5)
  have e2 : sideBefore r g.entry i = opposite d := by
    apply move_inj (p := nth r i)
    rw [← route_prev_move h h2 h1]
    conv => rhs; rw [h4]
    rw [move_opposite]
  rw [e1, e2, opposite_opposite]

/-- Elsewhere the route comes and leaves by two different sides. -/
theorem route_sides_ne (h : joinsTheEnds (withRoute g r c) th = true) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r)
    (hb : g.bridge ≠ some (nth r i)) : sideBefore r g.entry i ≠ sideAfter r g.exit i := by
  intro heq
  have h2 := (route_two h)
  by_cases hi : i = 0
  · subst hi
    apply (route_prev_out h)
    rw [heq, ← route_next_move h (by omega) (by omega)]
    exact route_inside h (by omega) (by omega)
  · by_cases hl : i = length r - 1
    · subst hl
      apply (route_next_out h)
      rw [← heq, ← route_prev_move h (by omega) (by omega)]
      exact route_inside h (by omega) (by omega)
    · have e : nth r (i - 1) = nth r (i + 1) := by
        rw [route_prev_move h (by omega) h1, (route_next_move h) h0 (by omega), heq]
      have hb1 := walk_once (route_walk h) (i - 1) (i + 1) (by omega) (by omega) (by omega) e
      obtain ⟨h3, h4, d, h5, h6, -⟩ := walk_straight (route_walk h) (i - 1) (by omega) (by omega) hb1
      obtain ⟨h7, h8, d', h9, h10, -⟩ := walk_straight (route_walk h) (i + 1) (by omega) (by omega) (e ▸ hb1)
      apply walk_axes (route_walk h) (i - 1) (i + 1) d d' h3 (by omega) (by omega) hb1 (e ▸ hb1) h5 h9
      rw [show i - 1 + 1 = i by omega] at h6
      rw [show i + 1 - 1 = i by omega, ← e] at h9
      have : d' = opposite d := by
        apply move_inj (p := nth r i)
        rw [← h9]; conv => rhs; rw [h6]
        rw [move_opposite]
      rw [this, axisOf_opposite]

/-- The track of a rail: its two sides. -/
theorem route_track_rail (h : joinsTheEnds (withRoute g r c) th = true) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r)
    (hb : g.bridge ≠ some (nth r i)) :
    Quint.Map.get (trackAlong r g.entry g.exit) (nth r i) = Quint.Set.ofList [sideBefore r g.entry i, sideAfter r g.exit i] := by
  apply Std.ExtTreeSet.ext_mem
  intro d
  rw [mem_track (Quint.List.nth_mem h0 h1)]
  simp only [Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]
  constructor
  · rintro ⟨j, h2, h3, h4, hd⟩
    have : j = i := by
      rcases Int.lt_trichotomy j i with h' | h' | h'
      · exact absurd (walk_once (route_walk h) j i h2 h' h1 h4) (h4 ▸ hb)
      · exact h'
      · exact absurd (walk_once (route_walk h) i j h0 h' h3 h4.symm) hb
    exact this ▸ hd
  · intro hd; exact ⟨i, h0, h1, rfl, hd⟩

/-- The track of the bridge once it is crossed both ways: its four sides. -/
theorem route_track_bridge (h : joinsTheEnds (withRoute g r c) th = true) (hc : ∀ a, a ∈ c) {p : Position} (hb : g.bridge = some p) :
    p ∈ r ∧ Quint.Map.get (trackAlong r g.entry g.exit) p = DIRECTIONS := by
  have key : ∀ d, ∃ i, 0 ≤ i ∧ i < length r ∧ nth r i = p ∧ (d = sideBefore r g.entry i ∨ d = sideAfter r g.exit i) := by
    intro d
    obtain ⟨i, d', h0, h1, h2, h3, h4⟩ := walk_axis_met (route_walk h) _ (hc (axisOf d))
    have hp : nth r i = p := Option.some.inj (h2.symm.trans hb)
    refine ⟨i, by omega, by omega, hp, ?_⟩
    have e1 : sideBefore r g.entry i = opposite d' := by
      apply move_inj (p := nth r i)
      rw [← route_prev_move h h0 (by omega)]
      conv => rhs; rw [h3]
      rw [move_opposite]
    have e2 := (route_bridge_straight h (by omega) (by omega) h2).2.2
    rw [e1, opposite_opposite] at e2
    rw [e1, e2]
    rcases axis_eq h4 with h | h
    · exact Or.inr h
    · exact Or.inl h
  have hp : p ∈ r := by
    obtain ⟨i, h0, h1, h2, -⟩ := key .North
    exact h2 ▸ Quint.List.nth_mem h0 h1
  refine ⟨hp, Std.ExtTreeSet.ext_mem fun d => ?_⟩
  rw [mem_track hp]
  exact ⟨fun _ => mem_DIRECTIONS d, fun _ => key d⟩

/-- Two routes that come to the same cell by the same side leave it by the same side, when the track of
the cell is given. -/
theorem route_same_side (hr : joinsTheEnds (withRoute g r c) th = true) (hs : joinsTheEnds (withRoute g s c') th = true)
    (ht : ∀ p ∈ r, g.bridge ≠ some p → Quint.Map.get (trackAlong s g.entry g.exit) p = Quint.Map.get (trackAlong r g.entry g.exit) p)
    {i : Int} (h0 : 0 ≤ i) (h1 : i < length r) (h2 : i < length s) (hc : nth s i = nth r i)
    (hp : sideBefore s g.entry i = sideBefore r g.entry i) : sideAfter s g.exit i = sideAfter r g.exit i := by
  by_cases hb : g.bridge = some (nth r i)
  · rw [(route_bridge_straight hr h0 h1 hb).2.2, (route_bridge_straight hs h0 h2 (hc ▸ hb)).2.2, hp]
  · have e := ht _ (Quint.List.nth_mem h0 h1) hb
    rw [route_track_rail hr h0 h1 hb, ← hc, (route_track_rail hs) h0 h2 (hc ▸ hb)] at e
    have : sideAfter s g.exit i ∈ (Quint.Set.ofList [sideBefore r g.entry i, sideAfter r g.exit i] : Std.ExtTreeSet Direction compare) := by
      rw [← e]; simp
    simp only [Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false] at this
    exact this.resolve_left fun h => route_sides_ne hs h0 h2 (hc ▸ hb) (hp.trans h.symm)

/-- A route that has the track of `r` on every cell of `r` but the bridge is `r`. -/
theorem route_unique (hr : joinsTheEnds (withRoute g r c) th = true) (hs : joinsTheEnds (withRoute g s c') th = true)
    (ht : ∀ p ∈ r, g.bridge ≠ some p → Quint.Map.get (trackAlong s g.entry g.exit) p = Quint.Map.get (trackAlong r g.entry g.exit) p) :
    s = r := by
  have h2r := (route_two hr)
  have h2s := (route_two hs)
  have key : ∀ k : Nat, (k : Int) < length r →
      (k : Int) < length s ∧ nth s k = nth r k ∧ sideBefore s g.entry k = sideBefore r g.entry k := by
    intro k
    induction k with
    | zero => intro _; exact ⟨by simp; omega, by simp [(route_first hr), (route_first hs)], by simp [sideBefore]⟩
    | succ k ih =>
      intro hk
      push_cast at hk ⊢
      obtain ⟨h1, h2, h3⟩ := ih (by omega)
      have hn := route_same_side hr hs ht (by omega) (by omega) h1 h2 h3
      have hlt : (k : Int) + 1 < length s := by
        refine Classical.byContradiction fun h => (route_next_out hs) ?_
        rw [show length s - 1 = (k : Int) by omega, hn, h2, ← route_next_move hr (by omega) hk]
        exact route_inside hr (by omega) hk
      refine ⟨hlt, ?_, ?_⟩
      · rw [route_next_move hs (by omega) hlt, (route_next_move hr) (by omega) hk, h2, hn]
      · rw [route_prev_next hs (by omega) hlt, (route_prev_next hr) (by omega) hk, hn]
  have hk (i : Int) (h0 : 0 ≤ i) (h1 : i < length r) :
      i < length s ∧ nth s i = nth r i ∧ sideBefore s g.entry i = sideBefore r g.entry i := by
    have := key i.toNat (by omega)
    rwa [show ((i.toNat : Nat) : Int) = i by omega] at this
  obtain ⟨h1, h2, h3⟩ := hk (length r - 1) (by omega) (by omega)
  have hl : length s = length r := by
    refine Classical.byContradiction fun h => (route_next_out hr) ?_
    rw [← route_same_side hr hs ht (by omega) (by omega) h1 h2 h3, ← h2, ← route_next_move hs (by omega) (by omega)]
    exact route_inside hs (by omega) (by omega)
  exact list_ext hl fun i h0 h1 => (hk i h0 (by omega)).2.1

/-- A route has one cell for each of its steps, and one step more for a bridge crossed both ways. -/
theorem route_size_cells (h : joinsTheEnds (withRoute g r c) th = true) (hc : g.bridge ≠ none → c = Quint.Set.ofList [Axis.Vertical, Axis.Horizontal]) :
    Quint.Set.size (cellsOf r) + Quint.Set.size (bridgeCells g.bridge) = length r := by
  obtain ⟨h1, h2⟩ := walk_count (route_entry_ne h) (route_walk h)
  generalize g.bridge = b0 at h1 h2 hc ⊢
  cases b0 with
  | none =>
    have hn : r.Nodup := List.nodup_iff_count.mpr fun p => h1 p (by simp)
    have : cellsOf r = Quint.Set.ofList r := Std.ExtTreeSet.ext_mem fun p => by simp
    rw [this, Quint.Set.size_ofList hn]
    simp [bridgeCells, Quint.Set.size_ofList, length]
  | some p =>
    have hp : (r.count p : Int) = 2 := by
      rw [h2 p rfl, hc (by simp), Quint.Set.size_ofList (by simp)]; rfl
    have hm : p ∈ r := List.count_pos_iff.mp (by omega)
    have hn : (r.erase p).Nodup := List.nodup_iff_count.mpr fun q => by
      by_cases hq : q = p
      · subst hq; rw [List.count_erase_self]; omega
      · rw [List.count_erase_of_ne hq]
        exact h1 q (fun h => hq (Option.some.inj h).symm)
    have : cellsOf r = Quint.Set.ofList (r.erase p) := Std.ExtTreeSet.ext_mem fun q => by
      simp only [mem_cellsOf, Quint.Set.mem_ofList]
      by_cases hq : q = p
      · subst hq
        exact ⟨fun _ => List.count_pos_iff.mp (by rw [List.count_erase_self]; omega), fun _ => hm⟩
      · exact (List.mem_erase_of_ne hq).symm
    rw [this, Quint.Set.size_ofList hn, List.length_erase_of_mem hm]
    have := List.length_pos_of_mem hm
    simp [bridgeCells, Quint.Set.size_ofList, length]; omega

/-! ## The ride of the train -/

theorem getOnlyElement_ofList (d : Direction) :
    Quint.Set.getOnlyElement (Quint.Set.ofList [d] : Std.ExtTreeSet Direction compare) = d := by
  cases d <;> rfl

theorem other_side {a d : Direction} (h : a ≠ d) :
    Quint.Set.getOnlyElement (Quint.Set.exclude (Quint.Set.ofList [a, d] : Std.ExtTreeSet Direction compare)
      (Quint.Set.ofList [a])) = d := by
  have : Quint.Set.exclude (Quint.Set.ofList [a, d] : Std.ExtTreeSet Direction compare) (Quint.Set.ofList [a]) =
      Quint.Set.ofList [d] := by
    apply Std.ExtTreeSet.ext_mem
    intro x
    simp only [Quint.Set.mem_exclude, Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]
    constructor
    · rintro ⟨h1 | h1, h2⟩
      · exact absurd h1 h2
      · exact h1
    · rintro rfl; exact ⟨Or.inr rfl, fun h' => h h'.symm⟩
  rw [this, getOnlyElement_ofList]

variable (th)

theorem rideFor_zero (pz : Puzzle) (track : Std.ExtTreeMap Position (Std.ExtTreeSet Direction compare) compare) :
    rideFor pz track 0 th = ⟨pz.entry, false, 0⟩ := by
  cases th; rfl

theorem rideFor_succ (pz : Puzzle) (track : Std.ExtTreeMap Position (Std.ExtTreeSet Direction compare) compare) (k : Nat) :
    rideFor pz track ((k : Int) + 1) th = rideOn pz track (rideFor pz track k th) th := by
  cases th
  show Quint.List.foldl (Quint.List.range 0 ((k : Int) + 1)) _ _ = _
  rw [range_succ (by omega), Quint.List.foldl_append]
  rfl

theorem rideOn_out {pz : Puzzle} {track : Std.ExtTreeMap Position (Std.ExtTreeSet Direction compare) compare}
    {t : Train} (h : t.isOut = true) : rideOn pz track t th = t := by
  cases th; exact ite_eq_left h

theorem rideOn_inside {pz : Puzzle} {track : Std.ExtTreeMap Position (Std.ExtTreeSet Direction compare) compare}
    {t : Train} (h : t.isOut = false) (hi : isInside (move t.at.position (sideOut pz track t.at)) th) :
    rideOn pz track t th = ⟨⟨move t.at.position (sideOut pz track t.at), opposite (sideOut pz track t.at)⟩,
      false, t.passes + 1⟩ := by
  cases th
  show (if t.isOut = true then t else if _ then _ else _) = _
  rw [ite_eq_right (by simp [h]), ite_eq_left hi, ← h]

theorem rideOn_exit {pz : Puzzle} {track : Std.ExtTreeMap Position (Std.ExtTreeSet Direction compare) compare}
    {t : Train} (h : t.isOut = false) (hi : ¬ isInside (move t.at.position (sideOut pz track t.at)) th) :
    rideOn pz track t th = ⟨⟨t.at.position, sideOut pz track t.at⟩, true, t.passes + 1⟩ := by
  cases th
  show (if t.isOut = true then t else if _ then _ else _) = _
  rw [ite_eq_right (by simp [h]), ite_eq_right hi]

/-- The train that leaves by the entry follows the route and goes out by the exit. -/
theorem route_ride (h : joinsTheEnds (withRoute g r c) th = true) {pz : Puzzle} (hen : pz.entry = g.entry)
    (hb : pz.bridges = bridgeCells g.bridge) (hl : length r ≤ 2 * ROWS * COLUMNS) :
    ride pz (trackAlong r g.entry g.exit) th = ⟨g.exit, true, length r⟩ := by
  have h2 := (route_two h)
  have hside : ∀ i, 0 ≤ i → i < length r →
      sideOut pz (trackAlong r g.entry g.exit) ⟨nth r i, sideBefore r g.entry i⟩ = sideAfter r g.exit i := by
    intro i h0 h1
    unfold sideOut
    rw [hb]
    by_cases hbi : g.bridge = some (nth r i)
    · rw [ite_eq_left ((Quint.Set.mem_eq_true _ _).mpr ((mem_bridgeCells _ _).mpr hbi)), (route_bridge_straight h h0 h1 hbi).2.2]
    · rw [ite_eq_right (fun hm => hbi ((mem_bridgeCells _ _).mp ((Quint.Set.mem_eq_true _ _).mp hm))),
        (route_track_rail h) h0 h1 hbi, other_side (route_sides_ne h h0 h1 hbi)]
  have hin : ∀ k : Nat, (k : Int) < length r →
      rideFor pz (trackAlong r g.entry g.exit) k th = ⟨⟨nth r k, sideBefore r g.entry k⟩, false, k⟩ := by
    intro k
    induction k with
    | zero => intro _; rw [Int.natCast_zero, rideFor_zero]; simp [(route_first h), sideBefore, hen]
    | succ k ih =>
      intro hk
      push_cast at hk ⊢
      have hs := hside k (by omega) (by omega)
      have hm := route_next_move h (i := k) (by omega) hk
      rw [rideFor_succ, ih (by omega), rideOn_inside th rfl]
      · dsimp only
        rw [hs, ← hm, (route_prev_next h) (by omega) hk]
      · dsimp only
        rw [hs, ← hm]
        exact route_inside h (by omega) hk
  have hout : ∀ k : Nat, rideFor pz (trackAlong r g.entry g.exit) (length r + k) th = ⟨g.exit, true, length r⟩ := by
    intro k
    induction k with
    | zero =>
      obtain ⟨n, hn⟩ : ∃ n : Nat, length r = (n : Int) + 1 := ⟨(length r - 1).toNat, by omega⟩
      have hs := hside n (by omega) (by omega)
      rw [Int.natCast_zero, Int.add_zero, hn, rideFor_succ, hin n (by omega), rideOn_exit th rfl]
      · dsimp only
        rw [hs]
        have hx : nth r n = g.exit.position := by rw [(route_ex_last h), last_eq, hn, Int.add_sub_cancel]
        rw [hx]
        simp [sideAfter, hn]
      · dsimp only
        rw [hs, show (n : Int) = length r - 1 by omega]
        exact (route_next_out h)
    | succ k ih =>
      obtain ⟨n, hn⟩ : ∃ n : Nat, length r + k = (n : Int) := ⟨(length r + k).toNat, by omega⟩
      push_cast
      rw [hn] at ih
      rw [← Int.add_assoc, hn, rideFor_succ, ih, rideOn_out th rfl]
  have := hout (2 * ROWS * COLUMNS - length r).toNat
  rw [show length r + ((2 * ROWS * COLUMNS - length r).toNat : Int) = 2 * ROWS * COLUMNS by omega] at this
  rw [← this]
  cases th; rfl

end

section

/-! ## The lines a walk has seen -/

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  {th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE}

theorem visitsEveryLine_iff {r : List Position} : visitsEveryLine r th = true ↔
    (∀ k, 0 ≤ k → k < ROWS → ∃ p ∈ r, p.row = k) ∧ (∀ k, 0 ≤ k → k < COLUMNS → ∃ p ∈ r, p.column = k) := by
  cases th
  show (_ && _) = true ↔ _
  simp only [Bool.and_eq_true, Quint.Set.forall_eq_true, Quint.Set.exists_eq_true, Quint.Set.mem_to, mem_cellsOf,
    decide_eq_true_eq]
  exact and_congr ⟨fun h k h0 h1 => h k ⟨h0, by omega⟩, fun h k hk => h k hk.1 (by omega)⟩
    ⟨fun h k h0 h1 => h k ⟨h0, by omega⟩, fun h k hk => h k hk.1 (by omega)⟩

/-- The rows seen so far are all those from one to another, and so are the columns. A step to a neighbor keeps it so,
and sees one more line at most. -/
theorem lines_step {r : List Position} {q : Position} {d : Direction} (hl : last r ∈ r) (hq : q = move (last r) d)
    (h : ∃ a b c e, (∀ k, (∃ p ∈ r, p.row = k) ↔ a ≤ k ∧ k ≤ b) ∧ (∀ k, (∃ p ∈ r, p.column = k) ↔ c ≤ k ∧ k ≤ e) ∧
      b - a + (e - c) + 1 ≤ length r) :
    ∃ a b c e, (∀ k, (∃ p ∈ r ++ [q], p.row = k) ↔ a ≤ k ∧ k ≤ b) ∧
      (∀ k, (∃ p ∈ r ++ [q], p.column = k) ↔ c ≤ k ∧ k ≤ e) ∧ b - a + (e - c) + 1 ≤ length (r ++ [q]) := by
  obtain ⟨a, b, c, e, h1, h2, h3⟩ := h
  have hr := (h1 _).mp ⟨_, hl, rfl⟩
  have hc := (h2 _).mp ⟨_, hl, rfl⟩
  have hnew : ∀ (f : Position → Int) k, (∃ p ∈ r ++ [q], f p = k) ↔ (∃ p ∈ r, f p = k) ∨ f q = k := by
    intro f k
    constructor
    · rintro ⟨p, hp, h⟩
      rcases List.mem_append.mp hp with hp | hp
      · exact Or.inl ⟨p, hp, h⟩
      · rw [List.mem_singleton] at hp; exact Or.inr (hp ▸ h)
    · rintro (⟨p, hp, h⟩ | h)
      · exact ⟨p, List.mem_append_left _ hp, h⟩
      · exact ⟨q, by simp, h⟩
  have hlen : length (r ++ [q]) = length r + 1 := by simp
  have hrow := congrArg Position.row hq
  have hcol := congrArg Position.column hq
  simp only [move_row, move_column] at hrow hcol
  refine ⟨min a q.row, max b q.row, min c q.column, max e q.column, fun k => ?_, fun k => ?_, ?_⟩
  · rw [hnew, h1]; cases d <;> simp only at hrow hcol <;> omega
  · rw [hnew, h2]; cases d <;> simp only at hrow hcol <;> omega
  · rw [hlen]; cases d <;> simp only at hrow hcol <;> omega

theorem walk_lines {g : Generation} {r : List Position} {c : Std.ExtTreeSet Axis compare}
    (h : isAWalk (withRoute g r c) th = true) :
    ∃ a b c e, (∀ k, (∃ p ∈ r, p.row = k) ↔ a ≤ k ∧ k ≤ b) ∧ (∀ k, (∃ p ∈ r, p.column = k) ↔ c ≤ k ∧ k ≤ e) ∧
      b - a + (e - c) + 1 ≤ length r := by
  induction h using walk_induction with
  | start _ =>
    refine ⟨g.entry.position.row, g.entry.position.row, g.entry.position.column, g.entry.position.column,
      fun k => ?_, fun k => ?_, by simp⟩ <;> simp <;> omega
  | plain r c d hw _ _ _ ih _ => exact lines_step (walk_last_mem hw) rfl ih
  | cross r c d hw _ _ _ _ ih _ =>
    have h1 := lines_step (walk_last_mem hw) rfl ih (d := d)
    have h2 := lines_step (q := move (move (last r) d) d) (d := d) (by rw [last_append]; simp) (by rw [last_append]) h1
    rwa [List.append_assoc] at h2

theorem MIN_ROUTE_LENGTH_le (h2 : 2 ≤ ROWS * COLUMNS) (hR : 0 < ROWS) (hC : 0 < COLUMNS) :
    MIN_ROUTE_LENGTH th ≤ ROWS + COLUMNS - 1 := by
  have e : MIN_ROUTE_LENGTH th = if decide ((if decide (Quint.Int.div (ROWS + COLUMNS + 1) 2 > 3) = true then
      Quint.Int.div (ROWS + COLUMNS + 1) 2 else 3) < ROWS * COLUMNS) = true then
      (if decide (Quint.Int.div (ROWS + COLUMNS + 1) 2 > 3) = true then Quint.Int.div (ROWS + COLUMNS + 1) 2 else 3)
      else ROWS * COLUMNS := by cases th; rfl
  have hd : Quint.Int.div (ROWS + COLUMNS + 1) 2 = (ROWS + COLUMNS + 1) / 2 := by
    unfold Quint.Int.div; rw [Int.tdiv_eq_ediv_of_nonneg (by omega)]
  rw [e, hd]
  simp only [decide_eq_true_eq]
  by_cases h4 : 4 ≤ ROWS + COLUMNS
  · split <;> split <;> omega
  · have h3 : (ROWS = 1 ∧ COLUMNS = 1) ∨ (ROWS = 1 ∧ COLUMNS = 2) ∨ (ROWS = 2 ∧ COLUMNS = 1) := by omega
    rcases h3 with ⟨e1, e2⟩ | ⟨e1, e2⟩ | ⟨e1, e2⟩ <;> rw [e1, e2] at h2 ⊢ <;> simp at h2 ⊢

/-- A walk that has seen every line is long enough to stop. -/
theorem walk_long_enough {g : Generation} {r : List Position} {c : Std.ExtTreeSet Axis compare}
    (h2 : 2 ≤ ROWS * COLUMNS) (h : isAWalk (withRoute g r c) th = true) (hv : visitsEveryLine r th = true) :
    MIN_ROUTE_LENGTH th ≤ length r := by
  have hi := (isInside_iff th _).mp (walk_inside h _ (walk_last_mem h))
  have hm := MIN_ROUTE_LENGTH_le (th := th) h2 (by omega) (by omega)
  obtain ⟨a, b, c, e, h3, h4, h5⟩ := walk_lines h
  obtain ⟨h6, h7⟩ := visitsEveryLine_iff.mp hv
  have h8 := (h3 _).mp (h6 0 (by omega) (by omega))
  have h9 := (h3 _).mp (h6 (ROWS - 1) (by omega) (by omega))
  have h10 := (h4 _).mp (h7 0 (by omega) (by omega))
  have h11 := (h4 _).mp (h7 (COLUMNS - 1) (by omega) (by omega))
  omega

/-- The step that sees the last line missing ends on the edge. -/
theorem last_line_on_edge {g : Generation} {r : List Position} {c : Std.ExtTreeSet Axis compare} {d : Direction}
    (h : isAWalk (withRoute g r c) th = true) (hn : ¬ visitsEveryLine r th = true)
    (hv : visitsEveryLine (r ++ [move (last r) d]) th = true) : isBoundary (move (last r) d) th = true := by
  obtain ⟨a, b, c, e, h3, h4, -⟩ := walk_lines h
  have hl := walk_last_mem h
  have hr := (h3 _).mp ⟨_, hl, rfl⟩
  have hc := (h4 _).mp ⟨_, hl, rfl⟩
  have hrow := move_row (last r) d
  have hcol := move_column (last r) d
  generalize move (last r) d = q at hv hrow hcol ⊢
  obtain ⟨h6, h7⟩ := visitsEveryLine_iff.mp hv
  have hnew : ∀ (f : Position → Int) k, (∃ p ∈ r ++ [q], f p = k) → (∃ p ∈ r, f p = k) ∨ f q = k := by
    rintro f k ⟨p, hp, h⟩
    rcases List.mem_append.mp hp with hp | hp
    · exact Or.inl ⟨p, hp, h⟩
    · rw [List.mem_singleton] at hp; exact Or.inr (hp ▸ h)
  have rows : ∀ k, 0 ≤ k → k < ROWS → (a ≤ k ∧ k ≤ b) ∨ q.row = k := fun k h0 h1 =>
    (hnew Position.row k (h6 k h0 h1)).imp_left (h3 k).mp
  have columns : ∀ k, 0 ≤ k → k < COLUMNS → (c ≤ k ∧ k ≤ e) ∨ q.column = k := fun k h0 h1 =>
    (hnew Position.column k (h7 k h0 h1)).imp_left (h4 k).mp
  rw [isBoundary_iff]
  refine Classical.byContradiction fun hin => hn (visitsEveryLine_iff.mpr ⟨fun k h0 h1 => ?_, fun k h0 h1 => ?_⟩)
  all_goals
    have hin : ∀ d, isInside (move q d) th = true := fun d => Classical.byContradiction fun hd => hin ⟨d, hd⟩
    have n1 := (isInside_iff th _).mp (hin .North)
    have n2 := (isInside_iff th _).mp (hin .South)
    have n3 := (isInside_iff th _).mp (hin .East)
    have n4 := (isInside_iff th _).mp (hin .West)
    simp only [move_row, move_column] at n1 n2 n3 n4
  · refine (h3 k).mpr ((rows k h0 h1).elim id fun hk => ?_)
    have r1 := rows (k - 1) (by omega) (by omega)
    have r2 := rows (k + 1) (by omega) (by omega)
    omega
  · refine (h4 k).mpr ((columns k h0 h1).elim id fun hk => ?_)
    have r1 := columns (k - 1) (by omega) (by omega)
    have r2 := columns (k + 1) (by omega) (by omega)
    omega

/-- One cell is not every line of the board. -/
theorem one_cell (h2 : 2 ≤ ROWS * COLUMNS) {p : Position} (hp : isInside p th) : ¬ visitsEveryLine [p] th = true := by
  rw [isInside_iff] at hp
  intro hv
  obtain ⟨h6, h7⟩ := visitsEveryLine_iff.mp hv
  simp only [List.mem_singleton, exists_eq_left] at h6 h7
  have e1 : ROWS = 1 := by
    have := h6 0 (by omega) (by omega)
    refine Classical.byContradiction fun hn => ?_
    have := h6 1 (by omega) (by omega)
    omega
  have e2 : COLUMNS = 1 := by
    have := h7 0 (by omega) (by omega)
    refine Classical.byContradiction fun hn => ?_
    have := h7 1 (by omega) (by omega)
    omega
  rw [e1, e2] at h2
  omega

end

section

/-! ## The route wins the board -/

theorem hasCrossedBothWays_iff (g : Generation) : hasCrossedBothWays g = true ↔
    (g.bridge ≠ none → g.crossed = Quint.Set.ofList [Axis.Vertical, Axis.Horizontal]) := by
  unfold hasCrossedBothWays
  by_cases h : g.bridge = none <;> simp [h]

theorem same_line {p : Position} {d d' : Direction} (hne : d ≠ d')
    (h : (move p d).row = (move p d').row ∨ (move p d).column = (move p d').column) : axisOf d = axisOf d' := by
  simp only [move_row, move_column] at h
  cases d <;> cases d' <;> simp_all [axisOf] <;> omega

theorem bridge_size (b : Option Position) : 0 ≤ Quint.Set.size (bridgeCells b) ∧ Quint.Set.size (bridgeCells b) ≤ 1 := by
  cases b <;> simp [bridgeCells, Quint.Set.size_ofList]

/-- No more cells than the board has. -/
theorem cells_le {R C : Int} {s : Std.ExtTreeSet Position compare}
    (h : ∀ p ∈ s, 0 ≤ p.row ∧ p.row < R ∧ 0 ≤ p.column ∧ p.column < C) (hR : 0 < R) (hC : 0 < C) :
    Quint.Set.size s ≤ R * C := by
  have hinj : ∀ p ∈ s, ∀ q ∈ s, p.row * C + p.column = q.row * C + q.column → p = q := by
    intro p hp q hq e
    obtain ⟨a1, a2, a3, a4⟩ := h p hp
    obtain ⟨b1, b2, b3, b4⟩ := h q hq
    have e1 : p.row = q.row := by
      have h1 : (p.row * C + p.column) / C = p.row := by
        rw [Int.add_comm, Int.add_mul_ediv_right _ _ (by omega), Int.ediv_eq_zero_of_lt a3 a4]; omega
      have h2 : (q.row * C + q.column) / C = q.row := by
        rw [Int.add_comm, Int.add_mul_ediv_right _ _ (by omega), Int.ediv_eq_zero_of_lt b3 b4]; omega
      rw [← h1, e, h2]
    exact Position.ext' e1 (by rw [e1] at e; omega)
  have hbd : ∀ p ∈ s, 0 ≤ p.row * C + p.column ∧ p.row * C + p.column < R * C := by
    intro p hp
    obtain ⟨a1, a2, a3, a4⟩ := h p hp
    have h1 : 0 ≤ p.row * C := Int.mul_nonneg a1 (by omega)
    have h2 : (p.row + 1) * C ≤ R * C := Int.mul_le_mul_of_nonneg_right (by omega) (by omega)
    rw [Int.add_mul] at h2
    omega
  have hn : 0 ≤ R * C := Int.mul_nonneg (by omega) (by omega)
  let l := (Quint.Set.toList s).map (fun p => (p.row * C + p.column).toNat)
  have hl : l.Nodup := by
    refine List.pairwise_map.mpr ?_
    have hd : (Quint.Set.toList s).Nodup := by
      have := Std.ExtTreeSet.distinct_toList (t := s)
      refine List.Pairwise.imp ?_ this
      intro a b hab he
      exact hab (by rw [he]; exact Std.ReflCmp.compare_self)
    refine List.Pairwise.imp_of_mem ?_ hd
    intro p q hp hq hne he
    rw [Quint.Set.mem_toList] at hp hq
    have h1 := hbd p hp
    have h2 := hbd q hq
    exact hne (hinj p hp q hq (by omega))
  have hsub : l.length ≤ (List.range (R * C).toNat).length := by
    apply List.Subperm.length_le
    apply List.subperm_of_subset hl
    intro x hx
    obtain ⟨p, hp, rfl⟩ := List.mem_map.mp hx
    rw [Quint.Set.mem_toList] at hp
    have h1 := hbd p hp
    simp; omega
  have hs : l.length = Quint.Set.size s := by
    simp [l, Quint.Set.size_eq, Quint.Set.toList]
  simp at hsub
  omega

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

/-- What `isSolved` asks for, one line for each rule. -/
theorem isSolved_iff (pz : Puzzle) (track : Std.ExtTreeMap Position (Std.ExtTreeSet Direction compare) compare) :
    isSolved pz track th = true ↔
      (∀ p ∈ Quint.Map.keys track, (p ∈ pz.bridges → Quint.Map.get track p = DIRECTIONS) ∧
        (p ∉ pz.bridges → Quint.Set.size (Quint.Map.get track p) = 2)) ∧
      (∀ p ∈ Quint.Map.keys track, p ∈ pz.ice →
        Quint.Set.size (Quint.Set.map (Quint.Map.get track p) fun side => axisOf side) = 1) ∧
      (∀ p ∈ Quint.Map.keys track, ∀ d ∈ Quint.Map.get track p,
        (isInside (move p d) th →
          move p d ∈ Quint.Map.keys track ∧ opposite d ∈ Quint.Map.get track (move p d)) ∧
        (¬ isInside (move p d) th → (⟨p, d⟩ : Endpoint) = pz.entry ∨ (⟨p, d⟩ : Endpoint) = pz.exit)) ∧
      (∀ e : Endpoint, e = pz.entry ∨ e = pz.exit →
        e.position ∈ Quint.Map.keys track ∧ e.side ∈ Quint.Map.get track e.position) ∧
      (∀ f ∈ pz.forcedCells, f.position ∈ Quint.Map.keys track ∧ Quint.Map.get track f.position = f.connections) ∧
      (∀ p ∈ Quint.Map.keys track, p ∉ pz.obstacles) ∧
      (∀ p ∈ pz.stations, p ∈ Quint.Map.keys track ∧ p ∉ pz.bridges) ∧
      ride pz track th = ⟨pz.exit, true, Quint.Set.size (Quint.Map.keys track) + Quint.Set.size pz.bridges⟩ := by
  cases th
  show (((((((_ && _) && _) && _) && _) && _) && _) && _) = true ↔ _
  simp only [Bool.and_eq_true, Quint.Set.forall_eq_true, decide_eq_true_eq, Quint.Set.mem_intersect,
    Quint.Set.subseteq_eq_true, Quint.Set.mem_exclude, Quint.Set.mem_eq_true, Quint.Set.mem_ofList, List.mem_cons,
    List.not_mem_nil, or_false, and_assoc]
  refine and_congr (forall_congr' fun p => forall_congr' fun _ => ?_) (and_congr ?_ (and_congr
    (forall_congr' fun p => forall_congr' fun _ => forall_congr' fun d => forall_congr' fun _ => ?_)
    (and_congr Iff.rfl (and_congr Iff.rfl (and_congr ?_ (and_congr Iff.rfl Iff.rfl))))))
  · by_cases h : p ∈ pz.bridges <;> simp [h]
  · exact ⟨fun h p h1 h2 => h p ⟨h1, h2⟩, fun h p hp => h p hp.1 hp.2⟩
  · split <;> rename_i h <;> simp [h]
  · constructor
    · intro h p h1 h2
      have : p ∈ Quint.Set.intersect (Quint.Map.keys track) pz.obstacles := by simp [h1, h2]
      rw [h] at this
      simp at this
    · intro h
      apply Std.ExtTreeSet.ext_mem
      intro p
      simp only [Quint.Set.mem_intersect, Quint.Set.mem_ofList, List.not_mem_nil, iff_false]
      exact fun hp => h p hp.1 hp.2

/-- What `isWellPlaced` asks for, one line for each ground. -/
theorem isWellPlaced_iff (g : Generation) : isWellPlaced g th = true ↔
    (∀ p ∈ g.stations, p ∈ g.route ∧ p ≠ g.entry.position ∧ p ≠ g.exit.position ∧ g.bridge ≠ some p ∧ p ∉ g.routeIce) ∧
    (∀ p ∈ g.routeIce, p ∈ g.route ∧ p ≠ g.entry.position ∧ p ≠ g.exit.position ∧ g.bridge ≠ some p ∧
      runsStraightAt g.route p = true) ∧
    (∀ p ∈ g.groundIce, isInside p th ∧ p ∉ g.route ∧ g.bridge ≠ some p ∧ p ∉ g.obstacles) ∧
    (∀ p ∈ g.obstacles, isInside p th ∧ p ∉ g.route ∧ g.bridge ≠ some p) ∧
    (∀ p, g.bridge = some p → p ∈ BRIDGE_SITES th) := by
  have hdis : ∀ s t : Std.ExtTreeSet Position compare,
      Quint.Set.intersect s t = Quint.Set.ofList [] ↔ ∀ p ∈ s, p ∉ t := by
    intro s t
    constructor
    · intro h p h1 h2
      have : p ∈ Quint.Set.intersect s t := by simp [h1, h2]
      rw [h] at this; simp at this
    · intro h
      apply Std.ExtTreeSet.ext_mem
      intro p
      simp only [Quint.Set.mem_intersect, Quint.Set.mem_ofList, List.not_mem_nil, iff_false]
      exact fun hp => h p hp.1 hp.2
  have hpairs : ∀ a b c d e : Std.ExtTreeSet Position compare,
      (Quint.Set.forall (Quint.Set.tuples2 (Quint.List.indices [a, b, c, d, e]) (Quint.List.indices [a, b, c, d, e]))
        fun ij => decide (ij.fst = ij.snd) || decide (Quint.Set.intersect (nth [a, b, c, d, e] ij.fst)
          (nth [a, b, c, d, e] ij.snd) = Quint.Set.ofList [])) = true ↔
      (∀ p ∈ a, p ∉ b ∧ p ∉ c ∧ p ∉ d ∧ p ∉ e) ∧ (∀ p ∈ b, p ∉ c ∧ p ∉ d ∧ p ∉ e) ∧
        (∀ p ∈ c, p ∉ d ∧ p ∉ e) ∧ (∀ p ∈ d, p ∉ e) := by
    intro a b c d e
    simp only [Quint.Set.forall_eq_true, Quint.Set.mem_tuples2, Quint.List.mem_indices, Bool.or_eq_true,
      decide_eq_true_eq, hdis]
    have hl : length [a, b, c, d, e] = 5 := rfl
    rw [hl]
    constructor
    · intro h
      have k : ∀ i j : Int, 0 ≤ i → i < j → j < 5 → ∀ p ∈ nth [a, b, c, d, e] i, p ∉ nth [a, b, c, d, e] j :=
        fun i j h0 h1 h2 => (h (i, j) (by dsimp only; omega)).resolve_left (by dsimp only; omega)
      exact ⟨fun p hp => ⟨k 0 1 (by omega) (by omega) (by omega) p hp, k 0 2 (by omega) (by omega) (by omega) p hp,
          k 0 3 (by omega) (by omega) (by omega) p hp, k 0 4 (by omega) (by omega) (by omega) p hp⟩,
        fun p hp => ⟨k 1 2 (by omega) (by omega) (by omega) p hp, k 1 3 (by omega) (by omega) (by omega) p hp,
          k 1 4 (by omega) (by omega) (by omega) p hp⟩,
        fun p hp => ⟨k 2 3 (by omega) (by omega) (by omega) p hp, k 2 4 (by omega) (by omega) (by omega) p hp⟩,
        k 3 4 (by omega) (by omega) (by omega)⟩
    · rintro ⟨h1, h2, h3, h4⟩ ⟨i, j⟩ hij
      dsimp only at hij ⊢
      have k : ∀ i j : Int, 0 ≤ i → i < j → j < 5 → ∀ p ∈ nth [a, b, c, d, e] i, p ∉ nth [a, b, c, d, e] j := by
        intro i j h5 h6 h7 p hp
        obtain rfl | rfl | rfl | rfl : i = 0 ∨ i = 1 ∨ i = 2 ∨ i = 3 := by omega
        · have := h1 p hp
          obtain rfl | rfl | rfl | rfl : j = 1 ∨ j = 2 ∨ j = 3 ∨ j = 4 := by omega
          exacts [this.1, this.2.1, this.2.2.1, this.2.2.2]
        · have := h2 p hp
          obtain rfl | rfl | rfl : j = 2 ∨ j = 3 ∨ j = 4 := by omega
          exacts [this.1, this.2.1, this.2.2]
        · have := h3 p hp
          obtain rfl | rfl : j = 3 ∨ j = 4 := by omega
          exacts [this.1, this.2]
        · obtain rfl : j = 4 := by omega
          exact h4 p hp
      rcases Int.lt_trichotomy i j with h | h | h
      · exact Or.inr (k i j (by omega) h (by omega))
      · exact Or.inl h
      · exact Or.inr fun p hp hp' => k j i (by omega) h (by omega) p hp' hp
  have e : isWellPlaced g th = ((((Quint.Set.forall
      (Quint.Set.tuples2 (Quint.List.indices [g.stations, g.routeIce, g.groundIce, g.obstacles, bridgeCells g.bridge])
        (Quint.List.indices [g.stations, g.routeIce, g.groundIce, g.obstacles, bridgeCells g.bridge]))
        fun ij => decide (ij.fst = ij.snd) || decide (Quint.Set.intersect
          (nth [g.stations, g.routeIce, g.groundIce, g.obstacles, bridgeCells g.bridge] ij.fst)
          (nth [g.stations, g.routeIce, g.groundIce, g.obstacles, bridgeCells g.bridge] ij.snd) = Quint.Set.ofList [])) &&
      Quint.Set.subseteq (Quint.Set.union g.stations g.routeIce)
        (Quint.Set.exclude (cellsOf g.route) (Quint.Set.ofList [g.entry.position, g.exit.position]))) &&
      Quint.Set.forall g.routeIce fun cell => runsStraightAt g.route cell) &&
      Quint.Set.subseteq (Quint.Set.union g.groundIce g.obstacles) (Quint.Set.exclude (CELLS th) (cellsOf g.route)) &&
      Quint.Set.subseteq (bridgeCells g.bridge) (BRIDGE_SITES th)) := by cases th; rfl
  rw [e]
  simp only [Bool.and_eq_true, hpairs]
  simp only [Quint.Set.forall_eq_true, Quint.Set.subseteq_eq_true, mem_bridgeCells, Quint.Set.mem_union,
    Quint.Set.mem_exclude, mem_cellsOf, mem_CELLS, Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false, not_or]
  constructor
  · rintro ⟨⟨⟨⟨⟨a1, a2, a3, a4⟩, b1⟩, b2⟩, b3⟩, b4⟩
    exact ⟨fun p hp => ⟨(b1 p (Or.inl hp)).1, (b1 p (Or.inl hp)).2.1, (b1 p (Or.inl hp)).2.2, (a1 p hp).2.2.2, (a1 p hp).1⟩,
      fun p hp => ⟨(b1 p (Or.inr hp)).1, (b1 p (Or.inr hp)).2.1, (b1 p (Or.inr hp)).2.2, (a2 p hp).2.2, b2 p hp⟩,
      fun p hp => ⟨(b3 p (Or.inl hp)).1, (b3 p (Or.inl hp)).2, (a3 p hp).2, (a3 p hp).1⟩,
      fun p hp => ⟨(b3 p (Or.inr hp)).1, (b3 p (Or.inr hp)).2, a4 p hp⟩, b4⟩
  · rintro ⟨c1, c2, c3, c4, c5⟩
    refine ⟨⟨⟨⟨⟨fun p hp => ?_, fun p hp => ?_, fun p hp => ?_, fun p hp => ?_⟩, ?_⟩, ?_⟩, ?_⟩, c5⟩
    · have := c1 p hp
      exact ⟨this.2.2.2.2, fun h => (c3 p h).2.1 this.1, fun h => (c4 p h).2.1 this.1, this.2.2.2.1⟩
    · have := c2 p hp
      exact ⟨fun h => (c3 p h).2.1 this.1, fun h => (c4 p h).2.1 this.1, this.2.2.2.1⟩
    · exact ⟨(c3 p hp).2.2.2, (c3 p hp).2.2.1⟩
    · exact (c4 p hp).2.2
    · rintro p (hp | hp)
      · exact ⟨(c1 p hp).1, (c1 p hp).2.1, (c1 p hp).2.2.1⟩
      · exact ⟨(c2 p hp).1, (c2 p hp).2.1, (c2 p hp).2.2.1⟩
    · exact fun p hp => (c2 p hp).2.2.2.2
    · rintro p (hp | hp)
      · exact ⟨(c3 p hp).1, (c3 p hp).2.1⟩
      · exact ⟨(c4 p hp).1, (c4 p hp).2.1⟩

theorem mem_innerCells {g : Generation} {p : Position} : p ∈ innerCells g ↔
    p ∈ g.route ∧ p ≠ nth g.route 0 ∧ p ≠ last g.route ∧ g.bridge ≠ some p := by
  unfold innerCells
  simp only [Quint.Set.mem_exclude, mem_cellsOf, mem_bridgeCells, Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil,
    or_false, not_or, and_assoc]

/-- The route of the generator wins its board. -/
theorem route_solved {g : Generation} (h : joinsTheEnds (withRoute g g.route g.crossed) th = true)
    (hc : hasCrossedBothWays g) (hg : isWellPlaced g th) (hr : ∀ p ∈ g.rails, p ∈ innerCells g) :
    isSolved (puzzleOf g) (trackAlong g.route g.entry g.exit) th = true := by
  have h2 := (route_two h)
  rw [hasCrossedBothWays_iff] at hc
  obtain ⟨g1, g2, g3, g4, -⟩ := (isWellPlaced_iff th g).mp hg
  have hR : 0 < ROWS := by have := (isInside_iff th _).mp (route_en_in h); omega
  have hC : 0 < COLUMNS := by have := (isInside_iff th _).mp (route_en_in h); omega
  have hbr : ∀ p, p ∈ (puzzleOf g).bridges ↔ g.bridge = some p := fun p => mem_bridgeCells p _
  have hax : ∀ p, g.bridge = some p → ∀ a, a ∈ g.crossed := by
    intro p hp a
    rw [hc (by simp [hp])]
    cases a <;> simp
  have hent : g.entry.position ∈ g.route := (route_first h) ▸ Quint.List.nth_mem (by omega) (by omega)
  have hlast : nth g.route (length g.route - 1) = g.exit.position := (route_ex_last h).symm
  have hexi : g.exit.position ∈ g.route := hlast ▸ Quint.List.nth_mem (by omega) (by omega)
  rw [isSolved_iff]
  simp only [mem_keys_track, hbr]
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩
  · intro p hp
    refine ⟨fun hb => (route_track_bridge h (hax p hb) hb).2, fun hb => ?_⟩
    obtain ⟨i, h0, h1, rfl⟩ := mem_iff_nth.mp hp
    rw [route_track_rail h h0 h1 hb, Quint.Set.size_ofList (by simpa using (route_sides_ne h) h0 h1 hb)]
    rfl
  · intro p hp hi
    have hi : p ∈ g.routeIce ∨ p ∈ g.groundIce := by simpa [puzzleOf] using hi
    obtain ⟨-, -, -, hb, hs⟩ := g2 p (hi.resolve_right fun h' => (g3 p h').2.1 hp)
    unfold runsStraightAt at hs
    simp only [Quint.Set.exists_eq_true, Quint.Set.mem_to, Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq] at hs
    obtain ⟨i, ⟨h0, h1⟩, rfl, hs⟩ := hs
    rw [route_track_rail h (by omega) (by omega) hb]
    rw [route_prev_move h (by omega) (by omega), (route_next_move h) (by omega) (by omega)] at hs
    have e := same_line (route_sides_ne h (by omega) (by omega) hb) hs
    have : Quint.Set.map (Quint.Set.ofList [sideBefore g.route g.entry i, sideAfter g.route g.exit i] :
        Std.ExtTreeSet Direction compare) (fun side => axisOf side) = Quint.Set.ofList [axisOf (sideBefore g.route g.entry i)] := by
      apply Std.ExtTreeSet.ext_mem
      intro a
      simp [← e, eq_comm]
    rw [this, Quint.Set.size_ofList (by simp)]
    rfl
  · intro p hp d hd
    obtain ⟨i, h0, h1, rfl, hd'⟩ := (mem_track hp d).mp hd
    rcases hd' with rfl | rfl
    · by_cases hi : i = 0
      · subst hi
        refine ⟨fun h' => absurd h' (route_prev_out h), fun _ => Or.inl ?_⟩
        rw [(route_first h)]; simp [sideBefore, puzzleOf]
      · rw [← route_prev_move h (by omega) h1]
        have hm := Quint.List.nth_mem (l := g.route) (i := i - 1) (by omega) (by omega)
        refine ⟨fun _ => ⟨hm, ?_⟩, fun h' => absurd (route_inside h (by omega) (by omega)) h'⟩
        rw [mem_track hm]
        refine ⟨i - 1, by omega, by omega, rfl, Or.inr ?_⟩
        have := route_prev_next h (i := i - 1) (by omega) (by omega)
        rw [show i - 1 + 1 = i by omega] at this
        rw [this, opposite_opposite]
    · by_cases hi : i = length g.route - 1
      · subst hi
        refine ⟨fun h' => absurd h' (route_next_out h), fun _ => Or.inr ?_⟩
        rw [hlast]; simp [sideAfter, puzzleOf]
      · rw [← route_next_move h h0 (by omega)]
        have hm := Quint.List.nth_mem (l := g.route) (i := i + 1) (by omega) (by omega)
        refine ⟨fun _ => ⟨hm, ?_⟩, fun h' => absurd (route_inside h (by omega) (by omega)) h'⟩
        rw [mem_track hm]
        exact ⟨i + 1, by omega, by omega, rfl, Or.inl (route_prev_next h h0 (by omega)).symm⟩
  · rintro e (rfl | rfl)
    · refine ⟨hent, (mem_track hent _).mpr ⟨0, by omega, by omega, (route_first h), Or.inl ?_⟩⟩
      simp [sideBefore, puzzleOf]
    · refine ⟨hexi, (mem_track hexi _).mpr ⟨length g.route - 1, by omega, by omega, hlast, Or.inr ?_⟩⟩
      simp [sideAfter, puzzleOf]
  · intro f hf
    simp only [puzzleOf, Quint.Set.mem_map, Quint.Set.mem_union, Quint.Set.mem_ofList, List.mem_cons,
      List.not_mem_nil, or_false] at hf
    obtain ⟨p, hp, rfl⟩ := hf
    refine ⟨?_, rfl⟩
    rcases hp with (rfl | rfl) | hp
    exacts [hent, hexi, (mem_innerCells.mp (hr p hp)).1]
  · intro p hp ho; exact (g4 p ho).2.1 hp
  · intro p hp; exact ⟨(g1 p hp).1, (g1 p hp).2.2.2.1⟩
  · have hk : Quint.Map.keys (trackAlong g.route g.entry g.exit) = cellsOf g.route :=
      Std.ExtTreeSet.ext_mem fun p => by rw [mem_keys_track, mem_cellsOf]
    have hs := route_size_cells h hc
    have h3 : Quint.Set.size (cellsOf g.route) ≤ ROWS * COLUMNS := by
      refine cells_le (fun p hp => ?_) hR hC
      obtain ⟨i, h0, h1, rfl⟩ := mem_iff_nth.mp ((mem_cellsOf _ _).mp hp)
      exact (isInside_iff th _).mp (route_inside h h0 h1)
    have h4 := bridge_size g.bridge
    have h5 : 1 ≤ ROWS * COLUMNS := Int.mul_pos hR hC
    rw [route_ride th h (pz := puzzleOf g) rfl rfl (by rw [Int.mul_assoc]; omega), hk]
    show _ = (⟨g.exit, true, Quint.Set.size (cellsOf g.route) + Quint.Set.size (bridgeCells g.bridge)⟩ :
      Train)
    rw [hs]

end

section

/-! ## The search of `solutionsOf` only finds the route -/

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

theorem mem_searchOn (g w' : Generation) (known : Std.ExtTreeSet Generation compare) : w' ∈ searchOn g known th ↔
    (∃ w ∈ known, (length w.route = length g.route ∧ w' = w) ∨
      (length w.route ≠ length g.route ∧ ∃ m ∈ movesFrom w th, goOn w m = w')) ∧ fitsTheClues g w' = true := by
  cases th
  show w' ∈ Quint.Set.filter (Quint.Set.flatten _) _ ↔ _
  rw [Quint.Set.mem_filter, Quint.Set.mem_flatten]
  refine and_congr ?_ Iff.rfl
  simp only [Quint.Set.mem_map]
  constructor
  · rintro ⟨s, ⟨w, hw, rfl⟩, h⟩
    refine ⟨w, hw, ?_⟩
    by_cases hl : length w.route = length g.route
    · left; simpa [hl] using h
    · right; simpa [hl] using h
  · rintro ⟨w, hw, h⟩
    refine ⟨_, ⟨w, hw, rfl⟩, ?_⟩
    rcases h with ⟨hl, h⟩ | ⟨hl, h⟩
    · simpa [hl] using h
    · simpa [hl] using h

theorem searchFor_zero (g : Generation) :
    searchFor g 0 th = Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])] := by
  cases th; rfl

theorem searchFor_succ (g : Generation) (k : Nat) : searchFor g ((k : Int) + 1) th = searchOn g (searchFor g k th) th := by
  cases th
  show Quint.List.foldl (Quint.List.range 0 ((k : Int) + 1)) _ _ = _
  rw [range_succ (by omega), Quint.List.foldl_append]
  rfl

theorem searchFor_toNat (g : Generation) (k : Int) : searchFor g k th = searchFor g (k.toNat : Int) th := by
  have e : Quint.List.range 0 k = Quint.List.range 0 (k.toNat : Int) := by
    unfold Quint.List.range; rw [show (k - 0).toNat = ((k.toNat : Int) - 0).toNat by omega]
  cases th
  show Quint.List.foldl (Quint.List.range 0 k) _ _ = Quint.List.foldl (Quint.List.range 0 (k.toNat : Int)) _ _
  rw [e]

theorem mem_solutionsOf (g : Generation) (r : List Position) : r ∈ solutionsOf g th ↔
    (∃ w ∈ searchFor g (length g.route - 1) th, w.route = r) ∧ last r = g.exit.position ∧
    (∀ row, 0 ≤ row → row < ROWS → rowClue r row = rowClue g.route row) ∧
    (∀ column, 0 ≤ column → column < COLUMNS → columnClue r column = columnClue g.route column) ∧
    isSolved (puzzleOf g) (trackAlong r g.entry g.exit) th = true := by
  have e : solutionsOf g th = Quint.Set.filter (Quint.Set.map (searchFor g (length g.route - 1) th) fun walk => walk.route)
      fun route => decide (last route = g.exit.position) &&
        (Quint.Set.forall (Quint.Set.to 0 (ROWS - 1)) fun row => decide (rowClue route row = rowClue g.route row)) &&
        (Quint.Set.forall (Quint.Set.to 0 (COLUMNS - 1)) fun column =>
          decide (columnClue route column = columnClue g.route column)) &&
        isSolved (puzzleOf g) (trackAlong route g.entry g.exit) th := by cases th; rfl
  rw [e]
  simp only [Quint.Set.mem_filter, Quint.Set.mem_map, Bool.and_eq_true, decide_eq_true_eq, Quint.Set.forall_eq_true,
    Quint.Set.mem_to, and_assoc]
  refine and_congr Iff.rfl (and_congr Iff.rfl (and_congr ?_ (and_congr ?_ Iff.rfl)))
  · exact ⟨fun h x h0 h1 => h x ⟨h0, by omega⟩, fun h x hx => h x hx.1 (by omega)⟩
  · exact ⟨fun h x h0 h1 => h x ⟨h0, by omega⟩, fun h x hx => h x hx.1 (by omega)⟩

/-- A step of the search is a step of a walk. -/
theorem goOn_walk {g : Generation} {r : List Position} {c : Std.ExtTreeSet Axis compare}
    (h : isAWalk (withRoute g r c) th = true) {m : Move} (hm : m ∈ movesFrom (withRoute g r c) th) :
    ∃ r' c', goOn (withRoute g r c) m = withRoute g r' c' ∧ isAWalk (withRoute g r' c') th = true ∧ 2 ≤ length r' := by
  have hp := walk_pos h
  obtain ⟨d, ⟨h1, h2, h3, rfl⟩ | ⟨h1, h2, h3, h4, rfl⟩⟩ := (mem_movesFrom th _ m).mp hm
  · exact ⟨_, _, rfl, walk_plain h h1 h2 h3, by simp [withRoute]; omega⟩
  · exact ⟨_, _, rfl, walk_cross h h1 h2 h3 h4, by simp [withRoute]; omega⟩

/-- Everything the search knows differs from the generation by its route only. -/
theorem search_route (g : Generation) (k : Nat) : ∀ w ∈ searchFor g k th, ∃ r c, w = withRoute g r c := by
  induction k with
  | zero =>
    intro w hw
    rw [Int.natCast_zero, searchFor_zero, Quint.Set.mem_ofList, List.mem_singleton] at hw
    exact ⟨_, _, hw⟩
  | succ k ih =>
    intro w' hw'
    push_cast at hw'
    rw [searchFor_succ, mem_searchOn] at hw'
    obtain ⟨⟨w, hw, h⟩, -⟩ := hw'
    obtain ⟨r, c, rfl⟩ := ih w hw
    rcases h with ⟨-, rfl⟩ | ⟨-, m, hm, rfl⟩
    · exact ⟨r, c, rfl⟩
    · exact ⟨_, _, rfl⟩

/-- Everything the search knows is a walk from the entry. -/
theorem search_walk {g : Generation} (hi : isInside g.entry.position th) (hb : g.bridge ≠ some g.entry.position)
    (k : Nat) : ∀ w ∈ searchFor g k th, isAWalk w th = true := by
  induction k with
  | zero =>
    intro w hw
    rw [Int.natCast_zero, searchFor_zero, Quint.Set.mem_ofList, List.mem_singleton] at hw
    exact hw ▸ walk_start hi hb
  | succ k ih =>
    intro w' hw'
    push_cast at hw'
    rw [searchFor_succ, mem_searchOn] at hw'
    obtain ⟨⟨w, hw, h⟩, -⟩ := hw'
    obtain ⟨r, c, rfl⟩ := search_route th g k w hw
    rcases h with ⟨-, rfl⟩ | ⟨-, m, hm, rfl⟩
    · exact ih _ hw
    · obtain ⟨r', c', h1, h2, -⟩ := goOn_walk th (ih _ hw) hm
      exact h1 ▸ h2

theorem fits_prefix {g : Generation} {r s : List Position} {c : Std.ExtTreeSet Axis compare} (h : g.route = r ++ s) :
    fitsTheClues g (withRoute g r c) = true := by
  unfold fitsTheClues
  simp only [Bool.and_eq_true, decide_eq_true_eq]
  constructor
  all_goals
    refine Quint.Set.size_le_of_subseteq fun p hp => ?_
    simp only [Quint.Set.mem_filter, mem_cellsOf] at hp ⊢
    exact ⟨by rw [h]; exact List.mem_append_left _ hp.1, hp.2⟩

/-- The search comes to every start of the route, after fewer rounds than it has cells. -/
theorem search_prefix {g : Generation} {r : List Position} {c : Std.ExtTreeSet Axis compare}
    (h : isAWalk (withRoute g r c) th = true) : ∀ s, g.route = r ++ s →
      ∃ n : Nat, (n : Int) < length r ∧ withRoute g r c ∈ searchFor g n th := by
  induction h using walk_induction with
  | start _ => intro s _; exact ⟨0, by simp, by rw [Int.natCast_zero, searchFor_zero]; simp⟩
  | plain r c d hw h1 h2 h3 ih _ =>
    intro s hs
    have h0 : 0 ≤ length s := Int.natCast_nonneg _
    have hl : length g.route = length r + 1 + length s := by rw [hs]; simp; omega
    obtain ⟨n, hn, hm⟩ := ih _ (by rw [hs, List.append_assoc])
    refine ⟨n + 1, by simp; omega, ?_⟩
    push_cast
    rw [searchFor_succ, mem_searchOn]
    refine ⟨⟨_, hm, Or.inr ⟨?_, ⟨none, _⟩, ?_, rfl⟩⟩, fits_prefix hs⟩
    · show length r ≠ length g.route; omega
    · rw [mem_movesFrom]; exact ⟨d, Or.inl ⟨h1, h2, h3, rfl⟩⟩
  | cross r c d hw h1 h2 h3 h4 ih _ =>
    intro s hs
    have h0 : 0 ≤ length s := Int.natCast_nonneg _
    have hl : length g.route = length r + 2 + length s := by rw [hs]; simp; omega
    obtain ⟨n, hn, hm⟩ := ih _ (by rw [hs, List.append_assoc])
    refine ⟨n + 1, by simp; omega, ?_⟩
    push_cast
    rw [searchFor_succ, mem_searchOn]
    refine ⟨⟨_, hm, Or.inr ⟨?_, ⟨some (axisOf d), _⟩, ?_, rfl⟩⟩, fits_prefix hs⟩
    · show length r ≠ length g.route; omega
    · rw [mem_movesFrom]; exact ⟨d, Or.inr ⟨h1, h2, h3, h4, rfl⟩⟩

/-- The search does not look at the phase. -/
theorem search_phase {g g' : Generation} {a : Phase} (hg : g' = { g with phase := a }) (k : Nat) :
    ∀ r c, withRoute g r c ∈ searchFor g k th → withRoute g' r c ∈ searchFor g' k th := by
  subst hg
  induction k with
  | zero =>
    intro r c h
    rw [Int.natCast_zero, searchFor_zero, Quint.Set.mem_ofList, List.mem_singleton] at h ⊢
    have h1 : r = [g.entry.position] := congrArg Generation.route h
    have h2 : c = Quint.Set.ofList [] := congrArg Generation.crossed h
    rw [h1, h2]
  | succ k ih =>
    intro r' c' h
    push_cast at h ⊢
    rw [searchFor_succ, mem_searchOn] at h ⊢
    obtain ⟨⟨w, hw, h⟩, hf⟩ := h
    obtain ⟨r, c, rfl⟩ := search_route th g _ w hw
    refine ⟨⟨_, ih r c hw, ?_⟩, hf⟩
    rcases h with ⟨hl, h⟩ | ⟨hl, m, hm, h⟩
    · have h1 : r' = r := congrArg Generation.route h
      have h2 : c' = c := congrArg Generation.crossed h
      exact Or.inl ⟨hl, by rw [h1, h2]⟩
    · refine Or.inr ⟨hl, m, ?_, ?_⟩
      · rw [mem_movesFrom] at hm ⊢; exact hm
      · have h1 : (goOn (withRoute g r c) m).route = r' := congrArg Generation.route h
        have h2 : (goOn (withRoute g r c) m).crossed = c' := congrArg Generation.crossed h
        rw [← h1, ← h2]; rfl

/-- Moving on to another phase leaves the solutions as they are. -/
theorem hasASingleSolution_phase {g : Generation} (a : Phase) (h : hasASingleSolution g th = true) :
    hasASingleSolution { g with phase := a } th = true := by
  have key : ∀ (g g' : Generation) (a : Phase), g' = { g with phase := a } → ∀ r, r ∈ solutionsOf g th →
      r ∈ solutionsOf g' th := by
    intro g g' a hg r hr
    rw [mem_solutionsOf] at hr ⊢
    obtain ⟨⟨w, hw, rfl⟩, h⟩ := hr
    have hl : length g'.route = length g.route := by rw [hg]
    rw [searchFor_toNat] at hw; rw [hl, searchFor_toNat]
    obtain ⟨r, c, rfl⟩ := search_route th g _ w hw
    have := search_phase th hg _ r c hw
    subst hg
    exact ⟨⟨_, this, rfl⟩, h⟩
  have e : solutionsOf { g with phase := a } th = solutionsOf g th :=
    Std.ExtTreeSet.ext_mem fun r => ⟨key _ _ g.phase rfl r, key _ _ a rfl r⟩
  have h' : solutionsOf g th = Quint.Set.ofList [g.route] := by
    cases th; exact of_decide_eq_true h
  have H : solutionsOf { g with phase := a } th = Quint.Set.ofList [g.route] := e.trans h'
  cases th
  exact decide_eq_true H

/-- Every inner rail given, the route is the only one that wins. -/
theorem single_solution {g : Generation} (h : joinsTheEnds (withRoute g g.route g.crossed) th = true)
    (hc : hasCrossedBothWays g) (hg : isWellPlaced g th)
    (hr : g.rails = innerCells g) : hasASingleSolution g th = true := by
  have h2 := (route_two h)
  suffices H : solutionsOf g th = Quint.Set.ofList [g.route] by
    cases th; exact decide_eq_true H
  apply Std.ExtTreeSet.ext_mem
  intro s
  rw [Quint.Set.mem_ofList, List.mem_singleton, mem_solutionsOf]
  rw [searchFor_toNat]
  constructor
  · rintro ⟨⟨w, hw, rfl⟩, hl, -, -, hsol⟩
    have hwalk := search_walk th (route_en_in h) (route_entry_ne h) _ w hw
    obtain ⟨s, c, rfl⟩ := search_route th g _ w hw
    change last s = _ at hl
    change isSolved _ (trackAlong s g.entry g.exit) th = true at hsol
    show s = g.route
    have hpos := walk_pos hwalk
    have hroute : joinsTheEnds (withRoute g s c) th = true := by
      rw [joinsTheEnds_iff, startsWell_iff]
      refine ⟨⟨(route_entry h), (route_bridge h), hwalk⟩, ?_, (mem_portsAt th _ _).mpr ⟨((mem_portsAt th _ _).mp (route_exit h)).1, hl.symm⟩⟩
      show 2 ≤ length s
      refine Classical.byContradiction fun hn => ?_
      have h1 : length s = 1 := by omega
      have e : nth g.route 0 = nth g.route (length g.route - 1) := by
        rw [(route_first h), ← walk_first hwalk]
        have := (route_ex_last h)
        rw [last_eq] at this hl
        rw [← this, ← hl, h1]; rfl
      have := walk_once (route_walk h) 0 (length g.route - 1) (by omega) (by omega) (by omega) e
      rw [(route_first h)] at this
      exact route_entry_ne h this
    refine (route_unique h) hroute fun p hp hb => ?_
    obtain ⟨-, -, -, -, hf, -⟩ := (isSolved_iff th _ _).mp hsol
    refine (hf ⟨Quint.Map.get (trackAlong g.route g.entry g.exit) p, p⟩ ?_).2
    simp only [puzzleOf, Quint.Set.mem_map, Quint.Set.mem_union, Quint.Set.mem_ofList, List.mem_cons,
      List.not_mem_nil, or_false]
    refine ⟨p, ?_, rfl⟩
    rw [hr]
    rw [mem_innerCells, (route_first h), ← (route_ex_last h)]
    by_cases h1 : p = g.entry.position
    · exact Or.inl (Or.inl h1)
    · by_cases h2 : p = g.exit.position
      · exact Or.inl (Or.inr h2)
      · exact Or.inr ⟨hp, h1, h2, hb⟩
  · rintro rfl
    refine ⟨⟨withRoute g g.route g.crossed, ?_, rfl⟩, (route_ex_last h).symm, fun _ _ _ => rfl, fun _ _ _ => rfl,
      route_solved th h hc hg fun p hp => hr ▸ hp⟩
    obtain ⟨n, hn, hm⟩ := search_prefix th (route_walk h) [] (by simp)
    have hstay : ∀ k : Nat, withRoute g g.route g.crossed ∈ searchFor g ((n + k : Nat) : Int) th := by
      intro k
      induction k with
      | zero => exact hm
      | succ k ih =>
        rw [← Nat.add_assoc, Int.natCast_add _ 1, Int.natCast_one, searchFor_succ, mem_searchOn]
        exact ⟨⟨_, ih, Or.inl ⟨rfl, rfl⟩⟩, fits_prefix (s := []) (by simp)⟩
    have := hstay ((length g.route - 1).toNat - n)
    rwa [show n + ((length g.route - 1).toNat - n) = (length g.route - 1).toNat by omega] at this

end

section

/-! ## The L taken when every walk failed -/

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

theorem mem_CORNERS (p : Position) : p ∈ CORNERS th ↔
    (p.row = 0 ∨ p.row = ROWS - 1) ∧ (p.column = 0 ∨ p.column = COLUMNS - 1) := by
  cases th
  show p ∈ Quint.Set.map _ _ ↔ _
  simp only [Quint.Set.mem_map, Quint.Set.mem_tuples2, Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]
  constructor
  · rintro ⟨⟨r, c⟩, h, rfl⟩; exact h
  · intro h; exact ⟨(p.row, p.column), h, rfl⟩

theorem alongRow_eq (p : Position) (k : Int) : alongRow p k th =
    Quint.List.foldl (Quint.List.range 0 k) [] fun route i => route ++ [⟨awayFrom p.column COLUMNS i, p.row⟩] := by
  cases th; rfl

theorem alongRowThenColumn_eq (p : Position) (k : Int) : alongRowThenColumn p k th =
    Quint.List.foldl (Quint.List.range 1 k) (alongRow p COLUMNS th) fun route i =>
      route ++ [⟨awayFrom p.column COLUMNS (COLUMNS - 1), awayFrom p.row ROWS i⟩] := by
  cases th; rfl

theorem fallbackRoute_eq (p : Position) : fallbackRoute p th = alongRowThenColumn p ROWS th := by
  cases th; rfl

theorem awayFrom_eq (a n i : Int) : awayFrom a n i = if a = 0 then i else n - 1 - i := by
  simp only [awayFrom, decide_eq_true_eq]

theorem alongRow_walk {g : Generation} (hb : g.bridge = none) (hp : isInside g.entry.position th) (hc : g.entry.position.column = 0 ∨ g.entry.position.column = COLUMNS - 1) (k : Nat)
    (hk : (k : Int) < COLUMNS) :
    isAWalk (withRoute g (alongRow g.entry.position (k + 1) th) (Quint.Set.ofList [])) th = true ∧
      length (alongRow g.entry.position (k + 1) th) = k + 1 ∧
      last (alongRow g.entry.position (k + 1) th) = ⟨awayFrom g.entry.position.column COLUMNS k, g.entry.position.row⟩ ∧
      ∀ q ∈ alongRow g.entry.position (k + 1) th, q.row = g.entry.position.row ∧ ∃ i, 0 ≤ i ∧ i ≤ (k : Int) ∧ q.column = awayFrom g.entry.position.column COLUMNS i := by
  have hne : ∀ q, g.bridge ≠ some q := fun q => by rw [hb]; simp
  have hp' := hp
  rw [isInside_iff] at hp
  induction k with
  | zero =>
    have e : alongRow g.entry.position (((0 : Nat) : Int) + 1) th = [g.entry.position] := by
      have : awayFrom g.entry.position.column COLUMNS 0 = g.entry.position.column := by rw [awayFrom_eq]; split <;> omega
      simp only [alongRow_eq]
      rw [range_succ (by omega)]
      show [(⟨awayFrom g.entry.position.column COLUMNS 0, g.entry.position.row⟩ : Position)] = _
      rw [this]
    rw [e]
    have : awayFrom g.entry.position.column COLUMNS 0 = g.entry.position.column := by rw [awayFrom_eq]; split <;> omega
    refine ⟨walk_start hp' (hne _), by simp, ?_, ?_⟩
    · show g.entry.position = _; rw [Int.natCast_zero, this]
    · intro q hq; simp at hq; subst hq; exact ⟨rfl, 0, by omega, by omega, this.symm⟩
  | succ k ih =>
    obtain ⟨h1, hl, h2, h3⟩ := ih (by omega)
    push_cast at hk ⊢
    have e : alongRow g.entry.position ((k : Int) + 1 + 1) th = alongRow g.entry.position (k + 1) th ++ [⟨awayFrom g.entry.position.column COLUMNS (k + 1), g.entry.position.row⟩] := by
      simp only [alongRow_eq]
      rw [range_succ (i := 0) (j := (k : Int) + 1) (by omega), Quint.List.foldl_append]
      rfl
    have hd : (⟨awayFrom g.entry.position.column COLUMNS (k + 1), g.entry.position.row⟩ : Position) =
        move (last (alongRow g.entry.position (k + 1) th)) (if g.entry.position.column = 0 then .East else .West) := by
      rw [h2]
      apply Position.ext' <;> by_cases h : g.entry.position.column = 0 <;> simp [h, move_row, move_column, awayFrom_eq]
      omega
    have hnew : (⟨awayFrom g.entry.position.column COLUMNS (k + 1), g.entry.position.row⟩ : Position) ∉ alongRow g.entry.position (k + 1) th := by
      intro h
      obtain ⟨-, i, h4, h5, h6⟩ := h3 _ h
      simp only [awayFrom_eq] at h6
      split at h6 <;> omega
    rw [e]
    refine ⟨?_, by simp [hl]; try omega, last_append _ _, ?_⟩
    · have hin : isInside ⟨awayFrom g.entry.position.column COLUMNS (k + 1), g.entry.position.row⟩ th := by
        rw [isInside_iff]; simp only [awayFrom_eq]; split <;> omega
      rw [hd] at hnew hin ⊢
      exact walk_plain h1 (hne _) hin hnew
    · intro q hq
      rcases List.mem_append.mp hq with hq | hq
      · obtain ⟨h4, i, h5, h6, h7⟩ := h3 q hq
        exact ⟨h4, i, h5, by omega, h7⟩
      · simp only [List.mem_singleton] at hq
        subst hq
        exact ⟨rfl, (k : Int) + 1, by omega, by omega, rfl⟩

theorem alongRowThenColumn_walk {g : Generation} (hb : g.bridge = none) (hp : isInside g.entry.position th) (hc : g.entry.position.column = 0 ∨ g.entry.position.column = COLUMNS - 1)
    (hr : g.entry.position.row = 0 ∨ g.entry.position.row = ROWS - 1) (k : Nat) (hk : (k : Int) < ROWS) :
    isAWalk (withRoute g (alongRowThenColumn g.entry.position (k + 1) th) (Quint.Set.ofList [])) th = true ∧
      length (alongRowThenColumn g.entry.position (k + 1) th) = COLUMNS + k ∧
      last (alongRowThenColumn g.entry.position (k + 1) th) = ⟨awayFrom g.entry.position.column COLUMNS (COLUMNS - 1), awayFrom g.entry.position.row ROWS k⟩ ∧
      ∀ q ∈ alongRowThenColumn g.entry.position (k + 1) th, ∃ i, 0 ≤ i ∧ i ≤ (k : Int) ∧ q.row = awayFrom g.entry.position.row ROWS i := by
  have hne : ∀ q, g.bridge ≠ some q := fun q => by rw [hb]; simp
  have hp' := hp
  rw [isInside_iff] at hp
  have h0 : awayFrom g.entry.position.row ROWS 0 = g.entry.position.row := by rw [awayFrom_eq]; split <;> omega
  induction k with
  | zero =>
    have e : alongRowThenColumn g.entry.position (((0 : Nat) : Int) + 1) th = alongRow g.entry.position COLUMNS th := by
      simp only [alongRowThenColumn_eq]
      rw [show ((0 : Nat) : Int) + 1 = 1 by omega, range_self]; rfl
    obtain ⟨h1, hl, h2, h3⟩ := alongRow_walk th hb hp' hc (COLUMNS - 1).toNat (by omega)
    rw [show (((COLUMNS - 1).toNat : Nat) : Int) = COLUMNS - 1 by omega, show COLUMNS - 1 + 1 = COLUMNS by omega] at h1 hl h2 h3
    rw [e, Int.natCast_zero, h0]
    exact ⟨h1, by omega, h2, fun q hq => ⟨0, by omega, by omega, by rw [h0]; exact (h3 q hq).1⟩⟩
  | succ k ih =>
    obtain ⟨h1, hl, h2, h3⟩ := ih (by omega)
    push_cast at hk ⊢
    have e : alongRowThenColumn g.entry.position ((k : Int) + 1 + 1) th =
        alongRowThenColumn g.entry.position (k + 1) th ++ [⟨awayFrom g.entry.position.column COLUMNS (COLUMNS - 1), awayFrom g.entry.position.row ROWS (k + 1)⟩] := by
      simp only [alongRowThenColumn_eq]
      rw [range_succ (i := 1) (j := (k : Int) + 1) (by omega), Quint.List.foldl_append]
      rfl
    have hd : (⟨awayFrom g.entry.position.column COLUMNS (COLUMNS - 1), awayFrom g.entry.position.row ROWS (k + 1)⟩ : Position) =
        move (last (alongRowThenColumn g.entry.position (k + 1) th)) (if g.entry.position.row = 0 then .South else .North) := by
      rw [h2]
      apply Position.ext' <;> by_cases h : g.entry.position.row = 0 <;> simp [h, move_row, move_column, awayFrom_eq]
      omega
    have hnew : (⟨awayFrom g.entry.position.column COLUMNS (COLUMNS - 1), awayFrom g.entry.position.row ROWS (k + 1)⟩ : Position) ∉ alongRowThenColumn g.entry.position (k + 1) th := by
      intro h
      obtain ⟨i, h4, h5, h6⟩ := h3 _ h
      simp only [awayFrom_eq] at h6
      split at h6 <;> omega
    rw [e]
    refine ⟨?_, by simp [hl]; try omega, last_append _ _, ?_⟩
    · have hin : isInside ⟨awayFrom g.entry.position.column COLUMNS (COLUMNS - 1), awayFrom g.entry.position.row ROWS (k + 1)⟩ th := by
        rw [isInside_iff]; simp only [awayFrom_eq]; split <;> split <;> omega
      rw [hd] at hnew hin ⊢
      exact walk_plain h1 (hne _) hin hnew
    · intro q hq
      rcases List.mem_append.mp hq with hq | hq
      · obtain ⟨i, h5, h6, h7⟩ := h3 q hq
        exact ⟨i, h5, by omega, h7⟩
      · simp only [List.mem_singleton] at hq
        subst hq
        exact ⟨(k : Int) + 1, by omega, by omega, rfl⟩

/-- The L is a walk of two cells or more. -/
theorem fallback_walk {g : Generation} (hb : g.bridge = none) (hp : isInside g.entry.position th)
    (hc : g.entry.position ∈ CORNERS th) (h2 : 2 ≤ ROWS * COLUMNS) :
    isAWalk (withRoute g (fallbackRoute g.entry.position th) (Quint.Set.ofList [])) th = true ∧
      2 ≤ length (fallbackRoute g.entry.position th) ∧ isBoundary (last (fallbackRoute g.entry.position th)) th = true := by
  rw [mem_CORNERS] at hc
  have hp' := hp
  rw [isInside_iff] at hp
  obtain ⟨h, hl, hlast, -⟩ := alongRowThenColumn_walk th hb hp' hc.2 hc.1 (ROWS - 1).toNat (by omega)
  rw [show (((ROWS - 1).toNat : Nat) : Int) + 1 = ROWS by omega, ← fallbackRoute_eq th] at h hl hlast
  refine ⟨h, ?_, ?_⟩
  case refine_2 =>
    rw [hlast, isBoundary_iff]
    refine ⟨if g.entry.position.row = 0 then .South else .North, ?_⟩
    rw [isInside_iff]
    by_cases h0 : g.entry.position.row = 0 <;> simp only [h0, ↓reduceIte, move_row, awayFrom_eq] <;> omega
  have h3 : 3 ≤ ROWS + COLUMNS := by
    refine Classical.byContradiction fun hn => ?_
    have e1 : ROWS = 1 := by omega
    have e2 : COLUMNS = 1 := by omega
    rw [e1, e2] at h2; omega
  omega

end

section

/-! ## What holds at each phase -/

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

theorem mem_groundCells (g : Generation) (p : Position) : p ∈ groundCells g th ↔ isInside p th ∧ p ∉ g.route := by
  have e : groundCells g th = Quint.Set.exclude (CELLS th) (cellsOf g.route) := by cases th; rfl
  rw [e, Quint.Set.mem_exclude, mem_CELLS, mem_cellsOf]

theorem groundIceSites_eq (g : Generation) :
    groundIceSites g th = Quint.Set.exclude (groundCells g th) g.groundIce := by cases th; rfl

theorem obstacleSites_eq (g : Generation) : obstacleSites g th =
    Quint.Set.exclude (Quint.Set.exclude (groundCells g th) g.groundIce) g.obstacles := by cases th; rfl

theorem mem_groundIceSites (g : Generation) (p : Position) (h : p ∈ groundIceSites g th) :
    isInside p th ∧ p ∉ g.route := by
  rw [groundIceSites_eq, Quint.Set.mem_exclude, mem_groundCells] at h
  exact h.1

theorem mem_obstacleSites (g : Generation) (p : Position) (h : p ∈ obstacleSites g th) :
    isInside p th ∧ p ∉ g.route ∧ p ∉ g.groundIce := by
  rw [obstacleSites_eq, Quint.Set.mem_exclude, Quint.Set.mem_exclude, mem_groundCells] at h
  exact ⟨h.1.1.1, h.1.1.2, h.1.2⟩

theorem isFinished_ends (g : Generation) (h : isFinished g th = true) :
    hasCrossedBothWays g = true ∧ isBoundary (last g.route) th = true := by
  cases th
  change (((_ && _) && _) && _) = true at h
  simp only [Bool.and_eq_true] at h
  exact ⟨h.1.1.1, h.2⟩

theorem take_eq (g : Generation) (m : Move) : take g m th =
    { goOn g m with phase := if isFinished (goOn g m) th = true then .ChoosingExit else .Walking } := by
  cases th; rfl

theorem phaseAfterGround_eq (g : Generation) : phaseAfterGround g th =
    (if (decide (g.phase = .PlacingStations) && (decide (Quint.Set.size g.stations ≥ STATIONS) ||
      decide (stationSites g = Quint.Set.ofList []))) = true then .PlacingRouteIce
    else if (decide (g.phase = .PlacingRouteIce) && (decide (Quint.Set.size g.routeIce ≥ ICE) ||
      decide (routeIceSites g = Quint.Set.ofList []))) = true then .PlacingGroundIce
    else if (decide (g.phase = .PlacingGroundIce) && (decide (Quint.Set.size g.groundIce ≥ GROUND_ICE th) ||
      decide (groundIceSites g th = Quint.Set.ofList []))) = true then .PlacingObstacles
    else if (decide (g.phase = .PlacingObstacles) && (decide (Quint.Set.size g.obstacles ≥ obstacleCount g th) ||
      decide (obstacleSites g th = Quint.Set.ofList []))) = true then .CheckingBridge
    else g.phase) := by cases th; rfl

/-- The ground phases follow each other, and each waits for its number of cells or for no room. -/
theorem phaseAfterGround_next (g : Generation) (h : ¬ phaseAfterGround g th = g.phase) :
    (g.phase = .PlacingStations ∧ phaseAfterGround g th = .PlacingRouteIce ∧
      (STATIONS ≤ Quint.Set.size g.stations ∨ stationSites g = Quint.Set.ofList [])) ∨
    (g.phase = .PlacingRouteIce ∧ phaseAfterGround g th = .PlacingGroundIce ∧
      (ICE ≤ Quint.Set.size g.routeIce ∨ routeIceSites g = Quint.Set.ofList [])) ∨
    (g.phase = .PlacingGroundIce ∧ phaseAfterGround g th = .PlacingObstacles ∧
      (GROUND_ICE th ≤ Quint.Set.size g.groundIce ∨ groundIceSites g th = Quint.Set.ofList [])) ∨
    (g.phase = .PlacingObstacles ∧ phaseAfterGround g th = .CheckingBridge ∧
      (obstacleCount g th ≤ Quint.Set.size g.obstacles ∨ obstacleSites g th = Quint.Set.ofList [])) := by
  rw [phaseAfterGround_eq] at h ⊢
  simp only [Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq, ge_iff_le] at h ⊢
  by_cases c1 : g.phase = .PlacingStations ∧ (STATIONS ≤ Quint.Set.size g.stations ∨ stationSites g = Quint.Set.ofList [])
  · rw [ite_eq_left c1]; exact Or.inl ⟨c1.1, rfl, c1.2⟩
  rw [ite_eq_right c1] at h ⊢
  by_cases c2 : g.phase = .PlacingRouteIce ∧ (ICE ≤ Quint.Set.size g.routeIce ∨ routeIceSites g = Quint.Set.ofList [])
  · rw [ite_eq_left c2]; exact Or.inr (Or.inl ⟨c2.1, rfl, c2.2⟩)
  rw [ite_eq_right c2] at h ⊢
  by_cases c3 : g.phase = .PlacingGroundIce ∧
      (GROUND_ICE th ≤ Quint.Set.size g.groundIce ∨ groundIceSites g th = Quint.Set.ofList [])
  · rw [ite_eq_left c3]; exact Or.inr (Or.inr (Or.inl ⟨c3.1, rfl, c3.2⟩))
  rw [ite_eq_right c3] at h ⊢
  by_cases c4 : g.phase = .PlacingObstacles ∧
      (obstacleCount g th ≤ Quint.Set.size g.obstacles ∨ obstacleSites g th = Quint.Set.ofList [])
  · rw [ite_eq_left c4]; exact Or.inr (Or.inr (Or.inr ⟨c4.1, rfl, c4.2⟩))
  rw [ite_eq_right c4] at h
  exact absurd rfl h

/-- Turning each cell of a set into something else never makes it bigger. -/
theorem size_map_le {α β : Type} [Ord α] [Std.TransCmp (compare : α → α → Ordering)] [Ord β]
    [Std.TransCmp (compare : β → β → Ordering)] (s : Std.ExtTreeSet α compare) (f : α → β) :
    Quint.Set.size (Quint.Set.map s f) ≤ Quint.Set.size s := by
  have h : Std.ExtTreeSet.size (Quint.Set.map s f) ≤ ((Quint.Set.toList s).map f).length := Std.ExtTreeSet.size_ofList_le
  rw [List.length_map] at h
  have e : (Quint.Set.toList s).length = Std.ExtTreeSet.size s := Std.ExtTreeSet.length_toList
  rw [Quint.Set.size_eq, Quint.Set.size_eq]
  omega

theorem isBare_iff (g : Generation) : isBare g = true ↔ g.stations = Quint.Set.ofList [] ∧
    g.routeIce = Quint.Set.ofList [] ∧ g.groundIce = Quint.Set.ofList [] ∧ g.obstacles = Quint.Set.ofList [] ∧
    g.rails = Quint.Set.ofList [] := by
  unfold isBare
  simp only [Bool.and_eq_true, decide_eq_true_eq, and_assoc]

theorem groundsComeInOrder_iff (g : Generation) : groundsComeInOrder g = true ↔
    (g.phase = .PlacingStations → g.routeIce = Quint.Set.ofList []) ∧
    (g.phase ∈ (Quint.Set.ofList [.PlacingStations, .PlacingRouteIce, .PlacingGroundIce] :
      Std.ExtTreeSet Phase compare) → g.obstacles = Quint.Set.ofList []) := by
  have k : ∀ {a b : Prop}, (¬ a ∨ b) ↔ (a → b) := fun {a _} =>
    ⟨fun h ha => h.resolve_left fun hn => hn ha, fun h => (Classical.em a).elim (fun ha => Or.inr (h ha)) Or.inl⟩
  unfold groundsComeInOrder
  simp only [Bool.and_eq_true, Bool.or_eq_true, Bool.not_eq_true', decide_eq_true_eq, ← Bool.not_eq_true,
    Quint.Set.mem_eq_true, k]

theorem WANTS_BRIDGE_iff : WANTS_BRIDGE th = true ↔
    BRIDGE = true ∧ ROWS ≥ MIN_BRIDGE_SIZE ∧ COLUMNS ≥ MIN_BRIDGE_SIZE := by
  cases th
  show ((BRIDGE && decide _) && decide _) = true ↔ _
  simp only [Bool.and_eq_true, decide_eq_true_eq, and_assoc]

theorem onlyHasTheGroundAskedFor_iff (g : Generation) : onlyHasTheGroundAskedFor g th = true ↔
    (STATIONS = 0 → g.stations = Quint.Set.ofList []) ∧
    (ICE = 0 → g.routeIce = Quint.Set.ofList [] ∧ g.groundIce = Quint.Set.ofList []) ∧
    (OBSTACLE_PERCENT = 0 → g.obstacles = Quint.Set.ofList []) ∧ (BRIDGE = false → g.bridge = none) := by
  have k : ∀ {a b : Prop}, (¬ a ∨ b) ↔ (a → b) := fun {a _} =>
    ⟨fun h ha => h.resolve_left fun hn => hn ha, fun h => (Classical.em a).elim (fun ha => Or.inr (h ha)) Or.inl⟩
  have hu : ∀ s t : Std.ExtTreeSet Position compare, Quint.Set.union s t = Quint.Set.ofList [] ↔
      s = Quint.Set.ofList [] ∧ t = Quint.Set.ofList [] := by
    intro s t
    constructor
    · intro h
      have hm : ∀ p, p ∉ Quint.Set.union s t := fun p hp => by rw [h] at hp; simp at hp
      simp only [Quint.Set.mem_union, not_or] at hm
      exact ⟨Std.ExtTreeSet.ext_mem fun p => by simp [(hm p).1], Std.ExtTreeSet.ext_mem fun p => by simp [(hm p).2]⟩
    · rintro ⟨rfl, rfl⟩; rfl
  have e : onlyHasTheGroundAskedFor g th = ((!decide (STATIONS = 0) || decide (g.stations = Quint.Set.ofList [])) &&
      (!decide (ICE = 0) || decide (Quint.Set.union g.routeIce g.groundIce = Quint.Set.ofList [])) &&
      (!decide (OBSTACLE_PERCENT = 0) || decide (g.obstacles = Quint.Set.ofList [])) &&
      (!!BRIDGE || decide (g.bridge = none))) := by cases th; rfl
  rw [e]
  simp only [Bool.and_eq_true, Bool.or_eq_true, Bool.not_eq_true', decide_eq_true_eq, decide_eq_false_iff_not, hu, k,
    and_assoc, Bool.not_not]
  refine and_congr Iff.rfl (and_congr Iff.rfl (and_congr Iff.rfl ?_))
  cases BRIDGE <;> simp

theorem hasItsStations_iff (g : Generation) : hasItsStations g th = true ↔
    Quint.Set.size g.stations = smaller STATIONS (Quint.Set.size (innerCells g)) := by
  have e : hasItsStations g th = decide (Quint.Set.size g.stations = smaller STATIONS (Quint.Set.size (innerCells g))) := by
    cases th; rfl
  rw [e, decide_eq_true_eq]

theorem hasItsRouteIce_iff (g : Generation) : hasItsRouteIce g th = true ↔
    Quint.Set.size g.routeIce = smaller ICE (Quint.Set.size (Quint.Set.exclude
      (Quint.Set.filter (innerCells g) fun cell => runsStraightAt g.route cell) g.stations)) := by
  have e : hasItsRouteIce g th = decide (Quint.Set.size g.routeIce = smaller ICE (Quint.Set.size (Quint.Set.exclude
      (Quint.Set.filter (innerCells g) fun cell => runsStraightAt g.route cell) g.stations))) := by cases th; rfl
  rw [e, decide_eq_true_eq]

theorem hasItsGroundIce_iff (g : Generation) : hasItsGroundIce g th = true ↔
    Quint.Set.size g.groundIce = smaller (GROUND_ICE th) (Quint.Set.size (groundCells g th)) := by
  have e : hasItsGroundIce g th =
      decide (Quint.Set.size g.groundIce = smaller (GROUND_ICE th) (Quint.Set.size (groundCells g th))) := by cases th; rfl
  rw [e, decide_eq_true_eq]

theorem hasItsObstacles_iff (g : Generation) : hasItsObstacles g th = true ↔
    Quint.Set.size g.obstacles =
      smaller (obstacleCount g th) (Quint.Set.size (Quint.Set.exclude (groundCells g th) g.groundIce)) := by
  have e : hasItsObstacles g th = decide (Quint.Set.size g.obstacles =
      smaller (obstacleCount g th) (Quint.Set.size (Quint.Set.exclude (groundCells g th) g.groundIce))) := by cases th; rfl
  rw [e, decide_eq_true_eq]

theorem groundsHaveTheirNumber_iff (g : Generation) : groundsHaveTheirNumber g th = true ↔
    (Quint.Set.size g.stations ≤ STATIONS ∧ Quint.Set.size g.routeIce ≤ ICE ∧
      Quint.Set.size g.groundIce ≤ GROUND_ICE th ∧ Quint.Set.size g.obstacles ≤ obstacleCount g th) ∧
    (g.phase = .PlacingStations ∨ hasItsStations g th = true) ∧
    ((g.phase = .PlacingStations ∨ g.phase = .PlacingRouteIce) ∨ hasItsRouteIce g th = true) ∧
    ((g.phase = .PlacingStations ∨ g.phase = .PlacingRouteIce ∨ g.phase = .PlacingGroundIce) ∨
      hasItsGroundIce g th = true) ∧
    ((g.phase = .PlacingStations ∨ g.phase = .PlacingRouteIce ∨ g.phase = .PlacingGroundIce ∨
      g.phase = .PlacingObstacles) ∨ hasItsObstacles g th = true) := by
  have e : groundsHaveTheirNumber g th = (decide (Quint.Set.size g.stations ≤ STATIONS) &&
      decide (Quint.Set.size g.routeIce ≤ ICE) && decide (Quint.Set.size g.groundIce ≤ GROUND_ICE th) &&
      decide (Quint.Set.size g.obstacles ≤ obstacleCount g th) &&
      (decide (g.phase = .PlacingStations) || hasItsStations g th) &&
      (Quint.Set.mem g.phase (Quint.Set.ofList [.PlacingStations, .PlacingRouteIce]) || hasItsRouteIce g th) &&
      (Quint.Set.mem g.phase (Quint.Set.ofList [.PlacingStations, .PlacingRouteIce, .PlacingGroundIce]) ||
        hasItsGroundIce g th) &&
      (Quint.Set.mem g.phase (Quint.Set.ofList [.PlacingStations, .PlacingRouteIce, .PlacingGroundIce,
        .PlacingObstacles]) || hasItsObstacles g th)) := by cases th; rfl
  rw [e]
  simp only [Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq, Quint.Set.mem_eq_true, Quint.Set.mem_ofList,
    List.mem_cons, List.not_mem_nil, or_false, and_assoc]

/-- A ground that stops with its number, or with no room left, has the right number of cells. -/
theorem right_number {s all : Std.ExtTreeSet Position compare} {n : Int} (hs : ∀ p ∈ s, p ∈ all)
    (hn : Quint.Set.size s ≤ n) (h : n ≤ Quint.Set.size s ∨ Quint.Set.exclude all s = Quint.Set.ofList []) :
    Quint.Set.size s = smaller n (Quint.Set.size all) := by
  have h1 := Quint.Set.size_le_of_subseteq hs
  unfold smaller
  simp only [decide_eq_true_eq]
  rcases h with h | h
  · split <;> omega
  · have h2 := Quint.Set.size_le_of_subseteq (s := all) (t := s) fun p hp => Classical.byContradiction fun hn => by
      have : p ∈ Quint.Set.exclude all s := (Quint.Set.mem_exclude _ _ _).mpr ⟨hp, hn⟩
      rw [h] at this; simp at this
    split <;> omega

theorem isSound_entry {g : Generation} (hp : g.phase = .ChoosingEntry) : isSound g th = true ↔
    isBare g = true ∧ g.route = [] ∧ g.bridge = none ∧ g.crossed = Quint.Set.ofList [] := by
  have e : isSound g th = (isBare g && decide (g.route = []) && decide (g.bridge = none) &&
      decide (g.crossed = Quint.Set.ofList [])) := by cases th; unfold isSound; rw [hp]
  rw [e]
  simp only [Bool.and_eq_true, decide_eq_true_eq, and_assoc]

theorem isSound_walking {g : Generation} (hp : g.phase = .Walking) : isSound g th = true ↔
    isBare g = true ∧ startsWell g th = true ∧ (g.bridge = none → ¬ visitsEveryLine g.route th = true) ∧
      (g.bridge = none → g.failedWalks < MAX_WALKS) ∧ (g.bridge ≠ none → g.failedBridgeWalks < MAX_BRIDGE_WALKS) := by
  have e : isSound g th = (isBare g && startsWell g th && (!decide (g.bridge = none) || !visitsEveryLine g.route th) &&
      if decide (g.bridge = none) = true then decide (g.failedWalks < MAX_WALKS)
      else decide (g.failedBridgeWalks < MAX_BRIDGE_WALKS)) := by
    cases th; unfold isSound; rw [hp]
  rw [e]
  by_cases hb : g.bridge = none <;> simp [hb, and_assoc]

theorem isSound_exit {g : Generation} (hp : g.phase = .ChoosingExit) : isSound g th = true ↔
    isBare g = true ∧ startsWell g th = true ∧ 2 ≤ length g.route ∧ isBoundary (last g.route) th = true ∧
      hasCrossedBothWays g = true := by
  have e : isSound g th = (isBare g && startsWell g th && decide (length g.route ≥ 2) &&
      isBoundary (last g.route) th && hasCrossedBothWays g) := by
    cases th; unfold isSound; rw [hp]
  rw [e]
  simp only [Bool.and_eq_true, decide_eq_true_eq, and_assoc, ge_iff_le]

theorem isSound_placed {g : Generation}
    (hp : g.phase ≠ .ChoosingEntry ∧ g.phase ≠ .Walking ∧ g.phase ≠ .ChoosingExit) : isSound g th = true ↔
    joinsTheEnds g th = true ∧ hasCrossedBothWays g = true ∧ isWellPlaced g th = true ∧
      groundsComeInOrder g = true ∧ (∀ p ∈ g.rails, p ∈ innerCells g) ∧ onlyHasTheGroundAskedFor g th = true ∧
      groundsHaveTheirNumber g th = true := by
  have e : isSound g th = (joinsTheEnds g th && hasCrossedBothWays g && isWellPlaced g th && groundsComeInOrder g &&
      Quint.Set.subseteq g.rails (innerCells g) && onlyHasTheGroundAskedFor g th && groundsHaveTheirNumber g th) := by
    obtain ⟨h1, h2, h3⟩ := hp
    cases th; unfold isSound
    split
    · exact absurd ‹_› h1
    · exact absurd ‹_› h2
    · exact absurd ‹_› h3
    · rfl
  rw [e]
  simp only [Bool.and_eq_true, Quint.Set.subseteq_eq_true, and_assoc]

theorem sound_startSeed (g : Generation) (n a b : Int)
    (h : g = { startSeed n with failedBridgeWalks := a, failedWalks := b }) : isSound g th = true := by
  subst h
  rw [isSound_entry th rfl, isBare_iff]
  exact ⟨⟨rfl, rfl, rfl, rfl, rfl⟩, rfl, rfl, rfl⟩

/-- The bridge of a finished route is on it. -/
theorem bridge_on_route {g : Generation} (h : joinsTheEnds g th = true) (hc : hasCrossedBothWays g = true) {p : Position}
    (hb : g.bridge = some p) : p ∈ g.route := by
  refine (route_track_bridge (r := g.route) (c := g.crossed) h (fun a => ?_) hb).1
  rw [(hasCrossedBothWays_iff g).mp hc (by simp [hb])]
  cases a <;> simp

/-- The same route with other grounds. -/
theorem sound_ground {g g' : Generation}
    (hp : g'.phase ≠ .ChoosingEntry ∧ g'.phase ≠ .Walking ∧ g'.phase ≠ .ChoosingExit)
    (h : joinsTheEnds g th = true) (hc : hasCrossedBothWays g = true)
    (e : g'.bridge = g.bridge ∧ g'.entry = g.entry ∧ g'.exit = g.exit ∧ g'.route = g.route ∧ g'.crossed = g.crossed)
    (hw : isWellPlaced g' th = true) (ho : groundsComeInOrder g' = true) (hr : ∀ p ∈ g'.rails, p ∈ innerCells g)
    (ha : onlyHasTheGroundAskedFor g' th = true ∧ groundsHaveTheirNumber g' th = true) :
    isSound g' th = true := by
  obtain ⟨e1, e2, e3, e4, e5⟩ := e
  refine (isSound_placed th hp).mpr ⟨?_, ?_, hw, ho, fun p hp => ?_, ha⟩
  · rw [joinsTheEnds_iff, startsWell_iff, isAWalk_iff] at h ⊢
    rw [e1, e2, e3, e4, e5]; exact h
  · rw [hasCrossedBothWays_iff] at hc ⊢; rw [e1, e5]; exact hc
  · have := hr p hp
    rw [mem_innerCells] at this ⊢; rw [e1, e4]; exact this

theorem mem_add {s : Std.ExtTreeSet Position compare} {x p : Position}
    (h : p ∈ Quint.Set.union s (Quint.Set.ofList [x])) : p ∈ s ∨ p = x := by
  simpa using h

theorem size_add {s : Std.ExtTreeSet Position compare} {x : Position} {n : Int} (h : Quint.Set.size s < n) :
    Quint.Set.size (Quint.Set.union s (Quint.Set.ofList [x])) ≤ n := by
  have : Std.ExtTreeSet.size (Quint.Set.union s (Quint.Set.ofList [x])) ≤ _ := Std.ExtTreeSet.size_union_le_size_add_size
  have h1 := Quint.Set.size_ofList (l := [x]) (by simp)
  simp only [Quint.Set.size_eq, List.length_singleton] at h h1 ⊢
  omega

/-- A ground only takes a cell while it has less than its number: when none is asked for, it takes none. -/
theorem none_asked {s : Std.ExtTreeSet Position compare} {n : Int} (h : Quint.Set.size s < n) : n ≠ 0 := by
  have := Quint.Set.size_nonneg s
  omega

theorem GROUND_ICE_off (h : ICE = 0) : GROUND_ICE th = 0 := by
  have e : GROUND_ICE th = Quint.Int.div (ICE + 1) 2 := by cases th; rfl
  rw [e, h]; rfl

theorem obstacleCount_off (g : Generation) (h : OBSTACLE_PERCENT = 0) : obstacleCount g th = 0 := by
  have e : obstacleCount g th = Quint.Int.div (2 * Quint.Set.size (groundCells g th) * OBSTACLE_PERCENT + 100) 200 := by
    cases th; rfl
  rw [e]
  generalize Quint.Set.size (groundCells g th) = n
  rw [h, Int.mul_zero]; rfl

/-- A generation without ground has no more than its number. -/
theorem bare_number {g : Generation} (h0 : 0 ≤ STATIONS ∧ 0 ≤ ICE ∧ 0 ≤ OBSTACLE_PERCENT) (hb : isBare g = true)
    (hp : g.phase = .PlacingStations) : groundsHaveTheirNumber g th = true := by
  obtain ⟨b1, b2, b3, b4, -⟩ := (isBare_iff g).mp hb
  have e1 : GROUND_ICE th = Quint.Int.div (ICE + 1) 2 := by cases th; rfl
  have e2 : obstacleCount g th = Quint.Int.div (2 * Quint.Set.size (groundCells g th) * OBSTACLE_PERCENT + 100) 200 := by
    cases th; rfl
  have h1 := Int.mul_nonneg (Int.mul_nonneg (by omega : (0 : Int) ≤ 2) (Quint.Set.size_nonneg (groundCells g th))) h0.2.2
  have hz : Quint.Set.size (Quint.Set.ofList [] : Std.ExtTreeSet Position compare) = 0 := rfl
  rw [groundsHaveTheirNumber_iff, b1, b2, b3, b4, hz, e1, e2]
  exact ⟨⟨h0.1, h0.2.1, Int.tdiv_nonneg (by omega) (by omega), Int.tdiv_nonneg (by omega) (by omega)⟩,
    Or.inl hp, Or.inl (Or.inl hp), Or.inl (Or.inl hp), Or.inl (Or.inl hp)⟩

/-- Before the grounds, only a bridge that was asked for can be there. -/
theorem bare_asked {g : Generation} (hb : isBare g = true) (h : ∀ p, g.bridge = some p → WANTS_BRIDGE th = true) :
    onlyHasTheGroundAskedFor g th = true := by
  obtain ⟨b1, b2, b3, b4, -⟩ := (isBare_iff g).mp hb
  refine (onlyHasTheGroundAskedFor_iff th g).mpr ⟨fun _ => b1, fun _ => ⟨b2, b3⟩, fun _ => b4, fun hB => ?_⟩
  cases e : g.bridge with
  | none => rfl
  | some p => exact absurd ((WANTS_BRIDGE_iff th).mp (h p e)).1 (by simp [hB])

/-- A sound generation keeps the rules of the route and of the grounds. -/
theorem sound_rules {g : Generation} (h : isSound g th = true) :
    isContinuous g.route th = true ∧ onlyMeetsItselfOnTheBridge g = true ∧ isWellPlaced g th = true ∧
      onlyHasTheGroundAskedFor g th = true := by
  have walk : startsWell g th = true → isContinuous g.route th = true ∧ onlyMeetsItselfOnTheBridge g = true := by
    intro hs
    have hw := (startsWell_iff.mp hs).2.2
    have e : isAWalk g th = (decide (g.route ≠ []) && decide (nth g.route 0 = g.entry.position) &&
        isContinuous g.route th && onlyMeetsItselfOnTheBridge g) := by cases th; rfl
    rw [e] at hw
    simp only [Bool.and_eq_true] at hw
    exact ⟨hw.1.2, hw.2⟩
  have bare : isBare g = true → (∀ p, g.bridge = some p → p ∈ BRIDGE_SITES th) → isWellPlaced g th = true := by
    intro hb hs
    obtain ⟨b1, b2, b3, b4, -⟩ := (isBare_iff g).mp hb
    rw [isWellPlaced_iff, b1, b2, b3, b4]
    simpa using hs
  by_cases h1 : g.phase = .ChoosingEntry
  · obtain ⟨hb, hr, hn, hc⟩ := (isSound_entry th h1).mp h
    refine ⟨?_, ?_, bare hb (by simp [hn]), bare_asked th hb (by simp [hn])⟩
    · rw [hr]; cases th; rfl
    · unfold onlyMeetsItselfOnTheBridge crossingsOf; rw [hr, hc]; rfl
  by_cases h2 : g.phase = .Walking
  · obtain ⟨hb, hs, -⟩ := (isSound_walking th h2).mp h
    have hB := (startsWell_iff.mp hs).2.1
    exact ⟨(walk hs).1, (walk hs).2, bare hb fun p hp => (hB p hp).1, bare_asked th hb fun p hp => (hB p hp).2⟩
  by_cases h3 : g.phase = .ChoosingExit
  · obtain ⟨hb, hs, -⟩ := (isSound_exit th h3).mp h
    have hB := (startsWell_iff.mp hs).2.1
    exact ⟨(walk hs).1, (walk hs).2, bare hb fun p hp => (hB p hp).1, bare_asked th hb fun p hp => (hB p hp).2⟩
  · obtain ⟨hj, -, hw, -, -, ha, -⟩ := (isSound_placed th ⟨h1, h2, h3⟩).mp h
    have hs := (joinsTheEnds_iff.mp hj).1
    exact ⟨(walk hs).1, (walk hs).2, hw, ha⟩

end

end generator

/-! ## The proof -/

veil module generator

#gen_steps

section

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

/-- What the spec assumes of its options. -/
theorem options_allowed (h : (relationalTransitionSystem OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS
    MAX_WALKS ROWS SEED_TRIES SPARE_RAILS COLUMNS STATIONS ICE).assumptions th) :
    ((0 < ROWS ∧ 0 < COLUMNS) ∧ 2 ≤ ROWS * COLUMNS) ∧ (0 ≤ STATIONS ∧ 0 ≤ ICE ∧ 0 ≤ OBSTACLE_PERCENT) ∧
      3 ≤ MIN_BRIDGE_SIZE := by
  have h' : ((ROWS > 0 ∧ COLUMNS > 0) ∧ ROWS * COLUMNS ≥ 2) ∧ ((STATIONS ≥ 0 ∧ ICE ≥ 0) ∧ OBSTACLE_PERCENT ≥ 0) ∧
      MIN_BRIDGE_SIZE ≥ 3 := h
  omega

/-- A walk that goes on without a bridge has not seen every line. -/
theorem advance_misses_a_line {g : Generation} {m : Move} (h2 : 2 ≤ ROWS * COLUMNS) (hw : isAWalk g th = true)
    (hm : m ∈ movesFrom g th) (hv : g.bridge = none → ¬ visitsEveryLine g.route th = true)
    (hf : ¬ isFinished (goOn g m) th = true) (hb : g.bridge = none) : ¬ visitsEveryLine (goOn g m).route th = true := by
  intro hv'
  obtain ⟨d, ⟨h1, h3, h4, rfl⟩ | ⟨h1, -⟩⟩ := (mem_movesFrom th _ m).mp hm
  · have hw' := walk_plain (g := g) (r := g.route) (c := g.crossed) hw h1 h3 h4
    have e : ∀ g' : Generation, isFinished g' th = (hasCrossedBothWays g' &&
        decide (Quint.List.length g'.route ≥ MIN_ROUTE_LENGTH th) && visitsEveryLine g'.route th && isBoundary (last g'.route) th) := by
      intro g'; cases th; rfl
    rw [e] at hf
    simp only [Bool.and_eq_true, decide_eq_true_eq] at hf
    refine hf ⟨⟨⟨(hasCrossedBothWays_iff _).mpr fun h => absurd hb h, walk_long_enough h2 hw' hv'⟩, hv'⟩, ?_⟩
    have := last_line_on_edge (g := g) (r := g.route) (c := g.crossed) hw (hv hb) hv'
    change isBoundary (last (g.route ++ [move (last g.route) d])) th = true
    rwa [last_append]
  · rw [hb] at h1; cases h1

/-- A walk that has seen every line can stop, unless it still has to cross its bridge. -/
theorem sound_lines {g : Generation} (h2 : 2 ≤ ROWS * COLUMNS) (h : isSound g th = true) (hr : g.route ≠ [])
    (hv : visitsEveryLine g.route th = true) :
    Quint.List.length g.route ≥ MIN_ROUTE_LENGTH th ∧ (g.bridge = none → isBoundary (last g.route) th = true) := by
  have long : startsWell g th = true → Quint.List.length g.route ≥ MIN_ROUTE_LENGTH th := fun hs =>
    walk_long_enough (g := g) (r := g.route) (c := g.crossed) h2 (startsWell_iff.mp hs).2.2 hv
  by_cases h1 : g.phase = .ChoosingEntry
  · exact absurd ((isSound_entry th h1).mp h).2.1 hr
  by_cases h3 : g.phase = .Walking
  · obtain ⟨-, hs, hn, -⟩ := (isSound_walking th h3).mp h
    exact ⟨long hs, fun hb => absurd hv (hn hb)⟩
  by_cases h4 : g.phase = .ChoosingExit
  · obtain ⟨-, hs, -, hbd, -⟩ := (isSound_exit th h4).mp h
    exact ⟨long hs, fun _ => hbd⟩
  · obtain ⟨hj, -⟩ := (isSound_placed th ⟨h1, h3, h4⟩).mp h
    refine ⟨long (joinsTheEnds_iff.mp hj).1, fun _ => (isBoundary_iff th _).mpr ⟨g.exit.side, ?_⟩⟩
    rw [← route_ex_last (r := g.route) (c := g.crossed) hj]
    exact route_ex_out (r := g.route) (c := g.crossed) hj

/-- When a ground gives way to the next one, it has its number. -/
theorem next_number {g : Generation} (hj : joinsTheEnds g th = true) (hw : isWellPlaced g th = true)
    (hk : groundsHaveTheirNumber g th = true) (h : ¬ phaseAfterGround g th = g.phase) :
    groundsHaveTheirNumber { g with phase := phaseAfterGround g th } th = true := by
  rw [groundsHaveTheirNumber_iff] at hk ⊢
  rw [isWellPlaced_iff] at hw
  obtain ⟨hmax, k1, k2, k3, k4⟩ := hk
  have hin : ∀ p, p ∈ g.route ∧ p ≠ g.entry.position ∧ p ≠ g.exit.position ∧ g.bridge ≠ some p → p ∈ innerCells g := by
    intro p hp
    rw [mem_innerCells, route_first (r := g.route) (c := g.crossed) hj, ← route_ex_last (r := g.route) (c := g.crossed) hj]
    exact hp
  refine ⟨hmax, ?_⟩
  dsimp only
  rcases phaseAfterGround_next th g h with ⟨hp, e, hs⟩ | ⟨hp, e, hs⟩ | ⟨hp, e, hs⟩ | ⟨hp, e, hs⟩ <;> rw [e]
  · refine ⟨Or.inr ?_, Or.inl (by simp), Or.inl (by simp), Or.inl (by simp)⟩
    exact (hasItsStations_iff th _).mpr (right_number (fun p hm => hin p
      ⟨(hw.1 p hm).1, (hw.1 p hm).2.1, (hw.1 p hm).2.2.1, (hw.1 p hm).2.2.2.1⟩) hmax.1 hs)
  · refine ⟨Or.inr (k1.resolve_left (by simp [hp])), Or.inr ?_, Or.inl (by simp), Or.inl (by simp)⟩
    refine (hasItsRouteIce_iff th _).mpr (right_number (fun p hm => ?_) hmax.2.1 hs)
    obtain ⟨i1, i2, i3, i4, i5⟩ := hw.2.1 p hm
    simp only [Quint.Set.mem_exclude, Quint.Set.mem_filter]
    exact ⟨⟨hin p ⟨i1, i2, i3, i4⟩, i5⟩, fun h' => (hw.1 p h').2.2.2.2 hm⟩
  · refine ⟨Or.inr (k1.resolve_left (by simp [hp])), Or.inr (k2.resolve_left (by simp [hp])), Or.inr ?_, Or.inl (by simp)⟩
    rw [groundIceSites_eq] at hs
    exact (hasItsGroundIce_iff th _).mpr (right_number (fun p hm => (mem_groundCells th g p).mpr
      ⟨(hw.2.2.1 p hm).1, (hw.2.2.1 p hm).2.1⟩) hmax.2.2.1 hs)
  · refine ⟨Or.inr (k1.resolve_left (by simp [hp])), Or.inr (k2.resolve_left (by simp [hp])),
      Or.inr (k3.resolve_left (by simp [hp])), Or.inr ?_⟩
    rw [obstacleSites_eq] at hs
    refine (hasItsObstacles_iff th _).mpr (right_number (fun p hm => ?_) hmax.2.2.2 hs)
    exact (Quint.Set.mem_exclude _ _ _).mpr ⟨(mem_groundCells th g p).mpr ⟨(hw.2.2.2.1 p hm).1, (hw.2.2.2.1 p hm).2.1⟩,
      fun h' => (hw.2.2.1 p h').2.2.2 hm⟩

/-- Once every ground is placed, nothing changes their numbers. -/
theorem kept_number {g : Generation} (a : Phase) (r : Std.ExtTreeSet Position compare)
    (hp : g.phase = .CheckingBridge ∨ g.phase = .ImposingRails) (hk : groundsHaveTheirNumber g th = true) :
    groundsHaveTheirNumber { g with phase := a, rails := r } th = true := by
  rw [groundsHaveTheirNumber_iff] at hk ⊢
  obtain ⟨hmax, k1, k2, k3, k4⟩ := hk
  obtain ⟨n1, n2, n3, n4⟩ : g.phase ≠ .PlacingStations ∧ g.phase ≠ .PlacingRouteIce ∧ g.phase ≠ .PlacingGroundIce ∧
      g.phase ≠ .PlacingObstacles := by rcases hp with h | h <;> simp [h]
  exact ⟨hmax, Or.inr ((hasItsStations_iff th _).mpr ((hasItsStations_iff th _).mp (k1.resolve_left n1))),
    Or.inr ((hasItsRouteIce_iff th _).mpr ((hasItsRouteIce_iff th _).mp (k2.resolve_left (by simp [n1, n2])))),
    Or.inr ((hasItsGroundIce_iff th _).mpr ((hasItsGroundIce_iff th _).mp (k3.resolve_left (by simp [n1, n2, n3])))),
    Or.inr ((hasItsObstacles_iff th _).mpr
      ((hasItsObstacles_iff th _).mp (k4.resolve_left (by simp [n1, n2, n3, n4]))))⟩

theorem sound_step (h2 : 2 ≤ ROWS * COLUMNS) (h0 : 0 ≤ STATIONS ∧ 0 ≤ ICE ∧ 0 ≤ OBSTACLE_PERCENT)
    (s s' : State (FieldAbstractType OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
      SPARE_RAILS COLUMNS STATIONS ICE))
    (h : isSound s.gen th = true) (hs : Step th s s') : isSound s'.gen th = true := by
  cases hs with
  | stutter => exact h
  | startBridgeWalkAt x y hx hy hp hB hR hC hf | step_changes_0 x y hx hy hp hB hR hC hf =>
    obtain ⟨hb, -, -, hc⟩ := (isSound_entry th hp).mp h
    have hy' := (mem_BRIDGE_SITES th y).mp hy
    have hx' := (mem_PORTS th x).mp hx
    refine (isSound_walking th rfl).mpr ⟨hb, startsWell_iff.mpr ⟨hx, fun p e => by
      cases e; exact ⟨hy, (WANTS_BRIDGE_iff th).mpr ⟨hB, hR, hC⟩⟩, ?_⟩,
      fun e => (by cases e), fun e => (by cases e), fun _ => hf⟩
    have := walk_start (th := th) (g := { s.gen with entry := x, bridge := some y, phase := .Walking }) hx'.1
      (fun e => hx'.2 (Option.some.inj e ▸ hy'.2 _))
    rwa [← hc] at this
  | startWalkAt x hx hp _ hf | step_changes_1 x hx hp _ hf =>
    obtain ⟨hb, -, hn, hc⟩ := (isSound_entry th hp).mp h
    refine (isSound_walking th rfl).mpr ⟨hb, startsWell_iff.mpr ⟨hx, fun p e => absurd (hn.symm.trans e) (by simp), ?_⟩,
      fun _ => one_cell h2 ((mem_PORTS th x).mp hx).1, fun _ => hf, fun h' => absurd hn h'⟩
    have := walk_start (th := th) (g := { s.gen with entry := x, phase := .Walking }) ((mem_PORTS th x).mp hx).1
      (fun e => absurd (hn.symm.trans e) (by simp))
    rwa [← hc] at this
  | advance m hp hm | step_changes_2 m hp hm =>
    obtain ⟨hb, hs, hv, hw1, hw2⟩ := (isSound_walking th hp).mp h
    obtain ⟨h1, h3, hw⟩ := startsWell_iff.mp hs
    obtain ⟨r, c, e, hw', hl⟩ := goOn_walk (g := s.gen) (r := s.gen.route) (c := s.gen.crossed) th hw hm
    change goOn s.gen m = _ at e
    dsimp only
    rw [take_eq]
    have hs' : ∀ a, startsWell { goOn s.gen m with phase := a } th = true := by
      intro a
      rw [e, startsWell_iff]
      refine ⟨h1, h3, ?_⟩
      rw [isAWalk_iff] at hw' ⊢; exact hw'
    by_cases hf : isFinished (goOn s.gen m) th = true
    · rw [ite_eq_left hf]
      obtain ⟨hc, hbd⟩ := isFinished_ends th _ hf
      exact (isSound_exit th rfl).mpr ⟨hb, hs' _, by rw [e]; exact hl, hbd, hc⟩
    · rw [ite_eq_right hf]
      exact (isSound_walking th rfl).mpr ⟨hb, hs' _, fun hn => advance_misses_a_line th h2 hw hm hv hf (by
        rw [e] at hn; exact hn), by rw [e]; exact hw1, by rw [e]; exact hw2⟩
  | giveUpWalk | step_changes_3 => exact sound_startSeed th _ _ _ _ rfl
  | fallBackFrom x hx hp _ _ hcorner | step_changes_4 x hx hp _ _ hcorner =>
    obtain ⟨hb, -, hn, hc⟩ := (isSound_entry th hp).mp h
    obtain ⟨hw, hl, hbd⟩ := fallback_walk (g := { s.gen with entry := x, phase := .ChoosingExit }) th hn
      ((mem_PORTS th x).mp hx).1 hcorner h2
    refine (isSound_exit th rfl).mpr ⟨hb, startsWell_iff.mpr ⟨hx, fun p e => absurd (hn.symm.trans e) (by simp), ?_⟩, hl, hbd,
      (hasCrossedBothWays_iff _).mpr fun h' => absurd hn h'⟩
    rwa [← hc] at hw
  | leaveBy x hx hp hat | step_changes_5 x hx hp hat =>
    obtain ⟨hb, hs, hl, -, hc⟩ := (isSound_exit th hp).mp h
    obtain ⟨b1, b2, b3, b4, b5⟩ := (isBare_iff _).mp hb
    obtain ⟨h1, h3, hw⟩ := startsWell_iff.mp hs
    refine (isSound_placed th (by simp)).mpr ⟨joinsTheEnds_iff.mpr ⟨startsWell_iff.mpr ⟨h1, h3, ?_⟩, hl, hat⟩, hc, ?_, ?_, ?_,
      bare_asked th hb fun p hp => (h3 p hp).2, bare_number th h0 hb rfl⟩
    · rw [isAWalk_iff] at hw ⊢; exact hw
    · rw [isWellPlaced_iff]; dsimp only; rw [b1, b2, b3, b4]; simpa using fun p hp => (h3 p hp).1
    · rw [groundsComeInOrder_iff]; exact ⟨fun _ => b2, fun _ => b4⟩
    · dsimp only; rw [b5]; simp
  | placeStation x _ hp hn hx | step_changes_6 x _ hp hn hx =>
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th (by simp [hp])).mp h
    refine sound_ground th (by simp [hp]) hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ hr ?_
    · rw [isWellPlaced_iff] at hw ⊢
      refine ⟨fun p hm => ?_, hw.2⟩
      rcases mem_add hm with hm | rfl
      · exact hw.1 p hm
      · have := mem_innerCells.mp ((Quint.Set.mem_exclude _ _ _).mp hx).1
        rw [route_first (r := s.gen.route) (c := s.gen.crossed) hj,
          ← route_ex_last (r := s.gen.route) (c := s.gen.crossed) hj] at this
        refine ⟨this.1, this.2.1, this.2.2.1, this.2.2.2, ?_⟩
        dsimp only
        rw [((groundsComeInOrder_iff _).mp ho).1 hp]; simp
    · rw [groundsComeInOrder_iff] at ho ⊢; exact ho
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢
      rw [groundsHaveTheirNumber_iff] at hk ⊢
      exact ⟨⟨fun h0 => absurd h0 (none_asked hn), ha.2⟩, ⟨size_add hn, hk.1.2⟩, Or.inl hp, Or.inl (Or.inl hp),
        Or.inl (Or.inl hp), Or.inl (Or.inl hp)⟩
  | placeRouteIce x _ hp hn hx | step_changes_7 x _ hp hn hx =>
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th (by simp [hp])).mp h
    refine sound_ground th (by simp [hp]) hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ hr ?_
    · rw [isWellPlaced_iff] at hw ⊢
      unfold routeIceSites at hx
      simp only [Quint.Set.mem_exclude, Quint.Set.mem_filter] at hx
      obtain ⟨⟨⟨hx1, hx2⟩, hx3⟩, -⟩ := hx
      refine ⟨fun p hm => ⟨(hw.1 p hm).1, (hw.1 p hm).2.1, (hw.1 p hm).2.2.1, (hw.1 p hm).2.2.2.1, fun h' => ?_⟩,
        fun p hm => ?_, hw.2.2⟩
      · rcases mem_add h' with h' | rfl
        · exact (hw.1 p hm).2.2.2.2 h'
        · exact hx3 hm
      · rcases mem_add hm with hm | rfl
        · exact hw.2.1 p hm
        · have := mem_innerCells.mp hx1
          rw [route_first (r := s.gen.route) (c := s.gen.crossed) hj,
            ← route_ex_last (r := s.gen.route) (c := s.gen.crossed) hj] at this
          exact ⟨this.1, this.2.1, this.2.2.1, this.2.2.2, hx2⟩
    · rw [groundsComeInOrder_iff] at ho ⊢; exact ⟨fun h' => absurd (hp.symm.trans h') (by simp), ho.2⟩
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢
      rw [groundsHaveTheirNumber_iff] at hk ⊢
      exact ⟨⟨ha.1, fun h0 => absurd h0 (none_asked hn), ha.2.2⟩, ⟨hk.1.1, size_add hn, hk.1.2.2⟩, hk.2.1.imp_right fun h' =>
        (hasItsStations_iff th _).mpr ((hasItsStations_iff th _).mp h'), Or.inl (Or.inr hp),
        Or.inl (Or.inr (Or.inl hp)), Or.inl (Or.inr (Or.inl hp))⟩
  | placeGroundIce x _ hp hn hx | step_changes_8 x _ hp hn hx =>
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th (by simp [hp])).mp h
    refine sound_ground th (by simp [hp]) hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ hr ?_
    · rw [isWellPlaced_iff] at hw ⊢
      refine ⟨hw.1, hw.2.1, fun p hm => ?_, hw.2.2.2⟩
      rcases mem_add hm with hm | rfl
      · exact hw.2.2.1 p hm
      · have := (mem_groundIceSites th s.gen p hx)
        refine ⟨this.1, this.2, fun e => this.2 (bridge_on_route th hj hc e), ?_⟩
        dsimp only
        rw [((groundsComeInOrder_iff _).mp ho).2 (by rw [hp]; simp)]; simp
    · rw [groundsComeInOrder_iff] at ho ⊢; exact ho
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢
      rw [groundsHaveTheirNumber_iff] at hk ⊢
      exact ⟨⟨ha.1, fun h0 => absurd (GROUND_ICE_off th h0) (none_asked hn), ha.2.2⟩,
        ⟨hk.1.1, hk.1.2.1, size_add hn, hk.1.2.2.2⟩, hk.2.1.imp_right fun h' =>
        (hasItsStations_iff th _).mpr ((hasItsStations_iff th _).mp h'), hk.2.2.1.imp_right fun h' =>
        (hasItsRouteIce_iff th _).mpr ((hasItsRouteIce_iff th _).mp h'),
        Or.inl (Or.inr (Or.inr hp)), Or.inl (Or.inr (Or.inr (Or.inl hp)))⟩
  | placeObstacle x _ hp hn hx | step_changes_9 x _ hp hn hx =>
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th (by simp [hp])).mp h
    have hx' := mem_obstacleSites th s.gen x hx
    refine sound_ground th (by simp [hp]) hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ hr ?_
    · rw [isWellPlaced_iff] at hw ⊢
      refine ⟨hw.1, hw.2.1, fun p hm => ⟨(hw.2.2.1 p hm).1, (hw.2.2.1 p hm).2.1, (hw.2.2.1 p hm).2.2.1, fun h' => ?_⟩,
        fun p hm => ?_, hw.2.2.2.2⟩
      · rcases mem_add h' with h' | rfl
        · exact (hw.2.2.1 p hm).2.2.2 h'
        · exact hx'.2.2 hm
      · rcases mem_add hm with hm | rfl
        · exact hw.2.2.2.1 p hm
        · exact ⟨hx'.1, hx'.2.1, fun e => hx'.2.1 (bridge_on_route th hj hc e)⟩
    · rw [groundsComeInOrder_iff] at ho ⊢
      exact ⟨ho.1, fun h' => absurd h' (by dsimp only; rw [hp]; simp)⟩
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢
      rw [groundsHaveTheirNumber_iff] at hk ⊢
      exact ⟨⟨ha.1, ha.2.1, fun h0 => absurd (obstacleCount_off th s.gen h0) (none_asked hn), ha.2.2.2⟩,
        ⟨hk.1.1, hk.1.2.1, hk.1.2.2.1, size_add hn⟩, hk.2.1.imp_right fun h' =>
        (hasItsStations_iff th _).mpr ((hasItsStations_iff th _).mp h'), hk.2.2.1.imp_right fun h' =>
        (hasItsRouteIce_iff th _).mpr ((hasItsRouteIce_iff th _).mp h'), hk.2.2.2.1.imp_right fun h' =>
        (hasItsGroundIce_iff th _).mpr ((hasItsGroundIce_iff th _).mp h'),
        Or.inl (Or.inr (Or.inr (Or.inr hp)))⟩
  | imposeRail x hp _ hx | step_changes_10 x hp _ hx =>
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th (by simp [hp])).mp h
    refine sound_ground th (by simp [hp]) hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ (fun p hm => ?_) ?_
    · rw [isWellPlaced_iff] at hw ⊢; exact hw
    · rw [groundsComeInOrder_iff] at ho ⊢; exact ho
    · rcases mem_add hm with hm | rfl
      · exact hr p hm
      · exact ((Quint.Set.mem_exclude _ _ _).mp hx).1
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢
      exact ⟨ha, kept_number th _ _ (Or.inr hp) hk⟩
  | finishGround hp | step_changes_11 hp =>
    obtain ⟨h1, h3, h4⟩ : (s.gen.phase ≠ .ChoosingEntry ∧ s.gen.phase ≠ .Walking ∧ s.gen.phase ≠ .ChoosingExit) ∧
        (phaseAfterGround s.gen th ≠ .ChoosingEntry ∧ phaseAfterGround s.gen th ≠ .Walking ∧
          phaseAfterGround s.gen th ≠ .ChoosingExit) ∧
        (phaseAfterGround s.gen th ≠ .PlacingStations ∧
          (phaseAfterGround s.gen th ∈ (Quint.Set.ofList [.PlacingStations, .PlacingRouteIce, .PlacingGroundIce] :
            Std.ExtTreeSet Phase compare) →
            s.gen.phase ∈ (Quint.Set.ofList [.PlacingStations, .PlacingRouteIce, .PlacingGroundIce] :
              Std.ExtTreeSet Phase compare))) := by
      rcases phaseAfterGround_next th s.gen hp with ⟨h, e, -⟩ | ⟨h, e, -⟩ | ⟨h, e, -⟩ | ⟨h, e, -⟩ <;> rw [h, e] <;> simp
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th h1).mp h
    refine sound_ground th h3 hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ hr ⟨?_, next_number th hj hw hk hp⟩
    · rw [isWellPlaced_iff] at hw ⊢; exact hw
    · rw [groundsComeInOrder_iff] at ho ⊢; exact ⟨fun h' => absurd h' h4.1, fun h' => ho.2 (h4.2 h')⟩
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢; exact ha
  | keepOrReseed_12 | step_changes_12 => exact sound_startSeed th _ _ _ _ rfl
  | keepOrReseed_13 hp | step_changes_13 hp =>
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th (by simp [hp])).mp h
    refine sound_ground th (by simp) hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ hr ?_
    · rw [isWellPlaced_iff] at hw ⊢; exact hw
    · rw [groundsComeInOrder_iff]; exact ⟨fun h' => absurd h' (by simp), fun h' => absurd h' (by simp)⟩
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢
      exact ⟨ha, kept_number th _ _ (Or.inl hp) hk⟩
  | finishRails hp | step_changes_14 hp =>
    obtain ⟨hj, hc, hw, ho, hr, ha, hk⟩ := (isSound_placed th (by simp [hp])).mp h
    refine sound_ground th (by simp) hj hc ⟨rfl, rfl, rfl, rfl, rfl⟩ ?_ ?_ hr ?_
    · rw [isWellPlaced_iff] at hw ⊢; exact hw
    · rw [groundsComeInOrder_iff]; exact ⟨fun h' => absurd h' (by simp), fun h' => absurd h' (by simp)⟩
    · rw [onlyHasTheGroundAskedFor_iff] at ha ⊢
      exact ⟨ha, kept_number th _ _ (Or.inr hp) hk⟩

end

theorem everyStepIsSound_holds : holds% everyStepIsSound := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  refine reachable_induction (fun (th : Theory OP BR MB MBW MW R ST SR C STN I) s => isSound s.gen th = true) ?_ ?_ th st h
  · intro th s _ hi
    cases hi
    exact sound_startSeed th _ _ _ _ rfl
  · intro th s s' ha hP hs
    obtain ⟨⟨-, h2⟩, h0, -⟩ := options_allowed th ha
    exact sound_step th h2 h0 s s' hP hs

theorem routeIsContinuous_holds : holds% routeIsContinuous := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  exact (sound_rules th (everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h)).1

theorem routeOnlyMeetsItselfOnTheBridge_holds : holds% routeOnlyMeetsItselfOnTheBridge := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  exact (sound_rules th (everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h)).2.1

theorem groundIsWellPlaced_holds : holds% groundIsWellPlaced := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  exact (sound_rules th (everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h)).2.2.1

theorem routeSolvesThePuzzle_holds : holds% routeSolvesThePuzzle := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  show st.gen.phase = .Done → isSolved (puzzleOf st.gen) (trackAlong st.gen.route st.gen.entry st.gen.exit) th = true
  intro hp
  have hs : isSound st.gen th = true := everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h
  obtain ⟨hj, hc, hw, -, hr, -⟩ := (isSound_placed th (by simp [hp])).mp hs
  exact route_solved th hj hc hw hr

theorem railsAreEnough_holds : holds% railsAreEnough := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  show st.gen.phase = .ImposingRails → hasASingleSolution { st.gen with rails := innerCells st.gen } th = true
  intro hp
  have hs : isSound st.gen th = true := everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h
  obtain ⟨hj, hc, hw, -⟩ := (isSound_placed th (by simp [hp])).mp hs
  refine single_solution th (g := { st.gen with rails := innerCells st.gen }) ?_ hc ?_ rfl
  · rw [joinsTheEnds_iff, startsWell_iff, isAWalk_iff] at hj ⊢; exact hj
  · rw [isWellPlaced_iff] at hw ⊢; exact hw

theorem onlyTheGroundAskedFor_holds : holds% onlyTheGroundAskedFor := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  exact (sound_rules th (everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h)).2.2.2

/-- A walk only stops on the edge of the board, so it can leave. -/
theorem routeCanLeaveTheBoard_holds : holds% routeCanLeaveTheBoard := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have H : st.gen.phase = .ChoosingExit → portsAt (last st.gen.route) th ≠ Quint.Set.ofList [] := by
    intro hp
    have hs : isSound st.gen th = true := everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h
    obtain ⟨-, hs, -, hbd, -⟩ := (isSound_exit th hp).mp hs
    obtain ⟨d, hd⟩ := (isBoundary_iff th _).mp hbd
    have hi := walk_inside (r := st.gen.route) (c := st.gen.crossed) (startsWell_iff.mp hs).2.2 _
      (walk_last_mem (r := st.gen.route) (c := st.gen.crossed) (startsWell_iff.mp hs).2.2)
    have : (⟨last st.gen.route, d⟩ : Endpoint) ∈ portsAt (last st.gen.route) th :=
      (mem_portsAt th _ _).mpr ⟨(mem_PORTS th _).mpr ⟨hi, hd⟩, rfl⟩
    intro e
    rw [e] at this
    simp at this
  exact H

theorem endpointsOpenOutside_holds : holds% endpointsOpenOutside := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have H : st.gen.phase = .Done → (((st.gen.entry ∈ PORTS th ∧ st.gen.exit ∈ PORTS th) ∧
      st.gen.entry.position = Quint.List.nth st.gen.route 0) ∧ st.gen.exit.position = last st.gen.route) ∧
      st.gen.entry.position ≠ st.gen.exit.position := by
    intro hp
    have hs : isSound st.gen th = true := everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h
    have hj : joinsTheEnds (withRoute st.gen st.gen.route st.gen.crossed) th = true :=
      ((isSound_placed th (by simp [hp])).mp hs).1
    exact ⟨⟨⟨⟨route_entry hj, ((mem_portsAt th _ _).mp (route_exit hj)).1⟩, (route_first hj).symm⟩, route_ex_last hj⟩,
      route_ends_ne hj⟩
  exact H

theorem bridgeIsCrossedBothWays_holds : holds% bridgeIsCrossedBothWays := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have H : st.gen.phase = .Done ∧ st.gen.bridge ≠ none → ((BR = true ∧ R ≥ MB) ∧ C ≥ MB) ∧
      st.gen.crossed = Quint.Set.ofList [Axis.Vertical, Axis.Horizontal] := by
    rintro ⟨hp, hb⟩
    have hs : isSound st.gen th = true := everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h
    obtain ⟨hj, hc, -⟩ := (isSound_placed th (by simp [hp])).mp hs
    obtain ⟨p, hq⟩ := Option.ne_none_iff_exists'.mp hb
    obtain ⟨h1, h2, h3⟩ := (WANTS_BRIDGE_iff th).mp ((startsWell_iff.mp (joinsTheEnds_iff.mp hj).1).2.1 p hq).2
    exact ⟨⟨⟨h1, h2⟩, h3⟩, (hasCrossedBothWays_iff _).mp hc hb⟩
  exact H

/-- The cells given from the start are the two ends and the rails: all on the route, and off the bridge. -/
theorem forcedCellsFollowTheRoute_holds : holds% forcedCellsFollowTheRoute := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have H : st.gen.phase = .Done →
      (((∀ p ∈ (Quint.Set.ofList [st.gen.entry.position, st.gen.exit.position] : Std.ExtTreeSet Position compare),
          p ∈ Quint.Set.map (puzzleOf st.gen).forcedCells fun forced => forced.position) ∧
        ∀ p ∈ Quint.Set.map (puzzleOf st.gen).forcedCells fun forced => forced.position,
          p ∈ Quint.Set.exclude (cellsOf st.gen.route) (bridgeCells st.gen.bridge)) ∧
        Quint.Set.size (puzzleOf st.gen).forcedCells =
          Quint.Set.size (Quint.Set.map (puzzleOf st.gen).forcedCells fun forced => forced.position)) ∧
      ∀ f ∈ (puzzleOf st.gen).forcedCells, Quint.Set.size f.connections = 2 := by
    intro hp
    have hs : isSound st.gen th = true := everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h
    obtain ⟨hj, -, -, -, hr, -⟩ := (isSound_placed th (by simp [hp])).mp hs
    have hj : joinsTheEnds (withRoute st.gen st.gen.route st.gen.crossed) th = true := hj
    have h2 := route_two hj
    have hgiven : ∀ p, p ∈ Quint.Set.map (puzzleOf st.gen).forcedCells (fun forced => forced.position) ↔
        (p = st.gen.entry.position ∨ p = st.gen.exit.position) ∨ p ∈ st.gen.rails := by
      intro p
      simp only [puzzleOf, Quint.Set.mem_map, Quint.Set.mem_union, Quint.Set.mem_ofList, List.mem_cons,
        List.not_mem_nil, or_false]
      constructor
      · rintro ⟨_, ⟨q, hq, rfl⟩, rfl⟩; exact hq
      · intro hq; exact ⟨_, ⟨p, hq, rfl⟩, rfl⟩
    have hon : ∀ p, (p = st.gen.entry.position ∨ p = st.gen.exit.position) ∨ p ∈ st.gen.rails →
        p ∈ st.gen.route ∧ st.gen.bridge ≠ some p := by
      rintro p ((rfl | rfl) | hq)
      · exact ⟨route_first hj ▸ Quint.List.nth_mem (by omega) (by omega), route_entry_ne hj⟩
      · refine ⟨route_ex_last hj ▸ walk_last_mem (route_walk hj), fun e => route_ex_out hj ?_⟩
        exact route_bridge_in hj _ e _
      · have := mem_innerCells.mp (hr p hq)
        exact ⟨this.1, this.2.2.2⟩
    refine ⟨⟨⟨fun p hq => (hgiven p).mpr (Or.inl (by simpa using hq)), fun p hq => ?_⟩, ?_⟩, fun f hf => ?_⟩
    · rw [Quint.Set.mem_exclude, mem_cellsOf, mem_bridgeCells]; exact hon p ((hgiven p).mp hq)
    · refine Int.le_antisymm ?_ (size_map_le _ _)
      have e : (puzzleOf st.gen).forcedCells = Quint.Set.map
          (Quint.Set.map (puzzleOf st.gen).forcedCells fun forced => forced.position)
          fun cell => ⟨Quint.Map.get (trackAlong st.gen.route st.gen.entry st.gen.exit) cell, cell⟩ := by
        apply Std.ExtTreeSet.ext_mem
        intro f
        rw [Quint.Set.mem_map]
        simp only [hgiven]
        simp only [puzzleOf, Quint.Set.mem_map, Quint.Set.mem_union, Quint.Set.mem_ofList, List.mem_cons,
          List.not_mem_nil, or_false]
      exact Int.le_trans (Int.le_of_eq (congrArg Quint.Set.size e)) (size_map_le _ _)
    · have hf' := hon f.position ((hgiven _).mp ((Quint.Set.mem_map _ _ _).mpr ⟨f, hf, rfl⟩))
      simp only [puzzleOf, Quint.Set.mem_map] at hf
      obtain ⟨p, -, rfl⟩ := hf
      obtain ⟨i, h0, h1, h3⟩ := mem_iff_nth.mp hf'.1
      dsimp only at h3 hf' ⊢
      subst h3
      rw [route_track_rail hj h0 h1 hf'.2, Quint.Set.size_ofList (by simpa using route_sides_ne hj h0 h1 hf'.2)]
      rfl
  exact H

/-- The generator only gets to the end once a single route wins. -/
theorem solutionIsUnique_holds : holds% solutionIsUnique := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have hdone := reachable_induction (fun (th : Theory OP BR MB MBW MW R ST SR C STN I) s =>
    s.gen.phase = .Done → hasASingleSolution s.gen th = true) ?_ ?_ th st h
  · exact hdone
  · intro th s _ hi
    cases hi
    intro hp
    exact absurd hp (by simp [startSeed])
  · intro th s s' _ hP hs
    cases hs with
    | advance m _ _ | step_changes_2 m _ _ =>
      intro hp
      dsimp only at hp
      rw [take_eq] at hp
      dsimp only at hp
      split at hp <;> simp at hp
    | finishRails _ h | step_changes_14 _ h => intro _; exact hasASingleSolution_phase th .Done h
    | finishGround hp | step_changes_11 hp =>
      intro hd
      rcases phaseAfterGround_next th s.gen hp with ⟨-, e, -⟩ | ⟨-, e, -⟩ | ⟨-, e, -⟩ | ⟨-, e, -⟩ <;>
        exact absurd (e.symm.trans hd) (by simp)
    | _ => intro hp; simp_all [startSeed]

theorem groundHasItsNumber_holds : holds% groundHasItsNumber := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have H : st.gen.phase = .Done → ((hasItsStations st.gen th = true ∧ hasItsRouteIce st.gen th = true) ∧
      hasItsGroundIce st.gen th = true) ∧ hasItsObstacles st.gen th = true := by
    intro hp
    have hs : isSound st.gen th = true := everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h
    obtain ⟨-, -, -, -, -, -, hk⟩ := (isSound_placed th (by simp [hp])).mp hs
    obtain ⟨-, k1, k2, k3, k4⟩ := (groundsHaveTheirNumber_iff th _).mp hk
    exact ⟨⟨⟨k1.resolve_left (by simp [hp]), k2.resolve_left (by simp [hp])⟩, k3.resolve_left (by simp [hp])⟩,
      k4.resolve_left (by simp [hp])⟩
  exact H

theorem everyLineIsEnoughToStop_holds : holds% everyLineIsEnoughToStop := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have h2 : 2 ≤ R * C := by
    refine reachable_induction (fun (_ : Theory OP BR MB MBW MW R ST SR C STN I) _ => 2 ≤ R * C) ?_ ?_ th st h
    · exact fun th _ ha _ => (options_allowed th ha).1.2
    · exact fun _ _ _ _ hP _ => hP
  have H : st.gen.route ≠ [] ∧ visitsEveryLine st.gen.route th = true →
      Quint.List.length st.gen.route ≥ MIN_ROUTE_LENGTH th ∧
        (st.gen.bridge = none → isBoundary (last st.gen.route) th = true) := fun hv =>
    sound_lines th h2 (everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th st h) hv.1 hv.2
  exact H

section

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

/-! ## The end -/

/-- `isCloser` spelled out, number by number. -/
theorem isCloser_iff (g' g : Generation) : isCloser g' g th = true ↔
    (0 ≤ SEED_TRIES - g'.seedTry ∧ g.seedTry < g'.seedTry) ∨
    (g'.seedTry = g.seedTry ∧ ((0 ≤ MAX_BRIDGE_WALKS - g'.failedBridgeWalks ∧ g.failedBridgeWalks < g'.failedBridgeWalks) ∨
    (g'.failedBridgeWalks = g.failedBridgeWalks ∧ ((0 ≤ MAX_WALKS - g'.failedWalks ∧ g.failedWalks < g'.failedWalks) ∨
    (g'.failedWalks = g.failedWalks ∧ ((0 ≤ phasesLeft g'.phase ∧ phasesLeft g'.phase < phasesLeft g.phase) ∨
    (phasesLeft g'.phase = phasesLeft g.phase ∧
      Quint.Set.size (cellsLeft g' th) < Quint.Set.size (cellsLeft g th)))))))) := by
  have e : ∀ g : Generation, leftToDo g th = [SEED_TRIES - g.seedTry, MAX_BRIDGE_WALKS - g.failedBridgeWalks,
      MAX_WALKS - g.failedWalks, phasesLeft g.phase, Quint.Set.size (cellsLeft g th)] := by intro g; cases th; rfl
  have e' : isCloser g' g th = Quint.Set.exists (Quint.List.indices (leftToDo g' th)) fun i =>
      decide (0 ≤ Quint.List.nth (leftToDo g' th) i) && decide (Quint.List.nth (leftToDo g' th) i < Quint.List.nth (leftToDo g th) i) &&
        Quint.Set.forall (Quint.List.indices (leftToDo g' th)) fun j =>
          !decide (j < i) || decide (Quint.List.nth (leftToDo g' th) j = Quint.List.nth (leftToDo g th) j) := by cases th; rfl
  have h0 := Quint.Set.size_nonneg (cellsLeft g' th)
  rw [e', e, e]
  simp only [Quint.Set.exists_eq_true, Quint.Set.forall_eq_true, Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq,
    Bool.not_eq_true', decide_eq_false_iff_not, Quint.List.mem_indices]
  constructor
  · rintro ⟨i, hi, ⟨h1, h2⟩, h3⟩
    have hj : ∀ j, 0 ≤ j → j < i → _ := fun j h0 h => (h3 j ⟨h0, by omega⟩).resolve_left fun hn => hn h
    have hi' : i = 0 ∨ i = 1 ∨ i = 2 ∨ i = 3 ∨ i = 4 := by simp at hi; omega
    rcases hi' with rfl | rfl | rfl | rfl | rfl
    · simp [Quint.List.nth_eq] at h1 h2; omega
    · have a0 := hj 0 (by omega) (by omega)
      simp [Quint.List.nth_eq] at h1 h2 a0; omega
    · have a0 := hj 0 (by omega) (by omega)
      have a1 := hj 1 (by omega) (by omega)
      simp [Quint.List.nth_eq] at h1 h2 a0 a1; omega
    · have a0 := hj 0 (by omega) (by omega)
      have a1 := hj 1 (by omega) (by omega)
      have a2 := hj 2 (by omega) (by omega)
      simp [Quint.List.nth_eq] at h1 h2 a0 a1 a2; omega
    · have a0 := hj 0 (by omega) (by omega)
      have a1 := hj 1 (by omega) (by omega)
      have a2 := hj 2 (by omega) (by omega)
      have a3 := hj 3 (by omega) (by omega)
      simp [Quint.List.nth_eq] at h1 h2 a0 a1 a2 a3; omega
  · have low : ∀ (k : Int) (P : Int → Prop), (0 < k → P 0) → (1 < k → P 1) → (2 < k → P 2) → (3 < k → P 3) → k ≤ 4 →
        ∀ j, 0 ≤ j ∧ j < 5 → ¬ j < k ∨ P j := by
      intro k P h0 h1 h2 h3 hk j hj
      by_cases hji : j < k
      · have : j = 0 ∨ j = 1 ∨ j = 2 ∨ j = 3 := by omega
        rcases this with rfl | rfl | rfl | rfl
        · exact Or.inr (h0 hji)
        · exact Or.inr (h1 hji)
        · exact Or.inr (h2 hji)
        · exact Or.inr (h3 hji)
      · exact Or.inl hji
    rintro (h | ⟨e1, h | ⟨e2, h | ⟨e3, h | ⟨e4, h⟩⟩⟩⟩)
    · exact ⟨0, by simp, by simp [Quint.List.nth_eq]; omega, low 0 _ (by simp) (by simp) (by simp) (by simp) (by simp)⟩
    · exact ⟨1, by simp, by simp [Quint.List.nth_eq]; omega, low 1 _ (by simp [Quint.List.nth_eq, e1]) (by simp) (by simp) (by simp) (by simp)⟩
    · exact ⟨2, by simp, by simp [Quint.List.nth_eq]; omega, low 2 _ (by simp [Quint.List.nth_eq, e1]) (by simp [Quint.List.nth_eq, e2]) (by simp) (by simp) (by simp)⟩
    · exact ⟨3, by simp, by simp [Quint.List.nth_eq]; omega, low 3 _ (by simp [Quint.List.nth_eq, e1]) (by simp [Quint.List.nth_eq, e2]) (by simp [Quint.List.nth_eq, e3]) (by simp) (by simp)⟩
    · exact ⟨4, by simp, by simp [Quint.List.nth_eq]; omega, low 4 _ (by simp [Quint.List.nth_eq, e1]) (by simp [Quint.List.nth_eq, e2]) (by simp [Quint.List.nth_eq, e3]) (by simp [Quint.List.nth_eq, e4]) (by simp)⟩

theorem cellsLeft_eq (g : Generation) :
    (g.phase = .Walking → cellsLeft g th = groundCells g th) ∧
    (g.phase = .PlacingStations → cellsLeft g th = stationSites g) ∧
    (g.phase = .PlacingRouteIce → cellsLeft g th = routeIceSites g) ∧
    (g.phase = .PlacingGroundIce → cellsLeft g th = groundIceSites g th) ∧
    (g.phase = .PlacingObstacles → cellsLeft g th = obstacleSites g th) ∧
    (g.phase = .ImposingRails → cellsLeft g th = Quint.Set.exclude (innerCells g) g.rails) := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_⟩ <;> (intro hp; cases th; unfold cellsLeft; rw [hp])

/-- Going down this way cannot last forever. -/
theorem closer_wf : WellFounded fun g' g : Generation => isCloser g' g th = true := by
  refine Subrelation.wf (r := InvImage (Prod.lex Nat.lt_wfRel (Prod.lex Nat.lt_wfRel (Prod.lex
      Nat.lt_wfRel (Prod.lex Nat.lt_wfRel Nat.lt_wfRel)))).rel fun g : Generation =>
    ((SEED_TRIES - g.seedTry).toNat, (MAX_BRIDGE_WALKS - g.failedBridgeWalks).toNat, (MAX_WALKS - g.failedWalks).toNat,
      (phasesLeft g.phase).toNat, (Quint.Set.size (cellsLeft g th)).toNat)) ?_ (InvImage.wf _ (WellFoundedRelation.wf))
  intro g' g h
  rw [isCloser_iff] at h
  have h0 := Quint.Set.size_nonneg (cellsLeft g' th)
  rcases h with h | ⟨e1, h | ⟨e2, h | ⟨e3, h | ⟨e4, h⟩⟩⟩⟩
  · exact Prod.Lex.left _ _ (by show (_ : Nat) < _; omega)
  · simp only [InvImage, e1]
    exact Prod.Lex.right _ (Prod.Lex.left _ _ (by show (_ : Nat) < _; omega))
  · simp only [InvImage, e1, e2]
    exact Prod.Lex.right _ (Prod.Lex.right _ (Prod.Lex.left _ _ (by show (_ : Nat) < _; omega)))
  · simp only [InvImage, e1, e2, e3]
    exact Prod.Lex.right _ (Prod.Lex.right _ (Prod.Lex.right _ (Prod.Lex.left _ _ (by show (_ : Nat) < _; omega))))
  · simp only [InvImage, e1, e2, e3, e4]
    exact Prod.Lex.right _ (Prod.Lex.right _ (Prod.Lex.right _ (Prod.Lex.right _ (by show (_ : Nat) < _; omega))))

/-- A set that loses a cell and wins none is smaller. -/
theorem size_lt {s t : Std.ExtTreeSet Position compare} (h : ∀ p ∈ s, p ∈ t) {x : Position} (hx : x ∈ t) (hn : x ∉ s) :
    Quint.Set.size s < Quint.Set.size t := by
  have h1 := Quint.Set.size_le_of_subseteq (s := s) (t := t.erase x) fun p hp =>
    Std.ExtTreeSet.mem_erase.mpr ⟨fun e => hn (by rw [Std.LawfulEqCmp.eq_of_compare e]; exact hp), h p hp⟩
  have h2 := Std.ExtTreeSet.size_erase (t := t) (k := x)
  rw [ite_eq_left (Std.ExtTreeSet.contains_iff_mem.mpr hx)] at h2
  have h3 := Quint.Set.size_le_of_subseteq (s := Quint.Set.ofList [x]) (t := t) (by simpa using hx)
  rw [Quint.Set.size_ofList (by simp)] at h3
  simp only [Quint.Set.size_eq, List.length_singleton] at h1 h3 ⊢
  omega

theorem exists_mem {α : Type} [Ord α] [Std.TransCmp (compare : α → α → Ordering)] [Std.LawfulEqCmp (compare : α → α → Ordering)]
    {s : Std.ExtTreeSet α compare} (h : s ≠ Quint.Set.ofList []) : ∃ x, x ∈ s :=
  Classical.byContradiction fun hn => h (Std.ExtTreeSet.ext_mem fun x =>
    ⟨fun hx => absurd ⟨x, hx⟩ hn, fun hx => by simp at hx⟩)

/-- A cell taken by a phase is no longer left. -/
theorem one_less {s t : Std.ExtTreeSet Position compare} {x : Position} (hx : x ∈ Quint.Set.exclude t s) :
    Quint.Set.size (Quint.Set.exclude t (Quint.Set.union s (Quint.Set.ofList [x]))) <
      Quint.Set.size (Quint.Set.exclude t s) := by
  refine size_lt (fun p hp => ?_) hx (by simp)
  simp only [Quint.Set.mem_exclude, Quint.Set.mem_union, not_or] at hp ⊢
  exact ⟨hp.1, hp.2.1⟩

/-- A walk never comes back to a cell but the bridge: each step leaves it less cells. -/
theorem goOn_less {g : Generation} {m : Move} (hm : m ∈ movesFrom g th) :
    Quint.Set.size (groundCells (goOn g m) th) < Quint.Set.size (groundCells g th) := by
  have hr : (goOn g m).route = g.route ++ m.cells := rfl
  obtain ⟨x, h1, h2, h3⟩ : ∃ x ∈ m.cells, isInside x th ∧ x ∉ g.route := by
    obtain ⟨d, ⟨-, h1, h2, rfl⟩ | ⟨-, -, h1, h2, rfl⟩⟩ := (mem_movesFrom th _ m).mp hm
    · exact ⟨_, by simp, h1, h2⟩
    · exact ⟨_, by simp, h1, h2⟩
  refine size_lt (x := x) (fun p hp => ?_) ((mem_groundCells th _ _).mpr ⟨h2, h3⟩) fun hx => ?_
  · rw [mem_groundCells, hr] at hp
    exact (mem_groundCells th _ _).mpr ⟨hp.1, fun h => hp.2 (List.mem_append_left _ h)⟩
  · rw [mem_groundCells, hr] at hx
    exact hx.2 (List.mem_append_right _ h1)

/-- Each step of the generator brings it closer to the end. -/
theorem step_closer
    {s s' : State (FieldAbstractType OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
      SPARE_RAILS COLUMNS STATIONS ICE)}
    (h : isSound s.gen th = true) (hs : Step th s s') : s' = s ∨ isCloser s'.gen s.gen th = true := by
  rw [isCloser_iff]
  cases hs with
  | stutter => exact Or.inl rfl
  | startBridgeWalkAt _ _ _ _ hp | step_changes_0 _ _ _ _ hp | startWalkAt _ _ hp | step_changes_1 _ _ hp
  | fallBackFrom _ _ hp | step_changes_4 _ _ hp | leaveBy _ _ hp | step_changes_5 _ _ hp | keepOrReseed_13 hp
  | step_changes_13 hp | finishRails hp | step_changes_14 hp =>
    exact Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inl (by rw [hp]; dsimp only; decide)⟩⟩⟩)
  | advance m hp hm | step_changes_2 m hp hm =>
    have hc := goOn_less th hm
    dsimp only
    rw [take_eq]
    by_cases hf : isFinished (goOn s.gen m) th = true
    · rw [ite_eq_left hf]
      exact Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inl (by rw [hp]; dsimp only; decide)⟩⟩⟩)
    · rw [ite_eq_right hf]
      refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨by rw [hp], ?_⟩⟩⟩⟩)
      rw [(cellsLeft_eq th _).1 rfl, (cellsLeft_eq th _).1 hp]
      exact hc
  | giveUpWalk hp | step_changes_3 hp =>
    obtain ⟨-, -, -, h1, h2⟩ := (isSound_walking th hp).mp h
    by_cases hb : s.gen.bridge = none
    · have := h1 hb
      refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨by simp [hb], Or.inl ?_⟩⟩)
      simp [hb]; omega
    · have := h2 hb
      refine Or.inr (Or.inr ⟨rfl, Or.inl ?_⟩)
      simp [hb]; omega
  | placeStation x _ hp _ hx | step_changes_6 x _ hp _ hx =>
    refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, ?_⟩⟩⟩⟩)
    rw [(cellsLeft_eq th s.gen).2.1 hp, (cellsLeft_eq th _).2.1 (by exact hp)]
    exact one_less hx
  | placeRouteIce x _ hp _ hx | step_changes_7 x _ hp _ hx =>
    refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, ?_⟩⟩⟩⟩)
    rw [(cellsLeft_eq th s.gen).2.2.1 hp, (cellsLeft_eq th _).2.2.1 (by exact hp)]
    exact one_less hx
  | placeGroundIce x _ hp _ hx | step_changes_8 x _ hp _ hx =>
    refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, ?_⟩⟩⟩⟩)
    rw [(cellsLeft_eq th s.gen).2.2.2.1 hp, (cellsLeft_eq th _).2.2.2.1 (by exact hp)]
    rw [groundIceSites_eq] at hx ⊢
    rw [groundIceSites_eq]
    exact one_less hx
  | placeObstacle x _ hp _ hx | step_changes_9 x _ hp _ hx =>
    refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, ?_⟩⟩⟩⟩)
    rw [(cellsLeft_eq th s.gen).2.2.2.2.1 hp, (cellsLeft_eq th _).2.2.2.2.1 (by exact hp)]
    rw [obstacleSites_eq] at hx ⊢
    rw [obstacleSites_eq]
    exact one_less hx
  | imposeRail x hp _ hx | step_changes_10 x hp _ hx =>
    refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, ?_⟩⟩⟩⟩)
    rw [(cellsLeft_eq th s.gen).2.2.2.2.2 hp, (cellsLeft_eq th _).2.2.2.2.2 (by exact hp)]
    exact one_less hx
  | finishGround hp | step_changes_11 hp =>
    refine Or.inr (Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inr ⟨rfl, Or.inl ?_⟩⟩⟩)
    dsimp only
    rcases phaseAfterGround_next th s.gen hp with ⟨h, e, -⟩ | ⟨h, e, -⟩ | ⟨h, e, -⟩ | ⟨h, e, -⟩ <;> rw [h, e] <;> decide
  | keepOrReseed_12 _ _ _ _ _ hn | step_changes_12 _ _ _ _ _ hn =>
    refine Or.inr (Or.inl ?_)
    simp [startSeed]; omega

/-- A ground phase that is not over can still take a cell. -/
theorem ground_goes_on (g : Generation) (h : phaseAfterGround g th = g.phase) :
    (g.phase = .PlacingStations → Quint.Set.size g.stations < STATIONS ∧ stationSites g ≠ Quint.Set.ofList []) ∧
    (g.phase = .PlacingRouteIce → Quint.Set.size g.routeIce < ICE ∧ routeIceSites g ≠ Quint.Set.ofList []) ∧
    (g.phase = .PlacingGroundIce →
      Quint.Set.size g.groundIce < GROUND_ICE th ∧ groundIceSites g th ≠ Quint.Set.ofList []) ∧
    (g.phase = .PlacingObstacles →
      Quint.Set.size g.obstacles < obstacleCount g th ∧ obstacleSites g th ≠ Quint.Set.ofList []) := by
  rw [phaseAfterGround_eq] at h
  refine ⟨fun hp => ?_, fun hp => ?_, fun hp => ?_, fun hp => ?_⟩ <;> simpa [hp, not_or] using h

/-- Until it is done, the generator can take a step that changes something. -/
theorem can_go_on (hR : 0 < ROWS) (hC : 0 < COLUMNS) (hB : 3 ≤ MIN_BRIDGE_SIZE)
    {s : State (FieldAbstractType OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
      SPARE_RAILS COLUMNS STATIONS ICE)}
    (h : isSound s.gen th = true) (hd : s.gen.phase ≠ .Done) : ∃ s', Step th s s' ∧ s'.gen ≠ s.gen := by
  have phase_ne : ∀ {g' g : Generation}, g'.phase ≠ g.phase → g' ≠ g := fun h e => h (e ▸ rfl)
  have corner : (⟨⟨0, 0⟩, .North⟩ : Endpoint) ∈ PORTS th := by
    rw [mem_PORTS, isInside_iff, isInside_iff, move_row, move_column]; simp; omega
  cases hp : s.gen.phase with
  | Done => exact absurd hp hd
  | ChoosingEntry =>
    by_cases hb : (BRIDGE = true ∧ ROWS ≥ MIN_BRIDGE_SIZE ∧ COLUMNS ≥ MIN_BRIDGE_SIZE) ∧
        s.gen.failedBridgeWalks < MAX_BRIDGE_WALKS
    · obtain ⟨⟨h1, h2, h3⟩, h4⟩ := hb
      have site : (⟨1, 1⟩ : Position) ∈ BRIDGE_SITES th := by
        rw [mem_BRIDGE_SITES, isInside_iff]
        refine ⟨by simp; omega, fun d => ?_⟩
        rw [isInside_iff, move_row, move_column]; cases d <;> simp <;> omega
      exact ⟨_, .startBridgeWalkAt _ _ corner site hp h1 h2 h3 h4, phase_ne (by simp [hp])⟩
    have hb' : BRIDGE = true → ROWS ≥ MIN_BRIDGE_SIZE → COLUMNS ≥ MIN_BRIDGE_SIZE →
        s.gen.failedBridgeWalks ≥ MAX_BRIDGE_WALKS := fun h1 h2 h3 =>
      Int.not_lt.mp fun h4 => hb ⟨⟨h1, h2, h3⟩, h4⟩
    by_cases hw : s.gen.failedWalks < MAX_WALKS
    · exact ⟨_, .startWalkAt _ corner hp hb' hw, phase_ne (by simp [hp])⟩
    · exact ⟨_, .fallBackFrom _ corner hp hb' (Int.not_lt.mp hw) ((mem_CORNERS th _).mpr ⟨Or.inl rfl, Or.inl rfl⟩),
        phase_ne (by simp [hp])⟩
  | Walking =>
    by_cases hm : movesFrom s.gen th = Quint.Set.ofList []
    · exact ⟨_, .giveUpWalk hp hm, phase_ne (by simp [hp, startSeed])⟩
    · obtain ⟨m, hm⟩ := exists_mem hm
      refine ⟨_, .advance m hp hm hp hm, fun e => ?_⟩
      have hl := goOn_less th hm
      have hr : (goOn s.gen m).route = s.gen.route := by rw [← congrArg Generation.route e, take_eq]
      have : groundCells (goOn s.gen m) th = groundCells s.gen th :=
        Std.ExtTreeSet.ext_mem fun p => by rw [mem_groundCells, mem_groundCells, hr]
      rw [this] at hl
      omega
  | ChoosingExit =>
    obtain ⟨-, hs, -, hbd, -⟩ := (isSound_exit th hp).mp h
    obtain ⟨d, hd⟩ := (isBoundary_iff th _).mp hbd
    have hi := walk_inside (r := s.gen.route) (c := s.gen.crossed) (startsWell_iff.mp hs).2.2 _
      (walk_last_mem (r := s.gen.route) (c := s.gen.crossed) (startsWell_iff.mp hs).2.2)
    have hx : (⟨last s.gen.route, d⟩ : Endpoint) ∈ PORTS th := (mem_PORTS th _).mpr ⟨hi, hd⟩
    exact ⟨_, .leaveBy _ hx hp ((mem_portsAt th _ _).mpr ⟨hx, rfl⟩), phase_ne (by simp [hp])⟩
  | CheckingBridge =>
    by_cases hb : ((BRIDGE = true ∧ ROWS ≥ MIN_BRIDGE_SIZE) ∧ COLUMNS ≥ MIN_BRIDGE_SIZE) ∧ s.gen.bridge = none ∧
        s.gen.seedTry + 1 < SEED_TRIES
    · exact ⟨_, .keepOrReseed_12 hp hb.1.1.1 hb.1.1.2 hb.1.2 hb.2.1 hb.2.2, phase_ne (by simp [hp, startSeed])⟩
    · exact ⟨_, .keepOrReseed_13 hp fun h1 h2 => hb ⟨h1.1, h1.2, h2⟩, phase_ne (by simp [hp])⟩
  | ImposingRails =>
    by_cases hs : hasASingleSolution s.gen th = true
    · exact ⟨_, .finishRails hp hs, phase_ne (by simp [hp])⟩
    · obtain ⟨hj, hc, hw, -, hr, -⟩ := (isSound_placed th (by simp [hp])).mp h
      obtain ⟨x, hx⟩ : ∃ x, x ∈ Quint.Set.exclude (innerCells s.gen) s.gen.rails := by
        refine exists_mem fun he => hs (single_solution th hj hc hw ?_)
        refine Std.ExtTreeSet.ext_mem fun p => ⟨hr p, fun hp => Classical.byContradiction fun hn => ?_⟩
        have : p ∈ Quint.Set.exclude (innerCells s.gen) s.gen.rails := (Quint.Set.mem_exclude _ _ _).mpr ⟨hp, hn⟩
        rw [he] at this; simp at this
      refine ⟨_, .imposeRail x hp (Or.inr hs) hx hp hx, fun e => ((Quint.Set.mem_exclude _ _ _).mp hx).2 ?_⟩
      rw [← congrArg Generation.rails e]; simp
  | _ =>
    by_cases hg : phaseAfterGround s.gen th = s.gen.phase
    case neg => exact ⟨_, .finishGround hg, phase_ne hg⟩
    obtain ⟨g1, g2, g3, g4⟩ := ground_goes_on th s.gen hg
    obtain ⟨hj, -⟩ := (isSound_placed th (by simp [hp])).mp h
    have inner : ∀ p ∈ innerCells s.gen, p ∈ CELLS th := fun p hp => (mem_CELLS th p).mpr
      (walk_inside (r := s.gen.route) (c := s.gen.crossed) (startsWell_iff.mp (joinsTheEnds_iff.mp hj).1).2.2 p
        (mem_innerCells.mp hp).1)
    have grows : ∀ {a b : Std.ExtTreeSet Position compare} {x : Position}, x ∈ Quint.Set.exclude a b →
        Quint.Set.union b (Quint.Set.ofList [x]) ≠ b := fun hx e =>
      ((Quint.Set.mem_exclude _ _ _).mp hx).2 (by rw [← e]; simp)
    first
    | obtain ⟨hn, hs⟩ := g1 hp
      obtain ⟨x, hx⟩ := exists_mem hs
      exact ⟨_, .placeStation x (inner x ((Quint.Set.mem_exclude _ _ _).mp hx).1) hp hn hx,
        fun e => grows hx (congrArg Generation.stations e)⟩
    | obtain ⟨hn, hs⟩ := g2 hp
      obtain ⟨x, hx⟩ := exists_mem hs
      have hi := hx
      unfold routeIceSites at hi
      simp only [Quint.Set.mem_exclude, Quint.Set.mem_filter] at hi
      exact ⟨_, .placeRouteIce x (inner x hi.1.1.1) hp hn hx, fun e => grows hx (congrArg Generation.routeIce e)⟩
    | obtain ⟨hn, hs⟩ := g3 hp
      obtain ⟨x, hx⟩ := exists_mem hs
      refine ⟨_, .placeGroundIce x ((mem_CELLS th x).mpr (mem_groundIceSites th s.gen x hx).1) hp hn hx, fun e => ?_⟩
      rw [groundIceSites_eq] at hx
      exact grows hx (congrArg Generation.groundIce e)
    | obtain ⟨hn, hs⟩ := g4 hp
      obtain ⟨x, hx⟩ := exists_mem hs
      refine ⟨_, .placeObstacle x ((mem_CELLS th x).mpr (mem_obstacleSites th s.gen x hx).1) hp hn hx, fun e => ?_⟩
      rw [obstacleSites_eq] at hx
      exact grows hx (congrArg Generation.obstacles e)

end

section

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

/-- A step of the module, as one of the cases of `Step`. -/
theorem step_of_next {s s' : State (FieldAbstractType OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS
      ROWS SEED_TRIES SPARE_RAILS COLUMNS STATIONS ICE)}
    (h : (relationalTransitionSystem OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
      SPARE_RAILS COLUMNS STATIONS ICE).next th s s') : Step th s s' := by
  obtain ⟨lbl, h⟩ := h
  cases lbl <;> simp only [relationalTransitionSystem, Next, NextAct] at h
  case startBridgeWalkAt =>
    simp only [startBridgeWalkAt.ext.derived_eq, startBridgeWalkAt.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, a6, a7, a8, rfl⟩ := h; exact .startBridgeWalkAt a0 a1 a2 a3 a4 a5 a6 a7 a8
  case startWalkAt =>
    simp only [startWalkAt.ext.derived_eq, startWalkAt.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, rfl⟩ := h; exact .startWalkAt a0 a1 a2 a3 a4
  case advance =>
    simp only [advance.ext.derived_eq, advance.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, rfl⟩ := h; exact .advance a0 a1 a2 a3 a4
  case giveUpWalk =>
    simp only [giveUpWalk.ext.derived_eq, giveUpWalk.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, rfl⟩ := h; exact .giveUpWalk a0 a1
  case fallBackFrom =>
    simp only [fallBackFrom.ext.derived_eq, fallBackFrom.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .fallBackFrom a0 a1 a2 a3 a4 a5
  case leaveBy =>
    simp only [leaveBy.ext.derived_eq, leaveBy.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, rfl⟩ := h; exact .leaveBy a0 a1 a2 a3
  case placeStation =>
    simp only [placeStation.ext.derived_eq, placeStation.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, rfl⟩ := h; exact .placeStation a0 a1 a2 a3 a4
  case placeRouteIce =>
    simp only [placeRouteIce.ext.derived_eq, placeRouteIce.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, rfl⟩ := h; exact .placeRouteIce a0 a1 a2 a3 a4
  case placeGroundIce =>
    simp only [placeGroundIce.ext.derived_eq, placeGroundIce.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, rfl⟩ := h; exact .placeGroundIce a0 a1 a2 a3 a4
  case placeObstacle =>
    simp only [placeObstacle.ext.derived_eq, placeObstacle.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, rfl⟩ := h; exact .placeObstacle a0 a1 a2 a3 a4
  case imposeRail =>
    simp only [imposeRail.ext.derived_eq, imposeRail.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .imposeRail a0 a1 a2 a3 a4 a5
  case finishGround =>
    simp only [finishGround.ext.derived_eq, finishGround.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, rfl⟩ := h; exact .finishGround a0
  case keepOrReseed_12 =>
    simp only [keepOrReseed_12.ext.derived_eq, keepOrReseed_12.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .keepOrReseed_12 a0 a1 a2 a3 a4 a5
  case keepOrReseed_13 =>
    simp only [keepOrReseed_13.ext.derived_eq, keepOrReseed_13.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, rfl⟩ := h; exact .keepOrReseed_13 a0 a1
  case finishRails =>
    simp only [finishRails.ext.derived_eq, finishRails.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, rfl⟩ := h; exact .finishRails a0 a1
  case stutter =>
    simp only [stutter.ext.derived_eq, stutter.ext.tr] at h; quint_norm_step at h
    obtain rfl := h; exact .stutter
  case step_changes_0 =>
    simp only [step_changes_0.ext.derived_eq, step_changes_0.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, rfl⟩ := h; exact .step_changes_0 a0 a1 a2 a3 a4 a5 a6 a7 a8 a9
  case step_changes_1 =>
    simp only [step_changes_1.ext.derived_eq, step_changes_1.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .step_changes_1 a0 a1 a2 a3 a4 a5
  case step_changes_2 =>
    simp only [step_changes_2.ext.derived_eq, step_changes_2.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .step_changes_2 a0 a1 a2 a3 a4 a5
  case step_changes_3 =>
    simp only [step_changes_3.ext.derived_eq, step_changes_3.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, rfl⟩ := h; exact .step_changes_3 a0 a1 a2
  case step_changes_4 =>
    simp only [step_changes_4.ext.derived_eq, step_changes_4.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, a6, rfl⟩ := h; exact .step_changes_4 a0 a1 a2 a3 a4 a5 a6
  case step_changes_5 =>
    simp only [step_changes_5.ext.derived_eq, step_changes_5.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, rfl⟩ := h; exact .step_changes_5 a0 a1 a2 a3 a4
  case step_changes_6 =>
    simp only [step_changes_6.ext.derived_eq, step_changes_6.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .step_changes_6 a0 a1 a2 a3 a4 a5
  case step_changes_7 =>
    simp only [step_changes_7.ext.derived_eq, step_changes_7.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .step_changes_7 a0 a1 a2 a3 a4 a5
  case step_changes_8 =>
    simp only [step_changes_8.ext.derived_eq, step_changes_8.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .step_changes_8 a0 a1 a2 a3 a4 a5
  case step_changes_9 =>
    simp only [step_changes_9.ext.derived_eq, step_changes_9.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, rfl⟩ := h; exact .step_changes_9 a0 a1 a2 a3 a4 a5
  case step_changes_10 =>
    simp only [step_changes_10.ext.derived_eq, step_changes_10.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, a6, rfl⟩ := h; exact .step_changes_10 a0 a1 a2 a3 a4 a5 a6
  case step_changes_11 =>
    simp only [step_changes_11.ext.derived_eq, step_changes_11.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, rfl⟩ := h; exact .step_changes_11 a0 a1
  case step_changes_12 =>
    simp only [step_changes_12.ext.derived_eq, step_changes_12.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, a3, a4, a5, a6, rfl⟩ := h; exact .step_changes_12 a0 a1 a2 a3 a4 a5 a6
  case step_changes_13 =>
    simp only [step_changes_13.ext.derived_eq, step_changes_13.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, rfl⟩ := h; exact .step_changes_13 a0 a1 a2
  case step_changes_14 =>
    simp only [step_changes_14.ext.derived_eq, step_changes_14.ext.tr] at h; quint_norm_step at h
    obtain ⟨a0, a1, a2, rfl⟩ := h; exact .step_changes_14 a0 a1 a2

/-- The generator cannot keep changing forever. -/
theorem no_endless_run
    {e : Nat → State (FieldAbstractType OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
      SPARE_RAILS COLUMNS STATIONS ICE)}
    (hc : ∀ i, e (i + 1) = e i ∨ isCloser (e (i + 1)).gen (e i).gen th = true)
    (hm : ∀ i, ∃ k, (e (i + k + 1)).gen ≠ (e (i + k)).gen) : False := by
  have never : ∀ g i, (e i).gen = g → False := by
    intro g
    induction g using (closer_wf th).induction with
    | _ g ih =>
      intro i hi
      have far : ∀ k, (e (i + k)).gen = g ∨ ∃ j, isCloser (e j).gen g th = true := by
        intro k
        induction k with
        | zero => exact Or.inl hi
        | succ k hk =>
          rcases hk with hk | hk
          · rcases hc (i + k) with h | h
            · exact Or.inl (by rw [← Nat.add_assoc, h]; exact hk)
            · exact Or.inr ⟨_, by rw [hk] at h; exact h⟩
          · exact Or.inr hk
      obtain ⟨k, hk⟩ := hm i
      rcases far k with h | ⟨j, h⟩
      · rcases hc (i + k) with h' | h'
        · exact hk (by rw [h'])
        · exact ih _ (by rw [h] at h'; exact h') _ rfl
      · exact ih _ h j rfl
  exact never _ 0 rfl

end

/-- Fairness makes the generator move as long as it can, it always can until it is done, and it cannot move forever. -/
theorem terminates_holds : holds_temporal% terminates := by
  intro OP BR MB MBW MW R ST SR C STN I th ha e h0 hn
  obtain ⟨⟨⟨hR, hC⟩, -⟩, -, hB⟩ := options_allowed th ha
  have hr := Quint.Obligation.reachable_of_behavior ha h0 hn
  have hs : ∀ i, isSound (e i).gen th = true := fun i =>
    everyStepIsSound_holds OP BR MB MBW MW R ST SR C STN I th (e i) (hr i)
  have hc : ∀ i, e (i + 1) = e i ∨ isCloser (e (i + 1)).gen (e i).gen th = true := fun i =>
    step_closer th (hs i) (step_of_next th (hn i))
  have hg : ∀ i, (e i).gen.phase ≠ .Done → ∃ s', Step th (e i) s' ∧ s'.gen ≠ (e i).gen := fun i =>
    can_go_on th hR hC hB (hs i)
  have hw := no_endless_run th hc
  cases th
  unfold terminates
  dsimp only
  intro hf
  refine Classical.byContradiction fun hnd => hw fun i => ?_
  have hd : ∀ i, (e i).gen.phase ≠ .Done := fun i h => hnd ⟨i, by rw [Nat.zero_add]; exact h⟩
  have taken := hf ⟨0, fun k => ?_⟩
  · obtain ⟨k, h⟩ := taken i
    refine ⟨k, ?_⟩
    rw [Nat.zero_add] at h
    simp only [Lentil.tl_or, Lentil.action_pred, or_assoc] at h
    rcases h with h | h | h | h | h | h | h | h | h | h | h | h | h | h | h
    · simp only [step_changes_0.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_1.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_2.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_3.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_4.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_5.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_6.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_7.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_8.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_9.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_10.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_11.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_12.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, _, _, _, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_13.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, h, h'⟩ := h; rw [← h']; exact h
    · simp only [step_changes_14.ext.tr] at h; quint_norm_step at h
      obtain ⟨_, _, h, h'⟩ := h; rw [← h']; exact h
  · obtain ⟨s', hs', hne⟩ := hg _ (hd (0 + 0 + k))
    simp only [Lentil.tl_or, Lentil.tl_enabled, Lentil.state_pred, Lentil.enabled, or_assoc]
    generalize e (0 + 0 + k) = s at hs' hne
    cases hs' with
    | stutter => exact absurd rfl hne
    | startBridgeWalkAt a0 a1 a2 a3 a4 a5 a6 a7 a8 | step_changes_0 a0 a1 a2 a3 a4 a5 a6 a7 a8 =>
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, a5, a6, a7, a8, hne, rfl⟩
    | startWalkAt a0 a1 a2 a3 a4 | step_changes_1 a0 a1 a2 a3 a4 =>
      iterate 1 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, hne, rfl⟩
    | advance a0 a1 a2 a3 a4 | step_changes_2 a0 a1 a2 a3 a4 =>
      iterate 2 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, hne, rfl⟩
    | giveUpWalk a0 a1 | step_changes_3 a0 a1 =>
      iterate 3 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, hne, rfl⟩
    | fallBackFrom a0 a1 a2 a3 a4 a5 | step_changes_4 a0 a1 a2 a3 a4 a5 =>
      iterate 4 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, a5, hne, rfl⟩
    | leaveBy a0 a1 a2 a3 | step_changes_5 a0 a1 a2 a3 =>
      iterate 5 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, hne, rfl⟩
    | placeStation a0 a1 a2 a3 a4 | step_changes_6 a0 a1 a2 a3 a4 =>
      iterate 6 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, hne, rfl⟩
    | placeRouteIce a0 a1 a2 a3 a4 | step_changes_7 a0 a1 a2 a3 a4 =>
      iterate 7 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, hne, rfl⟩
    | placeGroundIce a0 a1 a2 a3 a4 | step_changes_8 a0 a1 a2 a3 a4 =>
      iterate 8 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, hne, rfl⟩
    | placeObstacle a0 a1 a2 a3 a4 | step_changes_9 a0 a1 a2 a3 a4 =>
      iterate 9 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, hne, rfl⟩
    | imposeRail a0 a1 a2 a3 a4 a5 | step_changes_10 a0 a1 a2 a3 a4 a5 =>
      iterate 10 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, a5, hne, rfl⟩
    | finishGround a0 | step_changes_11 a0 =>
      iterate 11 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, hne, rfl⟩
    | keepOrReseed_12 a0 a1 a2 a3 a4 a5 | step_changes_12 a0 a1 a2 a3 a4 a5 =>
      iterate 12 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, a2, a3, a4, a5, hne, rfl⟩
    | keepOrReseed_13 a0 a1 | step_changes_13 a0 a1 =>
      iterate 13 apply Or.inr
      apply Or.inl
      exact ⟨_, a0, a1, hne, rfl⟩
    | finishRails a0 a1 | step_changes_14 a0 a1 =>
      iterate 14 apply Or.inr
      exact ⟨_, a0, a1, hne, rfl⟩

end generator
