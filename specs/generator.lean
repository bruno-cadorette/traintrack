import Quint

/-!
The proofs of `railsAreEnough` and `solutionIsUnique` of generator.qnt, for every size of board and every option:

  quint verify generator.qnt --main=generator --backend=veil --invariants railsAreEnough solutionIsUnique \
    --proofs=generator.lean

`quint_module` reads the spec itself: when the spec changes, the proofs are checked against the new one.

Every rule of the generator and of the game comes from the spec. The few definitions made here (`Walk`, `Path`,
`Route`, `Ground`, `Blank`, `Started`, `Good`) only name what the proofs show about them, and `iter` repeats a
function.

How `railsAreEnough` goes:

  1. Every step of the generator keeps the route a walk: from neighbor to neighbor, on the board, and never twice
     on a cell but the bridge, crossed straight (`Walk`, `good_step`).
  2. Such a route always wins its board (`Route.solved`).
  3. Another route that wins has the same rails on every given cell. It starts at the same entry, so it comes to
     the same cells by the same sides and leaves them by the same sides, up to the exit (`Route.unique`).
  4. The search of `solutionsOf` therefore finds the route, and nothing else (`single_solution`).

Then `solutionIsUnique`: the generator only stops once a single route wins, and stopping changes no solution
(`hasASingleSolution_phase`).
-/

quint_module "generator.qnt" (main := generator) (invariants := [railsAreEnough, solutionIsUnique]) (declared := false)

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

theorem move_move_ne (p : Position) (d : Direction) : move (move p d) d ≠ p := by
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

theorem last_append₂ (r : List Position) (p q : Position) : last (r ++ [p, q]) = q := by
  have : r ++ [p, q] = (r ++ [p]) ++ [q] := by simp
  rw [this, last_append]

/-! ## What the definitions of the spec say -/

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

/-- The route and the crossings of the walks of the generator: `n` moves from the cell `e`, with the bridge `b`. -/
inductive Walk (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE) (b : Option Position) (e : Position) :
    Nat → List Position → Std.ExtTreeSet Axis compare → Prop
  | start : Walk th b e 0 [e] (Quint.Set.ofList [])
  | step {n} {g : Generation} {m : Move} : Walk th b e n g.route g.crossed → g.bridge = b → m ∈ movesFrom g th →
      Walk th b e (n + 1) (goOn g m).route (goOn g m).crossed

variable {th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE}
  {b : Option Position} {e : Position} {n : Nat} {r : List Position} {c : Std.ExtTreeSet Axis compare}

