# World Conquest Blitz: Bug Fix and Nation AI Upgrade

## Your role and rules

You are a senior game engineer working on World Conquest Blitz (TypeScript, React, Vite). The goal is a stable game with no rule-breaking bugs, and AI nations that plan like good human players.

Rules:
1. Work in the phases below, in order. Finish one, run the checks, report, and **stop for my approval**.
2. Read the real code before editing it. If something here does not match the code, say so instead of guessing.
3. Edit only the live Blitz engine (`src/engine/blitzSim.ts`, `src/engine/diplomacy/*`, `src/engine/ai/*`, and UI files `src/App.tsx` imports). Leave the legacy province files alone.
4. Keep the current look and the feel of expansion: organic fronts that speed up with more troops.
5. All randomness goes through the seeded RNG, so a seed replays identically.
6. No new runtime dependencies. No stat cheats for the AI beyond what difficulty settings already define.
7. Never weaken or delete a test to make it pass.

Baseline: `npx tsc --noEmit` and `npx tsx scripts/testDiplomacy.ts` pass today. They must keep passing.

---

## Phase 0: Headless test harness

Create `scripts/simHarness.ts`, which runs full AI-only matches in Node with no browser.
- Stub `window`. Real-world maps need `document.createElement('canvas')`; use `@napi-rs/canvas` as a dev dependency (the one exception to rule 6).
- Call `startNow()`. Disable the "player eliminated" ending so AI matches continue.
- Run seeds 7, 42 and 99 on `world` and `procedural`, compact size, for 8 simulated minutes.
- After every 10 simulated seconds, assert these invariants:
  - `nation.pixels` equals the real count of its cells in `ownerGrid`, exactly.
  - `alive === true` if and only if the nation owns at least 1 cell (decide explicitly how troops in transport boats count).
  - No NaN or negative troops or gold.
  - No active wave, boat, plane or missile belongs to a dead nation.
  - No active attack exists between allies or nations under truce.
- Print: winner, time, nations alive, largest land share, attacks launched, average and worst step time.

Run it before fixing anything and show me the failures.

---

## Phase 1: Fix these bugs

For each, add a regression test that fails before the fix and passes after.

**1. `npm install` fails on a clean checkout.** `vite@8.4.x` needs `esbuild ^0.27 || ^0.28`, but `package.json` pins `^0.25.0`. Raise esbuild, update the lockfiles, and confirm install works without `--legacy-peer-deps`.

**2. Auto-expand does nothing.** `step()` calls `launchExpansionAt(p, p.x, p.y, …)`. That cell is the player's own land, so the function returns `false` every time. Fix: pick a real target from the player's frontier (largest adjacent free region first, then tribes). Do not auto-attack nations.

**3. Ghost nations stay alive with no land.** When a wave kills a tribe in `stepWaves`, `paintBlob` already claims the current cell, then the capture code claims it again. `nation.pixels` gains an extra 1 per tribe. Later the counter never reaches 0, so the nation is never eliminated. In headless world-map runs, 5 of about 16 "living" nations had no cells at all.

Fix structurally, not with one `if`:
```ts
private setOwner(idx: number, next: number): void {
  const prev = this.ownerGrid[idx];
  if (prev === next) return;               // prevents double counting
  this.removeCellStats(prev, idx);         // pixels, sumX, sumY
  this.ownerGrid[idx] = next;
  this.addCellStats(next, idx);
  this.transferBuildingAtCell(idx, prev, next);
  this.dirtyPixels.push(idx);
  if (prev >= 0 && this.nations[prev].pixels === 0) this.pendingDeaths.add(prev);
}
```
Route **every** ownership write through it (waves, sweeps, paintBlob, missiles, clearing). Add one `eliminateNation(id, killerId)`, run once per tick for `pendingDeaths`, which cancels waves, boats, planes and missiles, removes treaties, proposals and coalition seats, clears timers, and credits the conquest once. Tribe death should not overwrite cells owned by another nation.

**4. Only land attacks can eliminate a nation.** Losing the last cell to a boat landing, air drop or nuke leaves it alive, and the player may never see Game Over. The fix in bug 3 covers this; test each path.

