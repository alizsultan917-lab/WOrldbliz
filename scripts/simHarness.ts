import { createCanvas } from '@napi-rs/canvas';
import { BLITZ_SIM_CONFIG } from '../src/config/blitzConfig';
import { BlitzSimulation } from '../src/engine/blitzSim';
import type { BlitzConfig, GameplayMode, MapRegionId } from '../src/types/blitz';

/**
 * Headless Node harness for World Conquest Blitz.
 *
 * Explicit life-state rule for Phase 0 invariant:
 *   `nation.alive === true` iff the nation owns at least 1 cell in `ownerGrid`.
 *   Troops aboard transport boats at sea do NOT keep a nation alive after losing all land.
 */

function installHeadlessDomStubs(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.window) {
    g.window = {
      AudioContext: undefined,
      webkitAudioContext: undefined,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  }
  if (!g.document) {
    g.document = {
      createElement: (tag: string) => {
        if (tag === 'canvas') {
          return createCanvas(1, 1);
        }
        throw new Error(`Headless stub: unsupported element "${tag}"`);
      },
    };
  }
}

interface ViolationSummary {
  count: number;
  samples: string[];
}

interface RunStats {
  region: MapRegionId;
  seed: number;
  winner: string;
  endTimeSec: number;
  nationsAlive: number;
  totalNations: number;
  largestSharePct: number;
  attacksLaunched: number;
  warAttacks: number;
  freeAttacks: number;
  boatLaunches: number;
  avgStepMs: number;
  worstStepMs: number;
  violations: Record<string, ViolationSummary>;
}

function recordViolation(
  violations: Record<string, ViolationSummary>,
  key: string,
  detail: string
): void {
  let entry = violations[key];
  if (!entry) {
    entry = { count: 0, samples: [] };
    violations[key] = entry;
  }
  entry.count++;
  if (entry.samples.length < 3) {
    entry.samples.push(detail);
  }
}

function checkInvariants(
  sim: BlitzSimulation,
  violations: Record<string, ViolationSummary>
): void {
  const tLabel = `t=${sim.elapsedSeconds.toFixed(1)}s`;
  const grid = sim.ownerGrid;
  const realCounts = new Int32Array(sim.nations.length);
  for (let i = 0; i < grid.length; i++) {
    const o = grid[i];
    if (o >= 0 && o < realCounts.length) {
      realCounts[o]++;
    }
  }

  for (let i = 0; i < sim.nations.length; i++) {
    const n = sim.nations[i];
    const real = realCounts[i];

    // 1. nation.pixels === exact cell count in ownerGrid
    if (n.pixels !== real) {
      recordViolation(
        violations,
        'pixel_mismatch',
        `${tLabel} ${n.name}(#${n.id}): nation.pixels=${n.pixels} vs real=${real} (alive=${n.alive})`
      );
    }

    // 2. alive === (realCells >= 1)
    const shouldBeAlive = real >= 1;
    if (n.alive !== shouldBeAlive) {
      recordViolation(
        violations,
        'alive_mismatch',
        `${tLabel} ${n.name}(#${n.id}): alive=${n.alive} but realCells=${real} (nation.pixels=${n.pixels})`
      );
    }

    // 3. No NaN or negative troops or gold
    if (!Number.isFinite(n.troops) || n.troops < 0) {
      recordViolation(
        violations,
        'bad_troops',
        `${tLabel} ${n.name}(#${n.id}): invalid troops=${n.troops}`
      );
    }
    if (!Number.isFinite(n.gold) || n.gold < 0) {
      recordViolation(
        violations,
        'bad_gold',
        `${tLabel} ${n.name}(#${n.id}): invalid gold=${n.gold}`
      );
    }
  }

  // 4. No active wave, boat, plane, or missile belongs to a dead nation
  for (const w of sim.waves) {
    if (!w.active) continue;
    const owner = sim.nations[w.ownerId];
    if (!owner || !owner.alive) {
      recordViolation(
        violations,
        'dead_unit_wave',
        `${tLabel} active wave #${w.id} belongs to dead ${owner?.name ?? w.ownerId} (target=${w.targetId})`
      );
    }
    if (!Number.isFinite(w.troops) || w.troops < 0) {
      recordViolation(
        violations,
        'bad_wave_troops',
        `${tLabel} wave #${w.id} has invalid troops=${w.troops}`
      );
    }

    // 5. No active attack between allies or nations under truce
    if (w.targetId >= 0) {
      const target = sim.nations[w.targetId];
      if (owner && target) {
        const isAllied =
          owner.allies.includes(target.id) || target.allies.includes(owner.id);
        const underTruce = sim.diplomacy.isTruceActive(
          owner.id,
          target.id,
          sim.elapsedSeconds
        );
        if (isAllied || underTruce) {
          recordViolation(
            violations,
            'ally_or_truce_attack',
            `${tLabel} active wave ${owner.name}->${target.name} (allied=${isAllied}, truce=${underTruce})`
          );
        }
      }
    }
  }

  for (const b of sim.boats) {
    const owner = sim.nations[b.ownerId];
    if (!owner || !owner.alive) {
      recordViolation(
        violations,
        'dead_unit_boat',
        `${tLabel} boat #${b.id} (trade=${b.isTrade}, warship=${b.isWarship}) belongs to dead ${owner?.name ?? b.ownerId}`
      );
    }
  }

  for (const p of sim.planes) {
    const owner = sim.nations[p.ownerId];
    if (!owner || !owner.alive) {
      recordViolation(
        violations,
        'dead_unit_plane',
        `${tLabel} plane #${p.id} belongs to dead ${owner?.name ?? p.ownerId}`
      );
    }
  }

  for (const m of sim.missiles) {
    const owner = sim.nations[m.ownerId];
    if (!owner || !owner.alive) {
      recordViolation(
        violations,
        'dead_unit_missile',
        `${tLabel} missile #${m.id} (${m.kind}) belongs to dead ${owner?.name ?? m.ownerId}`
      );
    }
  }
}