/-- A move is a step to a neighbor, or a crossing of the bridge. -/
@[elab_as_elim] theorem Walk.moves
    {motive : ∀ (n : Nat) (r : List Position) (c : Std.ExtTreeSet Axis compare), Walk th b e n r c → Prop}
    (start : motive 0 [e] (Quint.Set.ofList []) .start)
    (plain : ∀ {n r c} (d : Direction) (h : Walk th b e n r c), b ≠ some (move (last r) d) →
      isInside (move (last r) d) th → move (last r) d ∉ r → ∀ h', motive n r c h →
      motive (n + 1) (r ++ [move (last r) d]) c h')
    (cross : ∀ {n r c} (d : Direction) (h : Walk th b e n r c), b = some (move (last r) d) → axisOf d ∉ c →
      isInside (move (move (last r) d) d) th → move (move (last r) d) d ∉ r → ∀ h', motive n r c h →
      motive (n + 1) (r ++ [move (last r) d, move (move (last r) d) d])
        (Quint.Set.union c (Quint.Set.ofList [axisOf d])) h')
    (h : Walk th b e n r c) : motive n r c h := by
  induction h with
  | start => exact start
  | @step n g m h hb hm ih =>
    have hm' := (mem_movesFrom th g m).mp hm
    rw [hb] at hm'
    obtain ⟨d, ⟨h1, h2, h3, rfl⟩ | ⟨h1, h2, h3, h4, rfl⟩⟩ := hm'
    · exact plain d h h1 h2 h3 (.step h hb hm) ih
    · exact cross d h h1 h2 h3 h4 (.step h hb hm) ih

/-- A walk without a bridge can go to any free neighbor. -/
theorem Walk.neighbor (d : Direction) (h : Walk th none e n r c) (hi : isInside (move (last r) d) th)
    (hv : move (last r) d ∉ r) : Walk th none e (n + 1) (r ++ [move (last r) d]) c :=
  .step (g := withRoute (startSeed 0) r c) h rfl
    ((mem_movesFrom th _ _).mpr ⟨d, Or.inl ⟨by simp [withRoute, startSeed], hi, hv, rfl⟩⟩)

theorem Walk.length_pos (h : Walk th b e n r c) : (n : Int) + 1 ≤ length r := by
  induction h using Walk.moves with
  | start => simp
  | plain d _ _ _ _ _ ih => simp; omega
  | cross d _ _ _ _ _ _ ih => simp; omega

theorem Walk.first (h : Walk th b e n r c) : nth r 0 = e := by
  induction h using Walk.moves with
  | start => rfl
  | plain d hw _ _ _ _ ih => rw [Quint.List.nth_append_left _ (by have := hw.length_pos; omega), ih]
  | cross d hw _ _ _ _ _ ih => rw [Quint.List.nth_append_left _ (by have := hw.length_pos; omega), ih]

theorem Walk.last_mem (h : Walk th b e n r c) : last r ∈ r :=
  Quint.List.nth_mem (by have := h.length_pos; omega) (by omega)

theorem Walk.inside (h : Walk th b e n r c) (he : isInside e th) : ∀ p ∈ r, isInside p th := by
  induction h using Walk.moves with
  | start => simpa using he
  | plain d hw _ hi _ _ ih => intro p hp; simp at hp; rcases hp with hp | rfl; exacts [ih p hp, hi]
  | cross d hw _ _ hi _ _ ih =>
    intro p hp; simp at hp
    rcases hp with hp | rfl | rfl
    exacts [ih p hp, isInside_between th (ih _ hw.last_mem) hi, hi]

/-- What the indices of a route say of it: how each cell leads to the next, and that a cell met twice is the
bridge, crossed straight along another axis each time. -/
structure Path (b : Option Position) (r : List Position) (c : Std.ExtTreeSet Axis compare) : Prop where
  next : ∀ i, 0 ≤ i → i + 1 < length r → ∃ d, nth r (i + 1) = move (nth r i) d
  once : ∀ i j, 0 ≤ i → i < j → j < length r → nth r i = nth r j → b = some (nth r i)
  straight : ∀ i, 0 ≤ i → i < length r → b = some (nth r i) →
    0 < i ∧ i + 1 < length r ∧ ∃ d, nth r i = move (nth r (i - 1)) d ∧ nth r (i + 1) = move (nth r i) d ∧ axisOf d ∈ c
  axes : ∀ i j d d', 0 < i → i < j → j < length r → b = some (nth r i) → b = some (nth r j) →
    nth r i = move (nth r (i - 1)) d → nth r j = move (nth r (j - 1)) d' → axisOf d ≠ axisOf d'

theorem Walk.path (h : Walk th b e n r c) (he : b ≠ some e) : Path b r c := by
  induction h using Walk.moves with
  | start =>
    constructor
    · intro i h0 h1; simp at h1; omega
    · intro i j h0 h1 h2; simp at h2; omega
    · intro i h0 h1 hb; simp at h1; obtain rfl : i = 0 := by omega
      exact absurd hb he
    · intro i j _ _ h0 h1 h2; simp at h2; omega
  | @plain n r c d hw hb hi hv _ ih =>
    have hl := hw.length_pos
    have hlast : last r = nth r (length r - 1) := rfl
    have hnew : nth (r ++ [move (last r) d]) (length r) = move (last r) d := by simp
    have hold : ∀ i, i < length r → nth (r ++ [move (last r) d]) i = nth r i :=
      fun i hi => Quint.List.nth_append_left _ hi
    constructor
    · intro i h0 h1
      simp at h1
      rcases Int.lt_or_eq_of_le (show i + 1 ≤ length r by omega) with h | h
      · rw [hold _ h, hold _ (by omega)]; exact ih.next i h0 h
      · rw [h, hnew, hold i (by omega), hlast, show length r - 1 = i by omega]; exact ⟨d, rfl⟩
    · intro i j h0 h1 h2 heq
      simp at h2
      rcases Int.lt_or_eq_of_le (show j ≤ length r by omega) with h | h
      · rw [hold _ h, hold _ (by omega)] at heq; rw [hold _ (by omega)]; exact ih.once i j h0 h1 h heq
      · rw [h, hnew, hold i (by omega)] at heq
        exact absurd (heq ▸ Quint.List.nth_mem h0 (by omega)) hv
    · intro i h0 h1 hbi
      simp at h1
      rcases Int.lt_or_eq_of_le (show i ≤ length r by omega) with h | h
      · rw [hold _ h] at hbi
        obtain ⟨h2, h3, d', h4, h5, h6⟩ := ih.straight i h0 h hbi
        refine ⟨h2, by simp; omega, d', ?_, ?_, h6⟩
        · rw [hold _ h, hold _ (by omega)]; exact h4
        · rw [hold _ h3, hold _ h]; exact h5
      · rw [h, hnew] at hbi; exact absurd hbi hb
    · intro i j d1 d2 h0 h1 h2 hbi hbj
      simp at h2
      rcases Int.lt_or_eq_of_le (show j ≤ length r by omega) with h | h
      · rw [hold _ h] at hbj ⊢; rw [hold _ (by omega)] at hbi
        rw [hold _ (by omega), hold _ (by omega), hold _ (by omega)]
        exact ih.axes i j d1 d2 h0 h1 h hbi hbj
      · rw [h, hnew] at hbj; exact absurd hbj hb
  | @cross n r c d hw hb hx hi hv _ ih =>
    have hl := hw.length_pos
    have hlast : last r = nth r (length r - 1) := rfl
    have hnew : nth (r ++ [move (last r) d, move (move (last r) d) d]) (length r) = move (last r) d := by simp
    have hnew' : nth (r ++ [move (last r) d, move (move (last r) d) d]) (length r + 1) = move (move (last r) d) d := by
      rw [Quint.List.nth_append_right _ (by omega), show length r + 1 - length r = 1 by omega]; rfl
    have hold : ∀ i, i < length r → nth (r ++ [move (last r) d, move (move (last r) d) d]) i = nth r i :=
      fun i hi => Quint.List.nth_append_left _ hi
    have hll : length (r ++ [move (last r) d, move (move (last r) d) d]) = length r + 2 := by simp
    constructor
    · intro i h0 h1
      rw [hll] at h1
      rcases Int.lt_trichotomy (i + 1) (length r) with h | h | h
      · rw [hold _ h, hold _ (by omega)]; exact ih.next i h0 h
      · rw [h, hnew, hold i (by omega), hlast, show length r - 1 = i by omega]; exact ⟨d, rfl⟩
      · obtain rfl : i = length r := by omega
        rw [hnew', hnew]; exact ⟨d, rfl⟩
    · intro i j h0 h1 h2 heq
      rw [hll] at h2
      rcases Int.lt_trichotomy j (length r) with h | h | h
      · rw [hold _ h, hold _ (by omega)] at heq; rw [hold _ (by omega)]; exact ih.once i j h0 h1 h heq
      · rw [h, hnew] at heq; rw [heq]; exact hb
      · obtain rfl : j = length r + 1 := by omega
        rw [hnew'] at heq
        rcases Int.lt_or_eq_of_le (show i ≤ length r by omega) with h' | h'
        · rw [hold _ h'] at heq
          exact absurd (heq ▸ Quint.List.nth_mem h0 h') hv
        · rw [h', hnew] at heq; exact absurd heq.symm (move_ne _ _)
    · intro i h0 h1 hbi
      rw [hll] at h1 ⊢
      rcases Int.lt_trichotomy i (length r) with h | h | h
      · rw [hold _ h] at hbi
        obtain ⟨h2, h3, d', h4, h5, h6⟩ := ih.straight i h0 h hbi
        refine ⟨h2, by omega, d', ?_, ?_, by simp [h6]⟩
        · rw [hold _ h, hold _ (by omega)]; exact h4
        · rw [hold _ h3, hold _ h]; exact h5
      · subst h
        refine ⟨by omega, by omega, d, ?_, ?_, by simp⟩
        · rw [hnew, hold _ (by omega), ← hlast]
        · rw [hnew', hnew]
      · obtain rfl : i = length r + 1 := by omega
        rw [hnew', hb] at hbi
        exact absurd (Option.some.inj hbi).symm (move_ne _ _)
    · intro i j d1 d2 h0 h1 h2 hbi hbj
      rw [hll] at h2
      rcases Int.lt_trichotomy j (length r) with h | h | h
      · rw [hold _ h] at hbj ⊢; rw [hold _ (by omega)] at hbi
        rw [hold _ (by omega), hold _ (by omega), hold _ (by omega)]
        exact ih.axes i j d1 d2 h0 h1 h hbi hbj
      · subst h
        rw [hold _ (by omega)] at hbi
        rw [hnew, hold i (by omega), hold (i - 1) (by omega), hold (length r - 1) (by omega)]
        intro h3 h4 h5
        obtain ⟨_, _, d', h6, _, h7⟩ := ih.straight i (by omega) (by omega) hbi
        have e1 : d1 = d' := move_inj (h3.symm.trans h6)
        have e2 : d = d2 := move_inj h4
        rw [← e1, h5, ← e2] at h7
        exact hx h7
      · obtain rfl : j = length r + 1 := by omega
        rw [hnew', hb] at hbj
        exact absurd (Option.some.inj hbj).symm (move_ne _ _)

/-- A cell is met once at most, but the bridge, met once for each axis. -/
theorem Walk.count (h : Walk th b e n r c) (he : b ≠ some e) :
    (∀ p, b ≠ some p → r.count p ≤ 1) ∧ (∀ p, b = some p → (r.count p : Int) = Quint.Set.size c) := by
  induction h using Walk.moves with
  | start =>
    constructor
    · intro p _; exact List.count_le_length
    · rintro p rfl
      have : ¬ e = p := fun h => he (by rw [h])
      simp [this, Quint.Set.size_ofList]
  | @plain n r c d hw hb hi hv _ ih =>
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
  | @cross n r c d hw hb hx hi hv _ ih =>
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

/-- Every axis the bridge was crossed along was, at some index. -/
theorem Walk.axis_met {b : Option Position} {e : Position} {n : Nat} {r : List Position}
    {c : Std.ExtTreeSet Axis compare} (h : Walk th b e n r c) : ∀ a ∈ c, ∃ i d, 0 < i ∧ i + 1 < length r ∧
      b = some (nth r i) ∧ nth r i = move (nth r (i - 1)) d ∧ axisOf d = a := by
  induction h using Walk.moves with
  | start => intro a ha; simp at ha
  | @plain n r c d hw hb hi hv _ ih =>
    intro a ha
    obtain ⟨i, d', h0, h1, h2, h3, h4⟩ := ih a ha
    refine ⟨i, d', h0, by simp; omega, ?_, ?_, h4⟩
    · rw [Quint.List.nth_append_left _ (by omega)]; exact h2
    · rw [Quint.List.nth_append_left _ (by omega), Quint.List.nth_append_left _ (by omega)]; exact h3
  | @cross n r c d hw hb hx hi hv _ ih =>
    intro a ha
    have hl := hw.length_pos
    simp at ha
    rcases ha with ha | rfl
    · obtain ⟨i, d', h0, h1, h2, h3, h4⟩ := ih a ha
      refine ⟨i, d', h0, by simp; omega, ?_, ?_, h4⟩
      · rw [Quint.List.nth_append_left _ (by omega)]; exact h2
      · rw [Quint.List.nth_append_left _ (by omega), Quint.List.nth_append_left _ (by omega)]; exact h3
    · refine ⟨length r, d, by omega, by simp, ?_, ?_, rfl⟩
      · simpa using hb
      · rw [Quint.List.nth_append_left (i := length r - 1) _ (by omega)]; simp [last_eq]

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

/-- A finished route: a walk of two cells or more that leaves the board at both ends, and never at the bridge. -/
structure Route (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE) (b : Option Position) (en ex : Endpoint) (r : List Position)
    (c : Std.ExtTreeSet Axis compare) : Prop where
  walk : ∃ n, Walk th b en.position n r c
  entry : en ∈ PORTS th
  exit : ex ∈ portsAt (last r) th
  bridge : ∀ p, b = some p → p ∈ BRIDGE_SITES th
  two : 2 ≤ length r

namespace Route

variable {b : Option Position} {en ex : Endpoint} {r : List Position} {c : Std.ExtTreeSet Axis compare}

theorem en_in (h : Route th b en ex r c) : isInside en.position th := ((mem_PORTS th _).mp h.entry).1

theorem en_out (h : Route th b en ex r c) : ¬ isInside (move en.position en.side) th := ((mem_PORTS th _).mp h.entry).2

theorem ex_out (h : Route th b en ex r c) : ¬ isInside (move ex.position ex.side) th :=
  ((mem_PORTS th _).mp ((mem_portsAt th _ _).mp h.exit).1).2

theorem ex_last (h : Route th b en ex r c) : ex.position = last r := ((mem_portsAt th _ _).mp h.exit).2

theorem bridge_in (h : Route th b en ex r c) : ∀ p, b = some p → ∀ d, isInside (move p d) th :=
  fun p hp => ((mem_BRIDGE_SITES th p).mp (h.bridge p hp)).2

theorem entry_ne (h : Route th b en ex r c) : b ≠ some en.position :=
  fun hb => h.en_out (h.bridge_in _ hb _)

theorem path (h : Route th b en ex r c) : Path b r c := by
  obtain ⟨n, hw⟩ := h.walk; exact hw.path h.entry_ne

theorem first (h : Route th b en ex r c) : nth r 0 = en.position := by
  obtain ⟨n, hw⟩ := h.walk; exact hw.first

theorem inside (h : Route th b en ex r c) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r) : isInside (nth r i) th := by
  obtain ⟨n, hw⟩ := h.walk; exact hw.inside h.en_in _ (Quint.List.nth_mem h0 h1)

theorem next_move (h : Route th b en ex r c) {i : Int} (h0 : 0 ≤ i) (h1 : i + 1 < length r) :
    nth r (i + 1) = move (nth r i) (sideAfter r ex i) := by
  obtain ⟨d, hd⟩ := h.path.next i h0 h1
  unfold sideAfter
  rw [ite_eq_right (by rw [decide_eq_true_eq]; omega), hd, directionTo_move]

theorem prev_move (h : Route th b en ex r c) {i : Int} (h0 : 0 < i) (h1 : i < length r) :
    nth r (i - 1) = move (nth r i) (sideBefore r en i) := by
  obtain ⟨d, hd⟩ := h.path.next (i - 1) (by omega) (by omega)
  rw [show i - 1 + 1 = i by omega] at hd
  unfold sideBefore
  rw [ite_eq_right (by rw [decide_eq_true_eq]; omega), hd, directionTo_move', move_opposite]

theorem prev_next (h : Route th b en ex r c) {i : Int} (h0 : 0 ≤ i) (h1 : i + 1 < length r) :
    sideBefore r en (i + 1) = opposite (sideAfter r ex i) := by
  have := h.next_move h0 h1
  unfold sideBefore
  rw [ite_eq_right (by rw [decide_eq_true_eq]; omega), show i + 1 - 1 = i by omega, this, directionTo_move']

theorem prev_out (h : Route th b en ex r c) : ¬ isInside (move (nth r 0) (sideBefore r en 0)) th := by
  rw [h.first]; simpa [sideBefore] using h.en_out

theorem next_out (h : Route th b en ex r c) : ¬ isInside (move (nth r (length r - 1)) (sideAfter r ex (length r - 1))) th := by
  have : nth r (length r - 1) = ex.position := h.ex_last.symm
  rw [this]; simpa [sideAfter] using h.ex_out

/-- The bridge is crossed straight. -/
theorem bridge_straight (h : Route th b en ex r c) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r)
    (hb : b = some (nth r i)) : 0 < i ∧ i + 1 < length r ∧ sideAfter r ex i = opposite (sideBefore r en i) := by
  obtain ⟨h2, h3, d, h4, h5, -⟩ := h.path.straight i h0 h1 hb
  refine ⟨h2, h3, ?_⟩
  have e1 : sideAfter r ex i = d := move_inj ((h.next_move h0 h3).symm.trans h5)
  have e2 : sideBefore r en i = opposite d := by
    apply move_inj (p := nth r i)
    rw [← h.prev_move h2 h1]
    conv => rhs; rw [h4]
    rw [move_opposite]
  rw [e1, e2, opposite_opposite]

/-- Elsewhere the route comes and leaves by two different sides. -/
theorem sides_ne (h : Route th b en ex r c) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r)
    (hb : b ≠ some (nth r i)) : sideBefore r en i ≠ sideAfter r ex i := by
  intro heq
  have h2 := h.two
  by_cases hi : i = 0
  · subst hi
    apply h.prev_out
    rw [heq, ← h.next_move (by omega) (by omega)]
    exact h.inside (by omega) (by omega)
  · by_cases hl : i = length r - 1
    · subst hl
      apply h.next_out
      rw [← heq, ← h.prev_move (by omega) (by omega)]
      exact h.inside (by omega) (by omega)
    · have e : nth r (i - 1) = nth r (i + 1) := by
        rw [h.prev_move (by omega) h1, h.next_move h0 (by omega), heq]
      have hb1 := h.path.once (i - 1) (i + 1) (by omega) (by omega) (by omega) e
      obtain ⟨h3, h4, d, h5, h6, -⟩ := h.path.straight (i - 1) (by omega) (by omega) hb1
      obtain ⟨h7, h8, d', h9, h10, -⟩ := h.path.straight (i + 1) (by omega) (by omega) (e ▸ hb1)
      apply h.path.axes (i - 1) (i + 1) d d' h3 (by omega) (by omega) hb1 (e ▸ hb1) h5 h9
      rw [show i - 1 + 1 = i by omega] at h6
      rw [show i + 1 - 1 = i by omega, ← e] at h9
      have : d' = opposite d := by
        apply move_inj (p := nth r i)
        rw [← h9]; conv => rhs; rw [h6]
        rw [move_opposite]
      rw [this, axisOf_opposite]

/-- The track of a rail: its two sides. -/
theorem track_rail (h : Route th b en ex r c) {i : Int} (h0 : 0 ≤ i) (h1 : i < length r)
    (hb : b ≠ some (nth r i)) :
    Quint.Map.get (trackAlong r en ex) (nth r i) = Quint.Set.ofList [sideBefore r en i, sideAfter r ex i] := by
  apply Std.ExtTreeSet.ext_mem
  intro d
  rw [mem_track (Quint.List.nth_mem h0 h1)]
  simp only [Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false]
  constructor
  · rintro ⟨j, h2, h3, h4, hd⟩
    have : j = i := by
      rcases Int.lt_trichotomy j i with h' | h' | h'
      · exact absurd (h.path.once j i h2 h' h1 h4) (h4 ▸ hb)
      · exact h'
      · exact absurd (h.path.once i j h0 h' h3 h4.symm) hb
    exact this ▸ hd
  · intro hd; exact ⟨i, h0, h1, rfl, hd⟩

/-- The track of the bridge once it is crossed both ways: its four sides. -/
theorem track_bridge (h : Route th b en ex r c) (hc : ∀ a, a ∈ c) {p : Position} (hb : b = some p) :
    p ∈ r ∧ Quint.Map.get (trackAlong r en ex) p = DIRECTIONS := by
  obtain ⟨n, hw⟩ := h.walk
  have key : ∀ d, ∃ i, 0 ≤ i ∧ i < length r ∧ nth r i = p ∧ (d = sideBefore r en i ∨ d = sideAfter r ex i) := by
    intro d
    obtain ⟨i, d', h0, h1, h2, h3, h4⟩ := hw.axis_met _ (hc (axisOf d))
    have hp : nth r i = p := Option.some.inj (h2.symm.trans hb)
    refine ⟨i, by omega, by omega, hp, ?_⟩
    have e1 : sideBefore r en i = opposite d' := by
      apply move_inj (p := nth r i)
      rw [← h.prev_move h0 (by omega)]
      conv => rhs; rw [h3]
      rw [move_opposite]
    have e2 := (h.bridge_straight (by omega) (by omega) h2).2.2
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

end Route

end

section

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  {th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE}

namespace Route

variable {b : Option Position} {en ex : Endpoint} {r s : List Position}
  {c c' : Std.ExtTreeSet Axis compare}

/-- Two routes that come to the same cell by the same side leave it by the same side, when the track of
the cell is given. -/
theorem same_side (hr : Route th b en ex r c) (hs : Route th b en ex s c')
    (ht : ∀ p ∈ r, b ≠ some p → Quint.Map.get (trackAlong s en ex) p = Quint.Map.get (trackAlong r en ex) p)
    {i : Int} (h0 : 0 ≤ i) (h1 : i < length r) (h2 : i < length s) (hc : nth s i = nth r i)
    (hp : sideBefore s en i = sideBefore r en i) : sideAfter s ex i = sideAfter r ex i := by
  by_cases hb : b = some (nth r i)
  · rw [(hr.bridge_straight h0 h1 hb).2.2, (hs.bridge_straight h0 h2 (hc ▸ hb)).2.2, hp]
  · have e := ht _ (Quint.List.nth_mem h0 h1) hb
    rw [hr.track_rail h0 h1 hb, ← hc, hs.track_rail h0 h2 (hc ▸ hb)] at e
    have : sideAfter s ex i ∈ (Quint.Set.ofList [sideBefore r en i, sideAfter r ex i] : Std.ExtTreeSet Direction compare) := by
      rw [← e]; simp
    simp only [Quint.Set.mem_ofList, List.mem_cons, List.not_mem_nil, or_false] at this
    exact this.resolve_left fun h => hs.sides_ne h0 h2 (hc ▸ hb) (hp.trans h.symm)

/-- A route that has the track of `r` on every cell of `r` but the bridge is `r`. -/
theorem unique (hr : Route th b en ex r c) (hs : Route th b en ex s c')
    (ht : ∀ p ∈ r, b ≠ some p → Quint.Map.get (trackAlong s en ex) p = Quint.Map.get (trackAlong r en ex) p) :
    s = r := by
  have h2r := hr.two
  have h2s := hs.two
  have key : ∀ k : Nat, (k : Int) < length r →
      (k : Int) < length s ∧ nth s k = nth r k ∧ sideBefore s en k = sideBefore r en k := by
    intro k
    induction k with
    | zero => intro _; exact ⟨by simp; omega, by simp [hr.first, hs.first], by simp [sideBefore]⟩
    | succ k ih =>
      intro hk
      push_cast at hk ⊢
      obtain ⟨h1, h2, h3⟩ := ih (by omega)
      have hn := same_side hr hs ht (by omega) (by omega) h1 h2 h3
      have hlt : (k : Int) + 1 < length s := by
        refine Classical.byContradiction fun h => hs.next_out ?_
        rw [show length s - 1 = (k : Int) by omega, hn, h2, ← hr.next_move (by omega) hk]
        exact hr.inside (by omega) hk
      refine ⟨hlt, ?_, ?_⟩
      · rw [hs.next_move (by omega) hlt, hr.next_move (by omega) hk, h2, hn]
      · rw [hs.prev_next (by omega) hlt, hr.prev_next (by omega) hk, hn]
  have hk (i : Int) (h0 : 0 ≤ i) (h1 : i < length r) :
      i < length s ∧ nth s i = nth r i ∧ sideBefore s en i = sideBefore r en i := by
    have := key i.toNat (by omega)
    rwa [show ((i.toNat : Nat) : Int) = i by omega] at this
  obtain ⟨h1, h2, h3⟩ := hk (length r - 1) (by omega) (by omega)
  have hl : length s = length r := by
    refine Classical.byContradiction fun h => hr.next_out ?_
    rw [← same_side hr hs ht (by omega) (by omega) h1 h2 h3, ← h2, ← hs.next_move (by omega) (by omega)]
    exact hs.inside (by omega) (by omega)
  exact list_ext hl fun i h0 h1 => (hk i h0 (by omega)).2.1

/-- A route has one cell for each of its steps, and one step more for a bridge crossed both ways. -/
theorem size_cells (h : Route th b en ex r c) (hc : b ≠ none → c = Quint.Set.ofList [Axis.Vertical, Axis.Horizontal]) :
    Quint.Set.size (cellsOf r) + Quint.Set.size (bridgeCells b) = length r := by
  obtain ⟨n, hw⟩ := h.walk
  obtain ⟨h1, h2⟩ := hw.count h.entry_ne
  cases b with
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

end Route

/-! ## The ride of the train -/

/-- `F` applied `n` times. -/
def iter {β : Type} (F : β → β) : Nat → β → β
  | 0, x => x
  | n + 1, x => iter F n (F x)

theorem iter_succ {β : Type} (F : β → β) (n : Nat) (x : β) : iter F (n + 1) x = F (iter F n x) := by
  induction n generalizing x with
  | zero => rfl
  | succ n ih => exact ih (F x)

theorem foldl_iter {α β : Type} (F : β → β) (l : List α) (x : β) :
    Quint.List.foldl l x (fun y _ => F y) = iter F l.length x := by
  induction l generalizing x with
  | nil => rfl
  | cons a l ih => exact ih (F x)

theorem length_range (i j : Int) : (Quint.List.range i j).length = (j - i).toNat := by
  simp [Quint.List.range]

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

theorem ride_eq (pz : Puzzle) (track : Std.ExtTreeMap Position (Std.ExtTreeSet Direction compare) compare) :
    ride pz track th = iter (fun t => rideOn pz track t th) (2 * ROWS * COLUMNS).toNat ⟨pz.entry, false, 0⟩ := by
  have := foldl_iter (fun t => rideOn pz track t th) (Quint.List.range 0 (2 * ROWS * COLUMNS)) ⟨pz.entry, false, 0⟩
  rw [length_range, Int.sub_zero] at this
  cases th
  exact this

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

theorem mem_bridgeCells (p : Position) (b : Option Position) : p ∈ bridgeCells b ↔ b = some p := by
  cases b <;> simp [bridgeCells, eq_comm]

/-- The train that leaves by the entry follows the route and goes out by the exit. -/
theorem Route.ride {b : Option Position} {en ex : Endpoint} {r : List Position} {c : Std.ExtTreeSet Axis compare}
    (h : Route th b en ex r c) {pz : Puzzle} (hen : pz.entry = en) (hb : pz.bridges = bridgeCells b)
    (hl : length r ≤ 2 * ROWS * COLUMNS) :
    generator.ride pz (trackAlong r en ex) th = ⟨ex, true, length r⟩ := by
  have h2 := h.two
  have hside : ∀ i, 0 ≤ i → i < length r →
      sideOut pz (trackAlong r en ex) ⟨nth r i, sideBefore r en i⟩ = sideAfter r ex i := by
    intro i h0 h1
    unfold sideOut
    rw [hb]
    by_cases hbi : b = some (nth r i)
    · rw [ite_eq_left ((Quint.Set.mem_eq_true _ _).mpr ((mem_bridgeCells _ _).mpr hbi)), (h.bridge_straight h0 h1 hbi).2.2]
    · rw [ite_eq_right (fun hm => hbi ((mem_bridgeCells _ _).mp ((Quint.Set.mem_eq_true _ _).mp hm))),
        h.track_rail h0 h1 hbi, other_side (h.sides_ne h0 h1 hbi)]
  have hin : ∀ k : Nat, (k : Int) < length r →
      iter (fun t => rideOn pz (trackAlong r en ex) t th) k ⟨pz.entry, false, 0⟩ =
        ⟨⟨nth r k, sideBefore r en k⟩, false, k⟩ := by
    intro k
    induction k with
    | zero => intro _; simp [iter, h.first, sideBefore, hen]
    | succ k ih =>
      intro hk
      push_cast at hk
      have hs := hside k (by omega) (by omega)
      have hm := h.next_move (i := k) (by omega) hk
      rw [iter_succ, ih (by omega), rideOn_inside th rfl]
      · dsimp only
        rw [hs, ← hm]
        push_cast
        rw [h.prev_next (by omega) hk]
      · dsimp only
        rw [hs, ← hm]
        exact h.inside (by omega) hk
  have hout : ∀ k : Nat, iter (fun t => rideOn pz (trackAlong r en ex) t th) (r.length + k) ⟨pz.entry, false, 0⟩ =
      ⟨ex, true, length r⟩ := by
    intro k
    induction k with
    | zero =>
      have hr : r.length = (r.length - 1) + 1 := by simp [length] at h2; omega
      have e : ((r.length - 1 : Nat) : Int) = length r - 1 := by simp [length] at h2 ⊢; omega
      have hs := hside (length r - 1) (by omega) (by omega)
      rw [Nat.add_zero, hr, iter_succ, hin _ (by omega), e, rideOn_exit th rfl]
      · dsimp only
        rw [hs]
        have : nth r (length r - 1) = ex.position := h.ex_last.symm
        rw [this]
        simp [sideAfter]
      · dsimp only
        rw [hs]
        exact h.next_out
    | succ k ih =>
      rw [← Nat.add_assoc, iter_succ, ih, rideOn_out th rfl]
  rw [ride_eq]
  have := hout ((2 * ROWS * COLUMNS).toNat - r.length)
  rwa [show r.length + ((2 * ROWS * COLUMNS).toNat - r.length) = (2 * ROWS * COLUMNS).toNat by
    simp [length] at hl h2; omega] at this

end

section

/-! ## The route wins the board -/

theorem hasCrossedBothWays_iff (g : Generation) : hasCrossedBothWays g = true ↔
    (g.bridge ≠ none → g.crossed = Quint.Set.ofList [Axis.Vertical, Axis.Horizontal]) := by
  unfold hasCrossedBothWays
  by_cases h : g.bridge = none <;> simp [h]

/-- What stands around the route is where it is allowed. -/
structure Ground (g : Generation) : Prop where
  stations : ∀ p ∈ g.stations, p ∈ g.route ∧ g.bridge ≠ some p
  routeIce : ∀ p ∈ g.routeIce, p ∈ g.route ∧ g.bridge ≠ some p ∧ runsStraightAt g.route p = true
  groundIce : ∀ p ∈ g.groundIce, p ∉ g.route
  obstacles : ∀ p ∈ g.obstacles, p ∉ g.route
  rails : ∀ p ∈ g.rails, p ∈ g.route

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


/-- The route of the generator wins its board. -/
theorem Route.solved {g : Generation} (h : Route th g.bridge g.entry g.exit g.route g.crossed)
    (hc : hasCrossedBothWays g) (hg : Ground g) :
    isSolved (puzzleOf g) (trackAlong g.route g.entry g.exit) th = true := by
  have h2 := h.two
  rw [hasCrossedBothWays_iff] at hc
  have hR : 0 < ROWS := by have := (isInside_iff th _).mp h.en_in; omega
  have hC : 0 < COLUMNS := by have := (isInside_iff th _).mp h.en_in; omega
  have hbr : ∀ p, p ∈ (puzzleOf g).bridges ↔ g.bridge = some p := fun p => mem_bridgeCells p _
  have hax : ∀ p, g.bridge = some p → ∀ a, a ∈ g.crossed := by
    intro p hp a
    rw [hc (by simp [hp])]
    cases a <;> simp
  have hent : g.entry.position ∈ g.route := h.first ▸ Quint.List.nth_mem (by omega) (by omega)
  have hlast : nth g.route (length g.route - 1) = g.exit.position := h.ex_last.symm
  have hexi : g.exit.position ∈ g.route := hlast ▸ Quint.List.nth_mem (by omega) (by omega)
  rw [isSolved_iff]
  simp only [mem_keys_track, hbr]
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩
  · intro p hp
    refine ⟨fun hb => (h.track_bridge (hax p hb) hb).2, fun hb => ?_⟩
    obtain ⟨i, h0, h1, rfl⟩ := mem_iff_nth.mp hp
    rw [h.track_rail h0 h1 hb, Quint.Set.size_ofList (by simpa using h.sides_ne h0 h1 hb)]
    rfl
  · intro p hp hi
    have hi : p ∈ g.routeIce ∨ p ∈ g.groundIce := by simpa [puzzleOf] using hi
    obtain ⟨-, hb, hs⟩ := hg.routeIce p (hi.resolve_right fun h' => hg.groundIce p h' hp)
    unfold runsStraightAt at hs
    simp only [Quint.Set.exists_eq_true, Quint.Set.mem_to, Bool.and_eq_true, Bool.or_eq_true, decide_eq_true_eq] at hs
    obtain ⟨i, ⟨h0, h1⟩, rfl, hs⟩ := hs
    rw [h.track_rail (by omega) (by omega) hb]
    rw [h.prev_move (by omega) (by omega), h.next_move (by omega) (by omega)] at hs
    have e := same_line (h.sides_ne (by omega) (by omega) hb) hs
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
        refine ⟨fun h' => absurd h' h.prev_out, fun _ => Or.inl ?_⟩
        rw [h.first]; simp [sideBefore, puzzleOf]
      · rw [← h.prev_move (by omega) h1]
        have hm := Quint.List.nth_mem (l := g.route) (i := i - 1) (by omega) (by omega)
        refine ⟨fun _ => ⟨hm, ?_⟩, fun h' => absurd (h.inside (by omega) (by omega)) h'⟩
        rw [mem_track hm]
        refine ⟨i - 1, by omega, by omega, rfl, Or.inr ?_⟩
        have := h.prev_next (i := i - 1) (by omega) (by omega)
        rw [show i - 1 + 1 = i by omega] at this
        rw [this, opposite_opposite]
    · by_cases hi : i = length g.route - 1
      · subst hi
        refine ⟨fun h' => absurd h' h.next_out, fun _ => Or.inr ?_⟩
        rw [hlast]; simp [sideAfter, puzzleOf]
      · rw [← h.next_move h0 (by omega)]
        have hm := Quint.List.nth_mem (l := g.route) (i := i + 1) (by omega) (by omega)
        refine ⟨fun _ => ⟨hm, ?_⟩, fun h' => absurd (h.inside (by omega) (by omega)) h'⟩
        rw [mem_track hm]
        exact ⟨i + 1, by omega, by omega, rfl, Or.inl (h.prev_next h0 (by omega)).symm⟩
  · rintro e (rfl | rfl)
    · refine ⟨hent, (mem_track hent _).mpr ⟨0, by omega, by omega, h.first, Or.inl ?_⟩⟩
      simp [sideBefore, puzzleOf]
    · refine ⟨hexi, (mem_track hexi _).mpr ⟨length g.route - 1, by omega, by omega, hlast, Or.inr ?_⟩⟩
      simp [sideAfter, puzzleOf]
  · intro f hf
    simp only [puzzleOf, Quint.Set.mem_map, Quint.Set.mem_union, Quint.Set.mem_ofList, List.mem_cons,
      List.not_mem_nil, or_false] at hf
    obtain ⟨p, hp, rfl⟩ := hf
    refine ⟨?_, rfl⟩
    rcases hp with (rfl | rfl) | hp
    exacts [hent, hexi, hg.rails p hp]
  · intro p hp ho; exact hg.obstacles p ho hp
  · intro p hp; exact hg.stations p hp
  · have hk : Quint.Map.keys (trackAlong g.route g.entry g.exit) = cellsOf g.route :=
      Std.ExtTreeSet.ext_mem fun p => by rw [mem_keys_track, mem_cellsOf]
    have hs := h.size_cells hc
    have h3 : Quint.Set.size (cellsOf g.route) ≤ ROWS * COLUMNS := by
      refine cells_le (fun p hp => ?_) hR hC
      obtain ⟨i, h0, h1, rfl⟩ := mem_iff_nth.mp ((mem_cellsOf _ _).mp hp)
      exact (isInside_iff th _).mp (h.inside h0 h1)
    have h4 := bridge_size g.bridge
    have h5 : 1 ≤ ROWS * COLUMNS := Int.mul_pos hR hC
    rw [h.ride th (pz := puzzleOf g) rfl rfl (by rw [Int.mul_assoc]; omega), hk]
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

theorem mem_solutionsOf (g : Generation) (r : List Position) : r ∈ solutionsOf g th ↔
    (∃ w ∈ iter (fun known => searchOn g known th) (length g.route - 1).toNat (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])]),
      w.route = r) ∧ last r = g.exit.position ∧
    (∀ row, 0 ≤ row → row < ROWS → rowClue r row = rowClue g.route row) ∧
    (∀ column, 0 ≤ column → column < COLUMNS → columnClue r column = columnClue g.route column) ∧
    isSolved (puzzleOf g) (trackAlong r g.entry g.exit) th = true := by
  have key := foldl_iter (fun known => searchOn g known th) (Quint.List.range 1 (length g.route))
    (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])])
  rw [length_range] at key
  rw [← key]
  cases th
  show r ∈ Quint.Set.filter (Quint.Set.map (Quint.List.foldl (Quint.List.range 1 (length g.route))
    (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])]) (fun y _ => searchOn g y ⟨⟩)) _) _ ↔ _
  generalize Quint.List.foldl (Quint.List.range 1 (length g.route))
    (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])]) (fun y _ => searchOn g y ⟨⟩) = known
  simp only [Quint.Set.mem_filter, Quint.Set.mem_map, Bool.and_eq_true, decide_eq_true_eq, Quint.Set.forall_eq_true,
    Quint.Set.mem_to, and_assoc]
  refine and_congr Iff.rfl (and_congr Iff.rfl (and_congr ?_ (and_congr ?_ Iff.rfl)))
  · exact ⟨fun h x h0 h1 => h x ⟨h0, by omega⟩, fun h x hx => h x hx.1 (by omega)⟩
  · exact ⟨fun h x h0 h1 => h x ⟨h0, by omega⟩, fun h x hx => h x hx.1 (by omega)⟩

/-- A step of the search is a step of a walk. -/
theorem goOn_walk {g : Generation} {e : Position} {n : Nat} {r : List Position}
    {c : Std.ExtTreeSet Axis compare} (h : Walk th g.bridge e n r c) {m : Move}
    (hm : m ∈ movesFrom (withRoute g r c) th) :
    ∃ r' c', goOn (withRoute g r c) m = withRoute g r' c' ∧ Walk th g.bridge e (n + 1) r' c' :=
  ⟨_, _, rfl, .step (g := withRoute g r c) h rfl hm⟩

/-- Everything the search knows is a walk from the entry. -/
theorem search_walk (g : Generation) (k : Nat) : ∀ w ∈ iter (fun known => searchOn g known th) k
      (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])]),
    ∃ n r c, w = withRoute g r c ∧ Walk th g.bridge g.entry.position n r c := by
  induction k with
  | zero =>
    intro w hw
    simp only [iter, Quint.Set.mem_ofList, List.mem_singleton] at hw
    exact ⟨0, _, _, hw, .start⟩
  | succ k ih =>
    intro w' hw'
    rw [iter_succ, mem_searchOn] at hw'
    obtain ⟨⟨w, hw, h⟩, -⟩ := hw'
    obtain ⟨n, r, c, rfl, hwalk⟩ := ih w hw
    rcases h with ⟨-, rfl⟩ | ⟨-, m, hm, rfl⟩
    · exact ⟨n, r, c, rfl, hwalk⟩
    · obtain ⟨r', c', h1, h2⟩ := goOn_walk th hwalk hm
      exact ⟨_, r', c', h1, h2⟩