**5. Spawns overwrite each other on procedural maps.** 3 to 8 of 23 nations, sometimes including the player, started with 0 cells. Use Poisson-disk sampling over connected land, with minimum spacing of at least `2 * startRadius + margin`. Relax spacing gradually if needed, and never paint over another nation.

**6. Peace and alliances do not stop attacks already moving.** `setPeaceTruce` only deletes the war-pair entry. Add `cancelHostilities(a, b)`: recall both sides' waves through `returningTroops`, turn their boats around, and cancel planes and missiles not yet landed. Call it for truce, NAP, alliance and accepted peace.

**7. Protection and treaties are enforced only at some call sites.** Build-mode clicks are handled before the protection check in `clickMap`, so weapons can be used on rivals during protection. Create `canHarm(attackerId, targetId): {ok, reason}` and call it inside `launchExpansionAt`, `launchBoatToward`, boat landing, and missile, nuke and air-drop placement.

**8. Aggressors count as "under attack".** `isNationUnderAttack` returns true for both members of a war pair. This lowers attackers' reserves, speeds their AI and can trigger emergency troops. Store wars directionally. Under attack means: a hostile wave, inbound boat or missile targets me, or I lost cells to an enemy in the last N seconds.

**9. Wars expire while fighting continues.** The war timestamp is set when an attack is launched, not while it advances. Refresh it on every enemy cell captured.

**10. Troops vanish.** `stepReturningTroops` clamps to `troopCap * 1.08` but still subtracts the full flow from the pool. Subtract only what was accepted, and keep the rest queued. Never reduce a nation that is already above the clamp.

**11. Dead nations can still act.** A boat or air drop in flight can claim land after its owner dies. Covered by `eliminateNation`; test it.

**12. SAMs shoot down allies.** The interceptor test only excludes the owner. Skip allied missiles and planes.

---

## Phase 2: Give the AI accurate information

Create `src/engine/ai/worldModel.ts`. It is rebuilt incrementally and read by all AI code. No AI decision may use label-centroid distance again.

**2.1 Fronts.** For each pair of neighbors, group shared border cells into connected segments:
`Front { a, b, cells, length, anchor, avgTerrainCost, bunkerCoverage }`

**2.2 Travel time.** Coarse grid, multi-source Dijkstra from each nation's border, using terrain cost on land and SeaRouter cost on water. This gives `eta(i, j)` in seconds. Cache it and time-slice updates.

**2.3 One combat formula.** Extract the per-cell cost from `stepWaves` into a pure `tileCost(attacker, defender, waveTroops, cell)`. Combat and AI prediction must both use it.

**2.4 Forecast.** `forecast(front, commit)` steps the attack in coarse batches, including defender losses, growth and reinforcement, and returns `{cellsTaken, troopsLost, secondsTaken, winProbability}`.
`winProbability = 1 / (1 + exp(-k * ln(effectiveAttack / effectiveDefense)))`
Fit `k` from harness results.

**2.5 Threat.**
```
threat(j → i) = militaryPower(j) * exp(-eta(j,i) / tau) * intent(j,i) * availability(j)
intent        = clamp(base + hostility - trust + opportunityOf(i), 0, 1)
availability  = share of j's army not tied down on other fronts
reserveNeeded = max(minReserve * cap, sum of top 2 threats * doctrineCaution)
```

---

## Phase 3: A layered nation brain

Replace the override chain in `reactSingleAI` with one pipeline. `reactSingleAI` only executes the resulting plan.

| Layer | Runs | Decides |
|---|---|---|
| Grand strategy | every 8–15 s | Goal: Expand, Fortify, Conquer X, Contain leader, Survive, Naval pivot |
| Operations | every 1–2 s | Fronts, troop allocation, builds, diplomacy |
| Reflex | on events | Counter-attack, recall, SOS, intercept |

**3.1 Utility scoring.** Generate candidate actions: attack each front, take free land, naval landing, hold, build, strike, propose or break a treaty. Score each from normalized considerations in [0, 1] with configurable response curves:
```
raw   = product(c_k)
comp  = raw + (1 - raw) * (1 - 1/n) * raw      // offsets penalty for many considerations
score = comp * doctrineWeight[action] * goalWeight[action]
```
Considerations include: expected land gained per troop lost, win probability, reserve safety after committing, third-party threat, target weakness and distraction, strategic value (chokepoints, buildings, continent completion), and finishing potential. A zero on a hard constraint vetoes the action.