function runSingleMatch(region: MapRegionId, seed: number, gameplayMode: GameplayMode): RunStats {
  const config: BlitzConfig = {
    mapRegion: region,
    worldSize: 'compact',
    startingEra: 'modern',
    matchDurationMinutes: null,
    goalAreaPercent: 80,
    difficulty: 'normal',
    playerCountryName: 'United States',
    playerCountryCode: 'US',
    seed,
    gameplayMode,
  };

  const sim = new BlitzSimulation(config);

  // Full AI-only match: hand control of slot 0 to AI and suppress player-elimination Game Over
  const slot0 = sim.getPlayer();
  slot0.isPlayer = false;
  sim.startNow();

  const simInternal = sim as unknown as {
    nations: BlitzSimulation['nations'];
    checkVictory: () => void;
    getAreaPct: (id: number) => number;
  };
  simInternal.checkVictory = () => {
    const alive = sim.nations.filter((n) => n.alive);
    for (const n of alive) {
      if (sim.getAreaPct(n.id) >= sim.config.goalAreaPercent) {
        sim.winnerId = n.id;
        sim.winReason = `${n.name} reached ${sim.config.goalAreaPercent}% of the land!`;
        sim.stage = 'GAME_OVER';
        return;
      }
    }
    if (alive.length <= 1) {
      sim.winnerId = alive[0]?.id ?? -1;
      sim.winReason = alive[0] ? `${alive[0].name} is the last nation standing.` : 'No survivors.';
      sim.stage = 'GAME_OVER';
    }
  };

  let warAttacks = 0;
  let freeAttacks = 0;
  let boatLaunches = 0;

  const origLaunchExpansion = sim.launchExpansionAt.bind(sim);
  sim.launchExpansionAt = (nation, tx, ty, percent) => {
    const ok = origLaunchExpansion(nation, tx, ty, percent);
    if (ok) {
      const ix = Math.max(0, Math.min(sim.map.width - 1, Math.floor(tx)));
      const iy = Math.max(0, Math.min(sim.map.height - 1, Math.floor(ty)));
      const target = sim.ownerGrid[iy * sim.map.width + ix];
      if (target >= 0) warAttacks++;
      else freeAttacks++;
    }
    return ok;
  };

  const origLaunchBoat = sim.launchBoatToward.bind(sim);
  sim.launchBoatToward = (nation, tx, ty, percent) => {
    const ok = origLaunchBoat(nation, tx, ty, percent);
    if (ok) boatLaunches++;
    return ok;
  };

  const fixedDt = BLITZ_SIM_CONFIG.fixedDt;
  const maxSimSeconds = 8 * 60; // 8 simulated minutes
  const totalSteps = Math.round(maxSimSeconds / fixedDt);
  const checkIntervalSteps = Math.round(10 / fixedDt); // every 10 simulated seconds

  const violations: Record<string, ViolationSummary> = {};
  let totalStepMs = 0;
  let worstStepMs = 0;
  let stepsRun = 0;

  // Initial t=0 invariant check (catches spawn overlaps immediately)
  checkInvariants(sim, violations);

  for (let stepIdx = 1; stepIdx <= totalSteps; stepIdx++) {
    if (sim.stage === 'GAME_OVER' || sim.winnerId !== null) break;
    const t0 = performance.now();
    sim.step(fixedDt);
    const dtMs = performance.now() - t0;
    totalStepMs += dtMs;
    if (dtMs > worstStepMs) worstStepMs = dtMs;
    stepsRun++;

    if (stepIdx % checkIntervalSteps === 0) {
      checkInvariants(sim, violations);
    }
  }

  // Final check at match end
  checkInvariants(sim, violations);

  const aliveNations = sim.nations.filter((n) => n.alive);
  let largestPct = 0;
  let leaderName = 'None';
  for (const n of sim.nations) {
    const pct = sim.getAreaPct(n.id);
    if (pct > largestPct) {
      largestPct = pct;
      leaderName = n.name;
    }
  }
  const winnerName =
    sim.winnerId !== null && sim.nations[sim.winnerId]
      ? sim.nations[sim.winnerId].name
      : `${leaderName} (leader @ 8m)`;

  return {
    region,
    seed,
    winner: winnerName,
    endTimeSec: sim.elapsedSeconds,
    nationsAlive: aliveNations.length,
    totalNations: sim.nations.length,
    largestSharePct: largestPct,
    attacksLaunched: warAttacks + freeAttacks + boatLaunches,
    warAttacks,
    freeAttacks,
    boatLaunches,
    avgStepMs: stepsRun > 0 ? totalStepMs / stepsRun : 0,
    worstStepMs,
    violations,
  };
}