theorem fits_prefix {g : Generation} {r s : List Position} {c : Std.ExtTreeSet Axis compare} (h : g.route = r ++ s) :
    fitsTheClues g (withRoute g r c) = true := by
  unfold fitsTheClues
  simp only [Bool.and_eq_true, decide_eq_true_eq]
  constructor
  all_goals
    refine Quint.Set.size_le_of_subseteq fun p hp => ?_
    simp only [Quint.Set.mem_filter, mem_cellsOf] at hp ⊢
    exact ⟨by rw [h]; exact List.mem_append_left _ hp.1, hp.2⟩

/-- The search knows every start of the route after as many rounds as it has steps. -/
theorem search_prefix (g : Generation) {n : Nat} {r : List Position} {c : Std.ExtTreeSet Axis compare}
    (h : Walk th g.bridge g.entry.position n r c) (s : List Position) (hs : g.route = r ++ s) :
    withRoute g r c ∈ iter (fun known => searchOn g known th) n (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])]) := by
  induction h using Walk.moves generalizing s with
  | start => simp [iter]
  | @plain n r c d hw h1 h2 h3 _ ih =>
    have h0 : 0 ≤ length s := Int.natCast_nonneg _
    have hl : length g.route = length r + 1 + length s := by rw [hs]; simp; omega
    rw [iter_succ, mem_searchOn]
    refine ⟨⟨_, ih _ (by rw [hs, List.append_assoc]), Or.inr ⟨?_, ⟨none, _⟩, ?_, rfl⟩⟩, fits_prefix hs⟩
    · show length r ≠ length g.route; omega
    · rw [mem_movesFrom]; exact ⟨d, Or.inl ⟨h1, h2, h3, rfl⟩⟩
  | @cross n r c d hw h1 h2 h3 h4 _ ih =>
    have h0 : 0 ≤ length s := Int.natCast_nonneg _
    have hl : length g.route = length r + 2 + length s := by rw [hs]; simp; omega
    rw [iter_succ, mem_searchOn]
    refine ⟨⟨_, ih _ (by rw [hs, List.append_assoc]), Or.inr ⟨?_, ⟨some (axisOf d), _⟩, ?_, rfl⟩⟩, fits_prefix hs⟩
    · show length r ≠ length g.route; omega
    · rw [mem_movesFrom]; exact ⟨d, Or.inr ⟨h1, h2, h3, h4, rfl⟩⟩