Pick among the best 3 with softmax. Temperature falls as difficulty rises.

**3.2 Commitment, to stop dithering.** The current plan gets a +15% score bonus. Switch only if a new option beats it by the margin, or an abort trigger fires (reserve below floor, new major invader, forecast worse than half the original).

**3.3 Force allocation.**
```
surplus = troops - reserveNeeded
split surplus into 20 chunks
for each chunk:
    give it to the front with the highest marginal value
    value = Δ(land + buildings + denial) - λ * Δtroops lost, from forecast()
    stop if the best marginal value <= 0
drop any front whose total is below the minimum needed to break through
```

**3.4 Multi-front attacks.** Key waves by `(owner, target, frontId)`. Allow 1 to 3 per enemy, limited by `maxSimultaneousFronts`. Support pincers: pick two fronts whose advance would cut off an enemy region, scored by cells isolated.

**3.5 Campaign state machine.** `BUILD_UP → SOFTEN → STRIKE → EXPLOIT → CONSOLIDATE`, plus `ABORT`.
- BUILD_UP: grow to the force the forecast says is needed. Stay near the 42% growth peak where safe.
- SOFTEN: hit SAMs first, then bunkers and cities.
- STRIKE: time waves and drops to arrive as missiles land.
- EXPLOIT: reinforce the front that is moving fastest.
- CONSOLIDATE: restore reserve and cover new borders.

**3.6 Short lookahead.** For the top 3 plans only, project 30 to 45 seconds, including the most likely reaction of the target and the strongest third party. Rank by `value = land + income + army + position - exposure`. No full game-tree search.

**3.7 Economy.** Score builds by `gain over remaining horizon / cost`, with defensive value = expected loss prevented. Save toward a high-value item instead of buying the cheapest. Place SAMs greedily to maximize uncovered building value, weighted toward rival launch-pad range. Actually use paratroopers and warships.

**3.8 Difficulty** changes reaction delay, lookahead depth, softmax temperature and information noise. It should not change hidden stats.

---

## Phase 4: Diplomacy that reasons

Extend the existing engine; do not replace the 14 doctrines.
- **Accept a proposal** when `value(world with deal) - value(world without) + doctrineBias + trustTerm > 0`.
- **Trust** moves slowly upward with kept promises and drops sharply on betrayal. Third parties update from what they witness.
- **Betray** only if expected gain minus reputation cost minus retaliation risk exceeds a loyalty threshold set by doctrine. Always log the reason.
- **Leader containment:** `bandwagonPressure = leaderShare * leaderGrowthRate * proximity`. Coalitions agree on target fronts and attack together.
- **Requests for aid** are answered according to what the helper can spare above `reserveNeeded`, past reciprocity and its interest in the requester surviving.
- Apply the same rules to the player as to AI nations.

---

## Phase 5: Performance and readability

- AI budget: at most 3 ms per frame on compact, spread across nations with a priority queue.
- Remove full-map scans from hot paths (`launchBoatToward`, overseas target search). Maintain a coastal-cell index per nation.
- Target: no simulation step over 16 ms on compact. I have seen spikes above 100 ms.
- Move the simulation to a Web Worker only if profiling still requires it, and propose it first.
- In the AI debug drawer, show goal, campaign state, top 3 scores with their considerations, and reserve needed.
- Show the player why an action was refused, and warn when an invasion is massing.

---

## Definition of done

- All invariants hold on every harness seed.
- Same seed gives the same result.
- Over at least 20 seeds, the new AI beats the old AI in mixed matches more often than not. Keep the old brain behind a flag for this comparison.
- No single doctrine wins more than 25% of matches.
- An idle player on Normal can currently be wiped out seconds after protection ends. Report how long a passive and a basic defensive player survive on each difficulty, and propose tuning before changing it.

After each phase report: files changed, what was fixed, test output, harness numbers before and after, and anything you could not verify.