function main(): void {
  installHeadlessDomStubs();

  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const mode: GameplayMode = modeArg?.endsWith('advanced') ? 'advanced' : 'classic';
  const regions: MapRegionId[] = ['world', 'procedural'];
  const seeds = [7, 42, 99];
  const results: RunStats[] = [];

  console.log(`=== World Conquest Blitz Headless Simulation Harness (compact, 8 sim min, mode=${mode}) ===`);
  console.log('Alive rule: alive === true iff nation owns >= 1 cell in ownerGrid.\n');

  for (const region of regions) {
    for (const seed of seeds) {
      const stats = runSingleMatch(region, seed, mode);
      results.push(stats);
      const totalViolationCount = Object.values(stats.violations).reduce((s, v) => s + v.count, 0);
      console.log(
        `[${region.padEnd(10)} | seed=${String(seed).padStart(2)}] ` +
          `winner=${stats.winner} | time=${stats.endTimeSec.toFixed(1)}s | ` +
          `alive=${stats.nationsAlive}/${stats.totalNations} | ` +
          `largest=${stats.largestSharePct.toFixed(1)}% | ` +
          `attacks=${stats.attacksLaunched} (war=${stats.warAttacks}, free=${stats.freeAttacks}, boat=${stats.boatLaunches}) | ` +
          `stepAvg=${stats.avgStepMs.toFixed(2)}ms stepWorst=${stats.worstStepMs.toFixed(2)}ms | ` +
          `invariantFailures=${totalViolationCount}`
      );
      for (const [key, summary] of Object.entries(stats.violations)) {
        console.log(`  FAIL [${key}] x${summary.count}:`);
        for (const s of summary.samples) {
          console.log(`    - ${s}`);
        }
      }
    }
  }

  const grandTotalFailures = results.reduce(
    (sum, r) => sum + Object.values(r.violations).reduce((s, v) => s + v.count, 0),
    0
  );
  console.log(`\nSummary: ${results.length} matches completed, total invariant failures = ${grandTotalFailures}`);
  if (grandTotalFailures > 0) {
    process.exitCode = 1;
  }
}

main();