/-- The search does not look at the phase. -/
theorem search_phase {g g' : Generation} {a : Phase} (hg : g' = { g with phase := a }) (k : Nat) :
    ∀ r c, withRoute g r c ∈ iter (fun known => searchOn g known th) k
        (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])]) →
      withRoute g' r c ∈ iter (fun known => searchOn g' known th) k
        (Quint.Set.ofList [withRoute g' [g'.entry.position] (Quint.Set.ofList [])]) := by
  subst hg
  induction k with
  | zero =>
    intro r c h
    simp only [iter, Quint.Set.mem_ofList, List.mem_singleton] at h ⊢
    have h1 : r = [g.entry.position] := congrArg Generation.route h
    have h2 : c = Quint.Set.ofList [] := congrArg Generation.crossed h
    rw [h1, h2]
  | succ k ih =>
    intro r' c' h
    rw [iter_succ, mem_searchOn] at h ⊢
    obtain ⟨⟨w, hw, h⟩, hf⟩ := h
    obtain ⟨n, r, c, rfl, hwalk⟩ := search_walk th g _ w hw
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
    obtain ⟨n, r, c, rfl, hwalk⟩ := search_walk th g _ w hw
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
theorem single_solution {g : Generation} (h : Route th g.bridge g.entry g.exit g.route g.crossed)
    (hc : hasCrossedBothWays g) (hg : Ground g)
    (hr : g.rails = innerCells g) : hasASingleSolution g th = true := by
  have h2 := h.two
  suffices H : solutionsOf g th = Quint.Set.ofList [g.route] by
    cases th; exact decide_eq_true H
  apply Std.ExtTreeSet.ext_mem
  intro s
  rw [Quint.Set.mem_ofList, List.mem_singleton, mem_solutionsOf]
  constructor
  · rintro ⟨⟨w, hw, rfl⟩, hl, -, -, hsol⟩
    obtain ⟨n, s, c, rfl, hwalk⟩ := search_walk th g _ w hw
    change last s = _ at hl
    change isSolved _ (trackAlong s g.entry g.exit) th = true at hsol
    show s = g.route
    have hpos := hwalk.length_pos
    have hroute : Route th g.bridge g.entry g.exit s c :=
      { walk := ⟨n, hwalk⟩, entry := h.entry, bridge := h.bridge
        exit := (mem_portsAt th _ _).mpr ⟨((mem_portsAt th _ _).mp h.exit).1, hl.symm⟩
        two := by
          refine Classical.byContradiction fun hn => ?_
          have h1 : length s = 1 := by omega
          have e : nth g.route 0 = nth g.route (length g.route - 1) := by
            rw [h.first, ← hwalk.first]
            have := h.ex_last
            rw [last_eq] at this hl
            rw [← this, ← hl, h1]; rfl
          have := h.path.once 0 (length g.route - 1) (by omega) (by omega) (by omega) e
          rw [h.first] at this
          exact h.entry_ne this }
    refine h.unique hroute fun p hp hb => ?_
    obtain ⟨-, -, -, -, hf, -⟩ := (isSolved_iff th _ _).mp hsol
    refine (hf ⟨Quint.Map.get (trackAlong g.route g.entry g.exit) p, p⟩ ?_).2
    simp only [puzzleOf, Quint.Set.mem_map, Quint.Set.mem_union, Quint.Set.mem_ofList, List.mem_cons,
      List.not_mem_nil, or_false]
    refine ⟨p, ?_, rfl⟩
    rw [hr]
    unfold innerCells
    simp only [Quint.Set.mem_exclude, mem_cellsOf, mem_bridgeCells, Quint.Set.mem_ofList, List.mem_cons,
      List.not_mem_nil, or_false]
    rw [h.first, ← h.ex_last]
    by_cases h' : p = g.entry.position ∨ p = g.exit.position
    · exact Or.inl h'
    · exact Or.inr ⟨⟨hp, h'⟩, hb⟩
  · rintro rfl
    obtain ⟨n, hw⟩ := h.walk
    refine ⟨⟨withRoute g g.route g.crossed, ?_, rfl⟩, h.ex_last.symm, fun _ _ _ => rfl, fun _ _ _ => rfl,
      h.solved th hc hg⟩
    have hn := hw.length_pos
    have hstay : ∀ k : Nat, withRoute g g.route g.crossed ∈ iter (fun known => searchOn g known th) (n + k)
        (Quint.Set.ofList [withRoute g [g.entry.position] (Quint.Set.ofList [])]) := by
      intro k
      induction k with
      | zero => exact search_prefix th g hw [] (by simp)
      | succ k ih =>
        rw [← Nat.add_assoc, iter_succ, mem_searchOn]
        exact ⟨⟨_, ih, Or.inl ⟨rfl, rfl⟩⟩, fits_prefix (s := []) (by simp)⟩
    have := hstay ((length g.route - 1).toNat - n)
    rwa [show n + ((length g.route - 1).toNat - n) = (length g.route - 1).toNat by omega] at this

end

section

/-! ## The L taken when every walk failed -/

theorem range_succ {i j : Int} (h : i ≤ j) : Quint.List.range i (j + 1) = Quint.List.range i j ++ [j] := by
  unfold Quint.List.range
  rw [show (j + 1 - i).toNat = (j - i).toNat + 1 by omega, List.range_succ, List.map_append]
  simp; omega

theorem range_self (i : Int) : Quint.List.range i i = [] := by simp [Quint.List.range]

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

theorem alongRow_walk {p : Position} (hp : isInside p th) (hc : p.column = 0 ∨ p.column = COLUMNS - 1) (k : Nat)
    (hk : (k : Int) < COLUMNS) :
    Walk th none p k (alongRow p (k + 1) th) (Quint.Set.ofList []) ∧
      last (alongRow p (k + 1) th) = ⟨awayFrom p.column COLUMNS k, p.row⟩ ∧
      ∀ q ∈ alongRow p (k + 1) th, q.row = p.row ∧ ∃ i, 0 ≤ i ∧ i ≤ (k : Int) ∧ q.column = awayFrom p.column COLUMNS i := by
  rw [isInside_iff] at hp
  induction k with
  | zero =>
    have e : alongRow p (((0 : Nat) : Int) + 1) th = [p] := by
      have : awayFrom p.column COLUMNS 0 = p.column := by rw [awayFrom_eq]; split <;> omega
      simp only [alongRow_eq]
      rw [range_succ (by omega)]
      show [(⟨awayFrom p.column COLUMNS 0, p.row⟩ : Position)] = _
      rw [this]
    rw [e]
    have : awayFrom p.column COLUMNS 0 = p.column := by rw [awayFrom_eq]; split <;> omega
    refine ⟨.start, ?_, ?_⟩
    · show p = _; rw [Int.natCast_zero, this]
    · intro q hq; simp at hq; subst hq; exact ⟨rfl, 0, by omega, by omega, this.symm⟩
  | succ k ih =>
    obtain ⟨h1, h2, h3⟩ := ih (by omega)
    push_cast at hk ⊢
    have e : alongRow p ((k : Int) + 1 + 1) th = alongRow p (k + 1) th ++ [⟨awayFrom p.column COLUMNS (k + 1), p.row⟩] := by
      simp only [alongRow_eq]
      rw [range_succ (i := 0) (j := (k : Int) + 1) (by omega), Quint.List.foldl_append]
      rfl
    have hd : (⟨awayFrom p.column COLUMNS (k + 1), p.row⟩ : Position) =
        move (last (alongRow p (k + 1) th)) (if p.column = 0 then .East else .West) := by
      rw [h2]
      apply Position.ext' <;> by_cases h : p.column = 0 <;> simp [h, move_row, move_column, awayFrom_eq]
      omega
    have hnew : (⟨awayFrom p.column COLUMNS (k + 1), p.row⟩ : Position) ∉ alongRow p (k + 1) th := by
      intro h
      obtain ⟨-, i, h4, h5, h6⟩ := h3 _ h
      simp only [awayFrom_eq] at h6
      split at h6 <;> omega
    rw [e]
    refine ⟨?_, last_append _ _, ?_⟩
    · have hin : isInside ⟨awayFrom p.column COLUMNS (k + 1), p.row⟩ th := by
        rw [isInside_iff]; simp only [awayFrom_eq]; split <;> omega
      rw [hd] at hnew hin ⊢
      exact .neighbor _ h1 hin hnew
    · intro q hq
      rcases List.mem_append.mp hq with hq | hq
      · obtain ⟨h4, i, h5, h6, h7⟩ := h3 q hq
        exact ⟨h4, i, h5, by omega, h7⟩
      · simp only [List.mem_singleton] at hq
        subst hq
        exact ⟨rfl, (k : Int) + 1, by omega, by omega, rfl⟩

theorem alongRowThenColumn_walk {p : Position} (hp : isInside p th) (hc : p.column = 0 ∨ p.column = COLUMNS - 1)
    (hr : p.row = 0 ∨ p.row = ROWS - 1) (k : Nat) (hk : (k : Int) < ROWS) :
    Walk th none p ((COLUMNS - 1).toNat + k) (alongRowThenColumn p (k + 1) th) (Quint.Set.ofList []) ∧
      last (alongRowThenColumn p (k + 1) th) = ⟨awayFrom p.column COLUMNS (COLUMNS - 1), awayFrom p.row ROWS k⟩ ∧
      ∀ q ∈ alongRowThenColumn p (k + 1) th, ∃ i, 0 ≤ i ∧ i ≤ (k : Int) ∧ q.row = awayFrom p.row ROWS i := by
  have hp' := hp
  rw [isInside_iff] at hp
  have h0 : awayFrom p.row ROWS 0 = p.row := by rw [awayFrom_eq]; split <;> omega
  induction k with
  | zero =>
    have e : alongRowThenColumn p (((0 : Nat) : Int) + 1) th = alongRow p COLUMNS th := by
      simp only [alongRowThenColumn_eq]
      rw [show ((0 : Nat) : Int) + 1 = 1 by omega, range_self]; rfl
    obtain ⟨h1, h2, h3⟩ := alongRow_walk th hp' hc (COLUMNS - 1).toNat (by omega)
    rw [show (((COLUMNS - 1).toNat : Nat) : Int) = COLUMNS - 1 by omega, show COLUMNS - 1 + 1 = COLUMNS by omega] at h1 h2 h3
    rw [e, Int.natCast_zero, h0]
    exact ⟨h1, h2, fun q hq => ⟨0, by omega, by omega, by rw [h0]; exact (h3 q hq).1⟩⟩
  | succ k ih =>
    obtain ⟨h1, h2, h3⟩ := ih (by omega)
    push_cast at hk ⊢
    have e : alongRowThenColumn p ((k : Int) + 1 + 1) th =
        alongRowThenColumn p (k + 1) th ++ [⟨awayFrom p.column COLUMNS (COLUMNS - 1), awayFrom p.row ROWS (k + 1)⟩] := by
      simp only [alongRowThenColumn_eq]
      rw [range_succ (i := 1) (j := (k : Int) + 1) (by omega), Quint.List.foldl_append]
      rfl
    have hd : (⟨awayFrom p.column COLUMNS (COLUMNS - 1), awayFrom p.row ROWS (k + 1)⟩ : Position) =
        move (last (alongRowThenColumn p (k + 1) th)) (if p.row = 0 then .South else .North) := by
      rw [h2]
      apply Position.ext' <;> by_cases h : p.row = 0 <;> simp [h, move_row, move_column, awayFrom_eq]
      omega
    have hnew : (⟨awayFrom p.column COLUMNS (COLUMNS - 1), awayFrom p.row ROWS (k + 1)⟩ : Position) ∉ alongRowThenColumn p (k + 1) th := by
      intro h
      obtain ⟨i, h4, h5, h6⟩ := h3 _ h
      simp only [awayFrom_eq] at h6
      split at h6 <;> omega
    rw [e]
    refine ⟨?_, last_append _ _, ?_⟩
    · have hin : isInside ⟨awayFrom p.column COLUMNS (COLUMNS - 1), awayFrom p.row ROWS (k + 1)⟩ th := by
        rw [isInside_iff]; simp only [awayFrom_eq]; split <;> split <;> omega
      rw [hd] at hnew hin ⊢
      exact .neighbor _ h1 hin hnew
    · intro q hq
      rcases List.mem_append.mp hq with hq | hq
      · obtain ⟨i, h5, h6, h7⟩ := h3 q hq
        exact ⟨i, h5, by omega, h7⟩
      · simp only [List.mem_singleton] at hq
        subst hq
        exact ⟨(k : Int) + 1, by omega, by omega, rfl⟩

/-- The L is a walk of two cells or more. -/
theorem fallback_walk {p : Position} (hp : isInside p th) (hc : p ∈ CORNERS th) (h2 : 2 ≤ ROWS * COLUMNS) :
    ∃ n, Walk th none p n (fallbackRoute p th) (Quint.Set.ofList []) ∧ 2 ≤ length (fallbackRoute p th) := by
  rw [mem_CORNERS] at hc
  have hp' := hp
  rw [isInside_iff] at hp
  have h := (alongRowThenColumn_walk th hp' hc.2 hc.1 (ROWS - 1).toNat (by omega)).1
  rw [show (((ROWS - 1).toNat : Nat) : Int) + 1 = ROWS by omega, ← fallbackRoute_eq th] at h
  refine ⟨_, h, ?_⟩
  have := h.length_pos
  have h3 : 3 ≤ ROWS + COLUMNS := by
    refine Classical.byContradiction fun hn => ?_
    have e1 : ROWS = 1 := by omega
    have e2 : COLUMNS = 1 := by omega
    rw [e1, e2] at h2; omega
  omega

end

section

/-! ## What holds at each phase -/

/-- No ground is placed yet. -/
def Blank (g : Generation) : Prop :=
  g.stations = Quint.Set.ofList [] ∧ g.routeIce = Quint.Set.ofList [] ∧ g.groundIce = Quint.Set.ofList [] ∧
    g.obstacles = Quint.Set.ofList [] ∧ g.rails = Quint.Set.ofList []

variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}

/-- The route so far is a walk from an entry of the board. -/
structure Started (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)
    (g : Generation) : Prop where
  blank : Blank g
  entry : g.entry ∈ PORTS th
  bridge : ∀ p, g.bridge = some p → p ∈ BRIDGE_SITES th
  walk : ∃ n, Walk th g.bridge g.entry.position n g.route g.crossed

/-- What holds at each phase of the generation. -/
structure Good (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)
    (g : Generation) : Prop where
  entry : g.phase = .ChoosingEntry → Blank g ∧ g.bridge = none ∧ g.crossed = Quint.Set.ofList []
  walking : g.phase = .Walking → Started th g
  exit : g.phase = .ChoosingExit → Started th g ∧ 2 ≤ Quint.List.length g.route ∧ hasCrossedBothWays g
  placed : g.phase ≠ .ChoosingEntry → g.phase ≠ .Walking → g.phase ≠ .ChoosingExit →
    Route th g.bridge g.entry g.exit g.route g.crossed ∧ hasCrossedBothWays g ∧ Ground g

variable {th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE}

theorem good_startSeed (g : Generation) (n a b : Int)
    (h : g = { startSeed n with failedBridgeWalks := a, failedWalks := b }) : Good th g := by
  subst h
  constructor
  · intro _; exact ⟨⟨rfl, rfl, rfl, rfl, rfl⟩, rfl, rfl⟩
  · intro h; exact absurd h (by simp [startSeed])
  · intro h; exact absurd h (by simp [startSeed])
  · intro h; exact absurd rfl h

theorem good_walking {g : Generation} (hp : g.phase = .Walking) (h : Started th g) : Good th g :=
  ⟨by simp [hp], fun _ => h, by simp [hp], fun _ h' => absurd hp h'⟩

theorem good_exit {g : Generation} (hp : g.phase = .ChoosingExit) (h : Started th g)
    (h2 : 2 ≤ Quint.List.length g.route) (hc : hasCrossedBothWays g) : Good th g :=
  ⟨by simp [hp], by simp [hp], fun _ => ⟨h, h2, hc⟩, fun _ _ h' => absurd hp h'⟩

theorem good_placed {g : Generation}
    (hp : g.phase ≠ .ChoosingEntry ∧ g.phase ≠ .Walking ∧ g.phase ≠ .ChoosingExit)
    (h : Route th g.bridge g.entry g.exit g.route g.crossed ∧ hasCrossedBothWays g ∧ Ground g) : Good th g :=
  ⟨fun h' => absurd h' hp.1, fun h' => absurd h' hp.2.1, fun h' => absurd h' hp.2.2, fun _ _ _ => h⟩

theorem mem_innerCells {g : Generation} {p : Position} (h : p ∈ innerCells g) : p ∈ g.route ∧ g.bridge ≠ some p := by
  unfold innerCells at h
  simp only [Quint.Set.mem_exclude, mem_cellsOf, mem_bridgeCells] at h
  exact ⟨h.1.1, h.2⟩

section
variable {OBSTACLE_PERCENT : Int} {BRIDGE : Bool} {MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES : Int}
  {SPARE_RAILS : Bool} {COLUMNS STATIONS ICE : Int}
  (th : Theory OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
    SPARE_RAILS COLUMNS STATIONS ICE)

theorem mem_groundCells (g : Generation) (p : Position) : p ∈ groundCells g th → p ∉ g.route := by
  cases th
  show p ∈ Quint.Set.exclude _ _ → _
  simp

theorem mem_groundIceSites (g : Generation) (p : Position) : p ∈ groundIceSites g th → p ∉ g.route := by
  have h := mem_groundCells th g p
  cases th
  show p ∈ Quint.Set.exclude _ _ → _
  rw [Quint.Set.mem_exclude]
  exact fun h' => h h'.1

theorem mem_obstacleSites (g : Generation) (p : Position) : p ∈ obstacleSites g th → p ∉ g.route := by
  have h := mem_groundCells th g p
  cases th
  show p ∈ Quint.Set.exclude (Quint.Set.exclude _ _) _ → _
  rw [Quint.Set.mem_exclude, Quint.Set.mem_exclude]
  exact fun h' => h h'.1.1

theorem isFinished_crossed (g : Generation) (h : isFinished g th = true) : hasCrossedBothWays g := by
  cases th
  change (((_ && _) && _) && _) = true at h
  simp only [Bool.and_eq_true] at h
  exact h.1.1.1

theorem take_eq (g : Generation) (m : Move) : take g m th =
    { goOn g m with phase := if isFinished (goOn g m) th = true then .ChoosingExit else .Walking } := by
  cases th; rfl

/-- The ground phases follow each other. -/
theorem phaseAfterGround_placed (g : Generation) (h : ¬ phaseAfterGround g th = g.phase) :
    (g.phase ≠ .ChoosingEntry ∧ g.phase ≠ .Walking ∧ g.phase ≠ .ChoosingExit) ∧
      (phaseAfterGround g th ≠ .ChoosingEntry ∧ phaseAfterGround g th ≠ .Walking ∧
        phaseAfterGround g th ≠ .ChoosingExit) ∧ phaseAfterGround g th ≠ .Done := by
  have key : ∀ (c1 c2 c3 c4 : Bool), phaseAfterGround g th =
      (if (decide (g.phase = .PlacingStations) && c1) = true then .PlacingRouteIce
      else if (decide (g.phase = .PlacingRouteIce) && c2) = true then .PlacingGroundIce
      else if (decide (g.phase = .PlacingGroundIce) && c3) = true then .PlacingObstacles
      else if (decide (g.phase = .PlacingObstacles) && c4) = true then .CheckingBridge
      else g.phase) →
      (g.phase ≠ .ChoosingEntry ∧ g.phase ≠ .Walking ∧ g.phase ≠ .ChoosingExit) ∧
        (phaseAfterGround g th ≠ .ChoosingEntry ∧ phaseAfterGround g th ≠ .Walking ∧
          phaseAfterGround g th ≠ .ChoosingExit) ∧ phaseAfterGround g th ≠ .Done := by
    intro c1 c2 c3 c4 e
    rw [e] at h ⊢
    cases hp : g.phase <;> cases c1 <;> cases c2 <;> cases c3 <;> cases c4 <;> simp_all
  cases th
  exact key _ _ _ _ rfl

/-- The same route with other grounds. -/
theorem good_ground {g g' : Generation} (hg : Ground g')
    (hp : g'.phase ≠ .ChoosingEntry ∧ g'.phase ≠ .Walking ∧ g'.phase ≠ .ChoosingExit)
    (h : Route th g.bridge g.entry g.exit g.route g.crossed ∧ hasCrossedBothWays g ∧ Ground g)
    (e : g'.bridge = g.bridge ∧ g'.entry = g.entry ∧ g'.exit = g.exit ∧ g'.route = g.route ∧ g'.crossed = g.crossed) :
    Good th g' := by
  obtain ⟨e1, e2, e3, e4, e5⟩ := e
  refine good_placed hp ⟨?_, ?_, hg⟩
  · rw [e1, e2, e3, e4, e5]; exact h.1
  · unfold hasCrossedBothWays; rw [e1, e5]; exact h.2.1

theorem mem_add {s : Std.ExtTreeSet Position compare} {x p : Position}
    (h : p ∈ Quint.Set.union s (Quint.Set.ofList [x])) : p ∈ s ∨ p = x := by
  simpa using h

end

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

theorem good_step (h2 : 2 ≤ ROWS * COLUMNS)
    (s s' : State (FieldAbstractType OBSTACLE_PERCENT BRIDGE MIN_BRIDGE_SIZE MAX_BRIDGE_WALKS MAX_WALKS ROWS SEED_TRIES
      SPARE_RAILS COLUMNS STATIONS ICE))
    (h : Good th s.gen) (hs : Step th s s') : Good th s'.gen := by
  cases hs with
  | startBridgeWalkAt x y hx hy hp =>
    obtain ⟨hb, -, hc⟩ := h.entry hp
    refine good_walking rfl ⟨hb, hx, fun p e => by cases e; exact hy, 0, ?_⟩
    dsimp only
    rw [hc]; exact .start
  | startWalkAt x hx hp =>
    obtain ⟨hb, hn, hc⟩ := h.entry hp
    refine good_walking rfl ⟨hb, hx, fun p e => absurd (hn.symm.trans e) (by simp), 0, ?_⟩
    dsimp only
    rw [hc]; exact .start
  | advance m hp hm =>
    have hs := h.walking hp
    obtain ⟨n, hw⟩ := hs.walk
    obtain ⟨r, c, e, hw'⟩ := goOn_walk (g := s.gen) th hw hm
    change goOn s.gen m = _ at e
    have hs' : Started th (goOn s.gen m) := by
      rw [e]; exact ⟨hs.blank, hs.entry, hs.bridge, _, hw'⟩
    have hl : 2 ≤ Quint.List.length (goOn s.gen m).route := by
      rw [e]
      have := hw'.length_pos
      show 2 ≤ Quint.List.length r
      omega
    dsimp only
    rw [take_eq]
    by_cases hf : isFinished (goOn s.gen m) th = true
    · rw [ite_eq_left hf]
      exact good_exit rfl ⟨hs'.blank, hs'.entry, hs'.bridge, hs'.walk⟩ hl (isFinished_crossed th _ hf)
    · rw [ite_eq_right hf]
      exact good_walking rfl ⟨hs'.blank, hs'.entry, hs'.bridge, hs'.walk⟩
  | giveUpWalk => exact good_startSeed _ _ _ _ rfl
  | fallBackFrom x hx hp _ _ hcorner =>
    obtain ⟨hb, hn, hc⟩ := h.entry hp
    obtain ⟨n, hw, hl⟩ := fallback_walk th ((mem_PORTS th x).mp hx).1 hcorner h2
    refine good_exit rfl ⟨hb, hx, fun p e => absurd (hn.symm.trans e) (by simp), n, ?_⟩ hl
      ((hasCrossedBothWays_iff _).mpr fun h' => absurd hn h')
    dsimp only
    rw [hc, hn]; exact hw
  | leaveBy x hx hp hat =>
    obtain ⟨hs, hl, hc⟩ := h.exit hp
    obtain ⟨b1, b2, b3, b4, b5⟩ := hs.blank
    refine good_placed (by simp) ⟨⟨hs.walk, hs.entry, hat, hs.bridge, hl⟩, hc, ?_⟩
    constructor <;> dsimp only <;> simp [b1, b2, b3, b4, b5]
  | placeStation x _ hp _ hx =>
    have hh := h.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    have hg := hh.2.2
    refine good_ground th ⟨fun p hm => ?_, hg.routeIce, hg.groundIce, hg.obstacles, hg.rails⟩ (by simp [hp]) hh
      ⟨rfl, rfl, rfl, rfl, rfl⟩
    rcases mem_add hm with hm | rfl
    · exact hg.stations p hm
    · exact mem_innerCells ((Quint.Set.mem_exclude _ _ _).mp hx).1
  | placeRouteIce x _ hp _ hx =>
    have hh := h.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    have hg := hh.2.2
    refine good_ground th ⟨hg.stations, fun p hm => ?_, hg.groundIce, hg.obstacles, hg.rails⟩ (by simp [hp]) hh
      ⟨rfl, rfl, rfl, rfl, rfl⟩
    rcases mem_add hm with hm | rfl
    · exact hg.routeIce p hm
    · unfold routeIceSites at hx
      simp only [Quint.Set.mem_exclude, Quint.Set.mem_filter] at hx
      exact ⟨(mem_innerCells hx.1.1.1).1, (mem_innerCells hx.1.1.1).2, hx.1.1.2⟩
  | placeGroundIce x _ hp _ hx =>
    have hh := h.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    have hg := hh.2.2
    refine good_ground th ⟨hg.stations, hg.routeIce, fun p hm => ?_, hg.obstacles, hg.rails⟩ (by simp [hp]) hh
      ⟨rfl, rfl, rfl, rfl, rfl⟩
    rcases mem_add hm with hm | rfl
    · exact hg.groundIce p hm
    · exact mem_groundIceSites th s.gen p hx
  | placeObstacle x _ hp _ hx =>
    have hh := h.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    have hg := hh.2.2
    refine good_ground th ⟨hg.stations, hg.routeIce, hg.groundIce, fun p hm => ?_, hg.rails⟩ (by simp [hp]) hh
      ⟨rfl, rfl, rfl, rfl, rfl⟩
    rcases mem_add hm with hm | rfl
    · exact hg.obstacles p hm
    · exact mem_obstacleSites th s.gen p hx
  | imposeRail x hp _ hx =>
    have hh := h.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    have hg := hh.2.2
    refine good_ground th ⟨hg.stations, hg.routeIce, hg.groundIce, hg.obstacles, fun p hm => ?_⟩ (by simp [hp]) hh
      ⟨rfl, rfl, rfl, rfl, rfl⟩
    rcases mem_add hm with hm | rfl
    · exact hg.rails p hm
    · exact (mem_innerCells ((Quint.Set.mem_exclude _ _ _).mp hx).1).1
  | finishGround hp =>
    obtain ⟨h1, h3, -⟩ := phaseAfterGround_placed th s.gen hp
    have hh := h.placed h1.1 h1.2.1 h1.2.2
    have hg := hh.2.2
    exact good_ground th ⟨hg.stations, hg.routeIce, hg.groundIce, hg.obstacles, hg.rails⟩ h3 hh ⟨rfl, rfl, rfl, rfl, rfl⟩
  | keepOrReseed_12 => exact good_startSeed _ _ _ _ rfl
  | keepOrReseed_13 hp =>
    have hh := h.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    have hg := hh.2.2
    exact good_ground th ⟨hg.stations, hg.routeIce, hg.groundIce, hg.obstacles, hg.rails⟩ (by simp) hh
      ⟨rfl, rfl, rfl, rfl, rfl⟩
  | finishRails hp =>
    have hh := h.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    have hg := hh.2.2
    exact good_ground th ⟨hg.stations, hg.routeIce, hg.groundIce, hg.obstacles, hg.rails⟩ (by simp) hh
      ⟨rfl, rfl, rfl, rfl, rfl⟩

end

theorem railsAreEnough_holds : holds% railsAreEnough := by
  intro OP BR MB MBW MW R ST SR C STN I th st h
  have hgood := reachable_induction (fun (th : Theory OP BR MB MBW MW R ST SR C STN I) s => Good th s.gen) ?_ ?_ th st h
  · show st.gen.phase = .ImposingRails → hasASingleSolution { st.gen with rails := innerCells st.gen } th = true
    intro hp
    obtain ⟨hr, hc, hg⟩ := hgood.placed (by simp [hp]) (by simp [hp]) (by simp [hp])
    exact single_solution th (g := { st.gen with rails := innerCells st.gen }) hr hc
      ⟨hg.stations, hg.routeIce, hg.groundIce, hg.obstacles, fun p hp => (mem_innerCells hp).1⟩ rfl
  · intro th s _ hi
    cases hi
    exact good_startSeed _ _ _ _ rfl
  · intro th s s' ha hP hs
    have h2 : (R > 0 ∧ C > 0) ∧ R * C ≥ 2 := ha
    exact good_step th (by omega) s s' hP hs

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
    | advance m _ _ =>
      intro hp
      dsimp only at hp
      rw [take_eq] at hp
      dsimp only at hp
      split at hp <;> simp at hp
    | finishRails _ h => intro _; exact hasASingleSolution_phase th .Done h
    | finishGround hp => intro hd; exact absurd hd (phaseAfterGround_placed th s.gen hp).2.2
    | _ => intro hp; simp_all [startSeed]

end generator
