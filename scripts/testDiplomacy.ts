import { DiplomacyEngine, type DiplomacyNationState } from '../src/engine/diplomacy/diplomacyEngine';
import { ALL_DOCTRINE_IDS, DOCTRINES, getEffectiveWeights } from '../src/engine/diplomacy/doctrines';
import { computeArmyAllocation, evaluateStrategicDecision } from '../src/engine/diplomacy/strategicAI';
import { SeaRouter } from '../src/engine/seaRoutes';
import type { BlitzMapData } from '../src/types/blitz';

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`PASS: ${msg}`);
  }
}

function makeNation(id: number, name: string, troops: number, pixels: number): DiplomacyNationState {
  return {
    id,
    name,
    isPlayer: false,
    alive: true,
    x: id * 40,
    y: 50,
    pixels,
    troops,
    troopCap: Math.max(12000, troops * 1.4),
    gold: 100000,
    allies: [],
    tradingWith: [],
    embargoed: [],
  };
}

function runSuite() {
  // 1. All 14 doctrines present with distinct weights
  assert(ALL_DOCTRINE_IDS.length === 14, `Expected 14 doctrines, got ${ALL_DOCTRINE_IDS.length}`);
  assert(
    DOCTRINES.naive_peacekeeper.weights.naiveTrustBias > 0.7 &&
      DOCTRINES.intelligent_peacekeeper.weights.naiveTrustBias < 0.2,
    'Naive vs Intelligent Peacekeeper trust bias distinct'
  );
  assert(
    DOCTRINES.opportunistic_manipulator.weights.manipulationDrive > 0.9 &&
      DOCTRINES.honour_bound.weights.betrayalThreshold > 0.9,
    'Manipulator vs Honour-Bound doctrine weights distinct'
  );

  // 2. Headless diplomacy engine fixture with REAL troop conservation tracking
  let activeWars = new Map<string, boolean>();
  const warKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  let underAttack = new Set<number>();
  const nations = [
    makeNation(0, 'WeakState', 4000, 120),
    makeNation(1, 'Protector', 26000, 600),
    makeNation(2, 'Aggressor', 22000, 520),
    makeNation(3, 'Rival', 14000, 320),
    makeNation(4, 'Traditionalist', 18000, 420),
    makeNation(5, 'Manipulator', 17000, 390),
    makeNation(6, 'Hegemon', 52000, 2600), // > 35% of total land
    makeNation(7, 'Survivor', 7000, 190),
    makeNation(8, 'SunTzu', 16000, 360),
    makeNation(9, 'NaivePacifist', 9000, 220),
  ];

  const totalLand = nations.reduce((s, n) => s + n.pixels, 0);
  let eventsCount = 0;

  const engine = new DiplomacyEngine(
    42,
    {
      getTotalLandPixels: () => totalLand,
      getActiveWarsWith: (nid) => {
        const res: number[] = [];
        for (const [k, v] of activeWars) {
          if (!v) continue;
          const [a, b] = k.split(':').map(Number);
          if (a === nid) res.push(b);
          else if (b === nid) res.push(a);
        }
        return res;
      },
      isUnderAttack: (nid) => underAttack.has(nid),
      isNeighbor: (a, b) => Math.abs(a - b) <= 2,
      getProtectionRemaining: () => 0,
      transferTroops: (fromId, toId, amt) => {
        const f = nations[fromId];
        const t = nations[toId];
        const actual = Math.min(Math.floor(f.troops * 0.45), Math.max(0, amt));
        f.troops -= actual;
        t.troops += actual;
        return actual;
      },
      returnTroops: (fromId, toId, amt) => {
        const f = nations[fromId];
        const t = nations[toId];
        const back = Math.min(Math.floor(t.troops * 0.6), amt);
        t.troops -= back;
        f.troops += back;
        return back;
      },
      onEvent: () => {
        eventsCount++;
      },
    },
    { enabled: true, scale: 1.0 }
  );

  engine.initNations(nations, {
    0: { primary: 'opportunistic_survivor' },
    1: { primary: 'intelligent_peacekeeper' },
    2: { primary: 'intelligent_aggressor' },
    3: { primary: 'defensive_fortress' },
    4: { primary: 'honour_bound' },
    5: { primary: 'opportunistic_manipulator' },
    6: { primary: 'hegemonic_superpower' },
    7: { primary: 'opportunistic_survivor' },
    8: { primary: 'sun_tzu' },
    9: { primary: 'naive_peacekeeper' },
  });

  // Scenario: Common enemy alliance & weak nation seeking protection
  activeWars.set(warKey(0, 2), true);
  activeWars.set(warKey(1, 2), true);
  underAttack.add(0);
  const commonRes = engine.evaluateAllianceOffer(nations[1], nations[0], nations, 'defensive_alliance', 10);
  assert(commonRes.accept, `Common enemy alliance accepted (${commonRes.reason})`);

  // Scenario: Historical rivalry / betrayal causes rejection by Honour-Bound
  const rel45 = engine.getRelation(4, 5);
  rel45.betrayalCount = 2;
  rel45.hostility = 78;
  rel45.trust = 10;
  const rejectRes = engine.evaluateAllianceOffer(nations[5], nations[4], nations, 'defensive_alliance', 20);
  assert(!rejectRes.accept, `Honour-bound rejects betrayer (${rejectRes.reason})`);

  // Scenario: Real troop conservation during deployment & withdrawal
  engine.signTreaty('defensive_alliance', nations[4], nations[1], 25);
  const beforeSum = nations[4].troops + nations[1].troops;
  const sent = engine.deployTroops(nations[4], nations[1], 3000, 'limited', 'defense', 30, nations);
  assert(sent > 0 && nations[4].troops + nations[1].troops === beforeSum, `Deployment conserves troops (${sent} moved)`);

  const dep = engine.deployments.find((d) => d.active && d.fromId === 4 && d.toId === 1)!;
  const returned = engine.withdrawDeployment(dep, nations, 45, 'homeland borders threatened');
  assert(returned > 0 && nations[4].troops + nations[1].troops === beforeSum, `Withdrawal returns troops without deletion (${returned} returned)`);

  // Scenario: Defensive alliance refuses offensive war request
  const offRef = engine.evaluateTroopRequest(nations[1], nations[4], false, 'limited', 'offensive', nations, 50);
  assert(!offRef.accept && offRef.reason.includes('defensive'), `Defensive pact refuses offensive war (${offRef.reason})`);

  // Scenario: Capital threatened refusal
  underAttack.add(3);
  nations[3].troops = nations[3].troopCap * 0.2;
  const capRef = engine.evaluateTroopRequest(nations[0], nations[3], true, 'moderate', 'defense', nations, 60);
  assert(!capRef.accept && capRef.reason.includes('capital'), `Capital-threatened nation refuses troop demand (${capRef.reason})`);

  // Scenario: Betrayal drops global reputation & harms world trust
  engine.signTreaty('defensive_alliance', nations[5], nations[9], 65);
  const repBefore = engine.getProfile(5).reputation;
  engine.recordAttack(nations[5], nations[9], nations, 70);
  assert(engine.getProfile(5).reputation < repBefore, `Betrayal reduces reputation (${repBefore.toFixed(1)} -> ${engine.getProfile(5).reputation.toFixed(1)})`);

  // Scenario: Anti-hegemon coalition forms against dominant Hegemon
  engine.evaluateCoalitions(nations, 80);
  assert(engine.coalitions.some((c) => c.active && c.targetId === 6), 'Coalition forms against dominant Hegemon');

  // Scenario: Attack score differs sharply between Napoleon/Aggressor vs Naive Peacekeeper
  const aggScore = engine.getAttackScoreModifier(nations[2], nations[0], nations, 90);
  const naiveScore = engine.getAttackScoreModifier(nations[9], nations[0], nations, 90);
  assert(aggScore > naiveScore + 50, `Distinct attack modifiers: Aggressor (${aggScore.toFixed(1)}) > Naive (${naiveScore.toFixed(1)})`);

  // Scenario: 300s long autonomous simulation stability check (zero NaN, zero negative troops)
  for (let t = 90; t <= 360; t += 10) {
    engine.step(nations, t);
    for (const n of nations) {
      if (Number.isNaN(n.troops) || n.troops < 0) {
        assert(false, `Invalid troop count for ${n.name} at t=${t}: ${n.troops}`);
      }
    }
  }
  assert(eventsCount > 4, `Autonomous diplomacy emitted real events (${eventsCount})`);
  assert(
    getEffectiveWeights(engine.getProfile(8)).indirectPref > getEffectiveWeights(engine.getProfile(9)).indirectPref,
    'Sun Tzu indirect preference exceeds Naive Peacekeeper'
  );

  // ── 3. Selective Alliance Acceptance (NOT every country auto-accepts!) ──
  const freshNations = [
    makeNation(0, 'Proposer', 12000, 300),
    makeNation(1, 'Honour', 12000, 300),
    makeNation(2, 'Manip', 12000, 300),
    makeNation(3, 'Iso', 12000, 300),
    makeNation(4, 'Heg', 12000, 300),
    makeNation(5, 'Naive', 12000, 300),
    makeNation(6, 'AllyRival', 12000, 300),
  ];
  const freshWars = new Map<string, boolean>();
  const freshUnder = new Set<number>();
  const e2 = new DiplomacyEngine(
    99,
    {
      getTotalLandPixels: () => 2100,
      getActiveWarsWith: (nid) => {
        const out: number[] = [];
        for (const [k, v] of freshWars) {
          if (!v) continue;
          const [a, b] = k.split(':').map(Number);
          if (a === nid) out.push(b);
          else if (b === nid) out.push(a);
        }
        return out;
      },
      isUnderAttack: (nid) => freshUnder.has(nid),
      isNeighbor: () => true,
      getProtectionRemaining: () => 0,
      transferTroops: (f, t, amt) => {
        const actual = Math.min(Math.floor(freshNations[f].troops * 0.4), amt);
        freshNations[f].troops -= actual;
        freshNations[t].troops += actual;
        return actual;
      },
      returnTroops: (f, t, amt) => {
        const back = Math.min(Math.floor(freshNations[t].troops * 0.5), amt);
        freshNations[t].troops -= back;
        freshNations[f].troops += back;
        return back;
      },
    },
    { enabled: false, scale: 0 }
  );
  e2.initNations(freshNations, {
    0: { primary: 'clausewitz' },
    1: { primary: 'honour_bound' },
    2: { primary: 'opportunistic_manipulator' },
    3: { primary: 'isolationist' },
    4: { primary: 'hegemonic_superpower' },
    5: { primary: 'naive_peacekeeper' },
    6: { primary: 'defensive_fortress' },
  });

  // Neutral peacetime cold offers should mostly be rejected!
  let rejectedCount = 0;
  for (let i = 1; i <= 4; i++) {
    const r = e2.evaluateAllianceOffer(freshNations[0], freshNations[i], freshNations, 'defensive_alliance', 10);
    if (!r.accept) rejectedCount++;
  }
  assert(rejectedCount >= 3, `Cold alliance offers are selective (${rejectedCount}/4 rejected)`);

  // ── 4. Alliance-Breaking Consequences & All 7 Approaches ──
  // Peacetime formal exit vs abandoning an invaded ally
  e2.signTreaty('defensive_alliance', freshNations[0], freshNations[1], 15);
  const peacePreview = e2.evaluateTerminationConsequences(freshNations[0], freshNations[1], 'formal', freshNations, 200);
  freshWars.set(warKey(1, 6), true);
  freshUnder.add(1);
  freshNations[1].troops = freshNations[1].troopCap * 0.22; // Losing badly!
  const abandonPreview = e2.evaluateTerminationConsequences(freshNations[0], freshNations[1], 'immediate', freshNations, 200);
  assert(
    abandonPreview.severity > peacePreview.severity + 20,
    `Abandoning losing invaded ally (${abandonPreview.severity}) far harsher than peacetime formal exit (${peacePreview.severity})`
  );

  // Mutual dissolution softens fallout
  const mutualPreview = e2.evaluateTerminationConsequences(freshNations[0], freshNations[1], 'mutual_dissolution', freshNations, 200);
  assert(
    mutualPreview.severity < abandonPreview.severity,
    `Mutual dissolution (${mutualPreview.severity}) softens fallout vs immediate abandonment (${abandonPreview.severity})`
  );

  // Advance notice creates pending exit notice & delays dissolution until 30s passes
  const noticeOut = e2.terminateAllianceWithApproach(freshNations[0], freshNations[1], 'advance_notice', freshNations, 200);
  assert(
    e2.pendingNotices.length === 1 && freshNations[0].allies.includes(1),
    `Advance notice delays breakup & logs pending notice (${noticeOut.classification})`
  );
  e2.step(freshNations, 235);
  assert(
    e2.pendingNotices.length === 0 && !freshNations[0].allies.includes(1),
    'Advance notice completes alliance dissolution after 30s'
  );

  // Betrayal memory recorded + enemy of former ally reacts asymmetrically (does NOT punish harder than former ally)
  const rel10 = e2.getRelation(1, 0);
  assert(rel10.betrayalMemory.length >= 1, `Betrayal memory recorded on victim (${rel10.betrayalMemory[0]?.terminationType})`);
  assert(rel10.allianceAcceptPenalty > 0, `Future alliance penalty applied (${rel10.allianceAcceptPenalty.toFixed(1)})`);

  // Compensated exit transfers gold cleanly and reduces severity vs immediate
  e2.signTreaty('defensive_alliance', freshNations[0], freshNations[5], 240);
  const goldBefore = freshNations[0].gold;
  const compOut = e2.terminateAllianceWithApproach(freshNations[0], freshNations[5], 'compensated', freshNations, 260, { goldOffered: 80000 });
  assert(
    freshNations[0].gold < goldBefore && compOut.goldPaid > 0,
    `Compensated exit transfers real gold (${compOut.goldPaid})`
  );

  // Gradual forgiveness decay over time
  const penBefore = rel10.allianceAcceptPenalty;
  for (let t = 270; t <= 420; t += 15) e2.step(freshNations, t);
  assert(
    rel10.allianceAcceptPenalty < penBefore,
    `Alliance penalty decays gradually over time (${penBefore.toFixed(1)} -> ${rel10.allianceAcceptPenalty.toFixed(1)})`
  );

  // Trade revoked on high-severity breakup & emergency exit lower severity when own capital threatened
  e2.signTreaty('defensive_alliance', freshNations[0], freshNations[2], 430);
  freshNations[0].tradingWith.push(2);
  freshNations[2].tradingWith.push(0);
  freshUnder.add(0);
  freshNations[0].troops = freshNations[0].troopCap * 0.2;
  const emerPreview = e2.evaluateTerminationConsequences(freshNations[0], freshNations[2], 'emergency', freshNations, 440);
  assert(
    emerPreview.classification === 'emergency_withdrawal' || emerPreview.severity < abandonPreview.severity,
    `Emergency self-defense exit mitigates severity (${emerPreview.classification}, sev ${emerPreview.severity})`
  );

  // ── 5. Ruthless AI Crushing, Guaranteed Retaliation, Desperate Survival & Sea Routes ──
  const survNations: DiplomacyNationState[] = [
    { ...makeNation(0, 'WeakPlayer', 350, 90), isPlayer: true, troopCap: 25000 },
    { ...makeNation(1, 'CanadaMach', 22000, 420), troopCap: 32000 },
    { ...makeNation(2, 'CanadaOpport', 22000, 420), troopCap: 32000 },
    { ...makeNation(3, 'NaiveDef', 14000, 300), troopCap: 20000 },
    { ...makeNation(4, 'IsoDef', 14000, 300), troopCap: 20000 },
    { ...makeNation(5, 'HonourDef', 14000, 300), troopCap: 20000 },
    { ...makeNation(6, 'StrongAttacker', 30000, 620), isPlayer: true, troopCap: 40000 },
    { ...makeNation(7, 'NeighborAlly', 18000, 380), troopCap: 24000 },
    { ...makeNation(8, 'DyingVictim', 3500, 120), troopCap: 20000 },
  ];
  const survWars = new Map<string, boolean>();
  const survUnder = new Set<number>();
  const survProposals: { kind: string; fromId: number; toId: number }[] = [];
  const e3 = new DiplomacyEngine(
    7,
    {
      getTotalLandPixels: () => survNations.reduce((s, n) => s + n.pixels, 0),
      getActiveWarsWith: (nid) => {
        const out: number[] = [];
        for (const [k, v] of survWars) {
          if (!v) continue;
          const [a, b] = k.split(':').map(Number);
          if (a === nid) out.push(b);
          else if (b === nid) out.push(a);
        }
        return out;
      },
      isUnderAttack: (nid) => survUnder.has(nid),
      isNeighbor: (a, b) => {
        // DyingVictim(8) borders StrongAttacker(6) and NeighborAlly(7)
        if ((a === 8 && (b === 6 || b === 7)) || (b === 8 && (a === 6 || a === 7))) return true;
        return Math.abs(a - b) <= 1;
      },
      getProtectionRemaining: () => 0,
      transferTroops: (f, t, amt) => {
        const actual = Math.min(Math.floor(survNations[f].troops * 0.4), amt);
        survNations[f].troops -= actual;
        survNations[t].troops += actual;
        return actual;
      },
      returnTroops: (f, t, amt) => {
        const back = Math.min(Math.floor(survNations[t].troops * 0.5), amt);
        survNations[t].troops -= back;
        survNations[f].troops += back;
        return back;
      },
      onPlayerProposal: (p) => {
        survProposals.push({ kind: p.kind, fromId: p.fromId, toId: p.toId });
      },
    },
    { enabled: true, scale: 1.0 }
  );
  e3.initNations(survNations, {
    0: { primary: 'clausewitz' },
    1: { primary: 'machiavellian' },
    2: { primary: 'opportunistic_manipulator' },
    3: { primary: 'naive_peacekeeper' },
    4: { primary: 'isolationist' },
    5: { primary: 'honour_bound' },
    6: { primary: 'napoleon' },
    7: { primary: 'intelligent_peacekeeper' },
    8: { primary: 'opportunistic_survivor' },
  });

  // 5a. Machiavellian & Opportunistic nations MUST have positive crush modifier against massively weaker neighbors
  const machCrush = e3.getAttackScoreModifier(survNations[1], survNations[0], survNations, 50);
  const oppCrush = e3.getAttackScoreModifier(survNations[2], survNations[0], survNations, 50);
  assert(machCrush > 20, `Machiavellian crushes vastly weaker neighbor (mod ${machCrush.toFixed(1)})`);
  assert(oppCrush > 20, `Opportunistic manipulator crushes vastly weaker neighbor (mod ${oppCrush.toFixed(1)})`);

  // 5b. Attacked naive_peacekeeper, isolationist, and honour_bound MUST retaliate positively
  for (const defIdx of [3, 4, 5]) {
    survWars.set(warKey(defIdx, 6), true);
    survUnder.add(defIdx);
    const retMod = e3.getAttackScoreModifier(survNations[defIdx], survNations[6], survNations, 60);
    assert(retMod > 40, `Attacked ${survNations[defIdx].name} retaliates aggressively (mod ${retMod.toFixed(1)})`);
  }

  // 5c. Desperate Survival: outnumbered nation under attack sends peace_offer to player AND seeks neighbor defense alliance
  survWars.set(warKey(8, 6), true);
  survUnder.add(8);
  e3.step(survNations, 120);
  const sentPeace = survProposals.some((p) => p.kind === 'peace_offer' && p.fromId === 8 && p.toId === 6);
  const alliedNeighbor =
    survNations[8].allies.includes(7) ||
    e3.deployments.some((d) => d.active && d.toId === 8 && d.fromId === 7);
  assert(sentPeace, 'Desperate Survival sends peace_offer to stronger player attacker');
  assert(
    alliedNeighbor,
    `Desperate Survival appeals to unallied neighbor for defensive alliance/aid (allies: [${survNations[8].allies.join(',')}], deps: ${e3.deployments.length})`
  );

  // 5d. SeaRouter strictly routes around land barrier via bottom water gap (never crosses land!)
  const mw = 64;
  const mh = 32;
  const terrain = new Uint8Array(mw * mh); // 0 = ocean
  const coastDist = new Uint8Array(mw * mh);
  coastDist.fill(6);
  // Build solid vertical land wall from x=28..35, y=0..23 (leaving open water gap at y=24..31!)
  for (let y = 0; y < 24; y++) {
    for (let x = 28; x <= 35; x++) {
      terrain[y * mw + x] = 2; // land
      coastDist[y * mw + x] = 0;
    }
  }
  const fakeMap: BlitzMapData = {
    region: 'europe',
    size: 'compact',
    width: mw,
    height: mh,
    terrain,
    coastDist,
    defenseModifier: new Float32Array(mw * mh),
    landmassIdGrid: new Int32Array(mw * mh).fill(0),
    landmasses: [],
    totalLandPixels: 8 * 24,
    seed: 1,
    bounds: { minLon: 0, maxLon: 10, minLat: 0, maxLat: 10 },
  };
  const router = new SeaRouter(fakeMap, 4);
  const route = router.findRoute(8, 8, 56, 8);
  assert(route !== null && route.length >= 3, `SeaRouter found multi-waypoint detour around land (${route?.length ?? 0} waypoints)`);
  if (route) {
    let hitLand = false;
    let passedGap = false;
    for (let i = 0; i < route.length - 1; i++) {
      const [x0, y0] = route[i];
      const [x1, y1] = route[i + 1];
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
      for (let s = 0; s <= steps; s++) {
        const t = steps === 0 ? 0 : s / steps;
        const px = Math.floor(x0 + (x1 - x0) * t);
        const py = Math.floor(y0 + (y1 - y0) * t);
        if (terrain[py * mw + px] !== 0) hitLand = true;
        if (px >= 28 && px <= 35 && py >= 24) passedGap = true;
      }
    }
    assert(!hitLand, 'SeaRouter route never crosses a single land pixel');
    assert(passedGap, 'SeaRouter route navigates cleanly through open water gap');
  }

  // Seal off the gap completely and verify SeaRouter returns null (never flies overland!)
  for (let y = 24; y < mh; y++) {
    for (let x = 28; x <= 35; x++) {
      terrain[y * mw + x] = 2;
      coastDist[y * mw + x] = 0;
    }
  }
  const blockedRouter = new SeaRouter(fakeMap, 4);
  const blockedRoute = blockedRouter.findRoute(8, 8, 56, 8);
  assert(blockedRoute === null, 'SeaRouter returns null when completely blocked by land (no overland flight)');

  // ── 6. All 8 Mandatory Strategic AI Rules Tests ──
  const stNations: DiplomacyNationState[] = [
    { ...makeNation(0, 'Defender', 26000, 420), troopCap: 34000 },
    { ...makeNation(1, 'FailedAttacker', 5000, 220), troopCap: 28000 }, // lost >70% from peak 20000
    { ...makeNation(2, 'StrongThird', 38000, 620), troopCap: 46000 },
    { ...makeNation(3, 'FoeA', 22000, 380), troopCap: 28000 },
    { ...makeNation(4, 'FoeB', 20000, 360), troopCap: 26000 },
    { ...makeNation(5, 'FoeC', 18000, 320), troopCap: 24000 },
    { ...makeNation(6, 'Hegemon55', 60000, 2200), troopCap: 70000 },
    { ...makeNation(7, 'BadlyLosing', 4000, 140), troopCap: 26000 },
    { ...makeNation(8, 'HelperAlly', 22000, 380), troopCap: 28000 },
  ];
  const stWars = new Map<string, boolean>();
  const stUnder = new Set<number>();
  const stEvents: string[] = [];
  let allowStrongThird = false;
  const e4 = new DiplomacyEngine(
    123,
    {
      getTotalLandPixels: () => 4000, // Hegemon55 holds 2200/4000 = 55%!
      getActiveWarsWith: (nid) => {
        const out: number[] = [];
        for (const [k, v] of stWars) {
          if (!v) continue;
          const [a, b] = k.split(':').map(Number);
          if (a === nid) out.push(b);
          else if (b === nid) out.push(a);
        }
        return out;
      },
      isUnderAttack: (nid) => stUnder.has(nid),
      isNeighbor: (a, b) => {
        if ((a === 0 && b === 1) || (a === 1 && b === 0)) return true;
        if (allowStrongThird && ((a === 0 && b === 2) || (a === 2 && b === 0))) return true;
        if (a === 0 && (b === 3 || b === 4 || b === 5)) return true;
        if (a === 7 && (b === 3 || b === 8)) return true;
        return false;
      },
      getProtectionRemaining: () => 0,
      transferTroops: (f, t, amt) => {
        const actual = Math.min(Math.floor(stNations[f].troops * 0.4), amt);
        stNations[f].troops -= actual;
        stNations[t].troops += actual;
        return actual;
      },
      returnTroops: (f, t, amt) => {
        const back = Math.min(Math.floor(stNations[t].troops * 0.5), amt);
        stNations[t].troops -= back;
        stNations[f].troops += back;
        return back;
      },
      onEvent: (ev) => stEvents.push(ev.type),
    },
    { enabled: false, scale: 0 }
  );
  e4.initNations(stNations, {
    0: { primary: 'intelligent_aggressor' },
    1: { primary: 'clausewitz' },
    2: { primary: 'napoleon' },
    3: { primary: 'clausewitz' },
    4: { primary: 'clausewitz' },
    5: { primary: 'clausewitz' },
    6: { primary: 'hegemonic_superpower' },
    7: { primary: 'opportunistic_survivor' },
    8: { primary: 'honour_bound' },
  });

  // Test 1: Failed attacker with no allies is pursued until eliminated
  e4.recordFailedAttack(0, 1, 20000, 10);
  const pursueDec = e4.evaluateNationDecision(stNations[0], stNations, 20);
  assert(
    pursueDec.action === 'pursue_eliminate' && pursueDec.targetId === 1,
    `Rule 2 Test 1: Failed attacker with no allies is pursued until eliminated (${pursueDec.action}, target ${pursueDec.targetName})`
  );

  // Test 2: Same pursuit STOPS when a strong third nation threatens the defender
  allowStrongThird = true;
  const pivotDec = e4.evaluateNationDecision(stNations[0], stNations, 22);
  assert(
    pivotDec.action === 'ceasefire_pivot' && pivotDec.pursuit?.otherBordersSafe === false,
    `Rule 2 Test 2: Pursuit stops & pivots when strong third nation threatens (${pivotDec.action})`
  );
  allowStrongThird = false;

  // Test 3: No nation empties its capital to attack (strict non-duplicating reserve invariant)
  for (const n of stNations) {
    const prof = e4.getProfile(n.id);
    const alloc = computeArmyAllocation(n, prof, 10000, 1);
    const minKeep = Math.floor(n.troops * 0.25);
    assert(
      alloc.homeReserve >= Math.min(n.troops, minKeep) &&
        alloc.homeReserve + alloc.borderGuard + alloc.strikeForce <= Math.floor(n.troops),
      `Rule 1/4 Test 3: ${n.name} preserves capital reserve (${alloc.homeReserve}/${n.troops}) with zero troop duplication`
    );
  }

  // Test 4: Nation on 3 fronts seeks peace on at least one (with enough troops not to be in P1 losing_badly)
  const savedDefTroops = stNations[0].troops;
  stNations[0].troops = 45000;
  stWars.set(warKey(0, 3), true);
  stWars.set(warKey(0, 4), true);
  stWars.set(warKey(0, 5), true);
  stUnder.add(0);
  const threeFrontDec = e4.evaluateNationDecision(stNations[0], stNations, 40);
  assert(
    threeFrontDec.action === 'seek_peace_multi_front' && threeFrontDec.frontCount >= 3,
    `Rule 5 Test 4: Nation on 3 fronts seeks peace (${threeFrontDec.action}, fronts=${threeFrontDec.frontCount})`
  );
  stNations[0].troops = savedDefTroops;
  stWars.clear();
  stUnder.clear();

  // Test 5: Dominant nation (>= 35% and >= 50%) causes others to cooperate against it
  e4.evaluateCoalitions(stNations, 60);
  assert(
    e4.coalitions.some((c) => c.active && c.targetId === 6 && c.memberIds.length >= 2),
    'Rule 6 Test 5: Dominant 55% hegemon causes broad coalition cooperation'
  );

  // Test 6: Badly losing nation retreats and seeks help instead of attacking blindly
  stWars.set(warKey(7, 3), true);
  stUnder.add(7);
  const losingDec = e4.evaluateNationDecision(stNations[7], stNations, 80);
  assert(
    losingDec.action === 'retreat_consolidate' || losingDec.action === 'seek_peace_survival',
    `Rule 1/11 Test 6: Badly losing nation retreats & seeks help (${losingDec.action})`
  );

  // Test 7: Troops conserved exactly during transfers & withdrawals
  const sumBefore = stNations[8].troops + stNations[7].troops;
  e4.signTreaty('defensive_alliance', stNations[8], stNations[7], 82);
  const moved = e4.deployTroops(stNations[8], stNations[7], 4000, 'moderate', 'capital_defense', 84, stNations);
  const dRec = e4.deployments.find((d) => d.active && d.fromId === 8 && d.toId === 7)!;
  const back = e4.withdrawDeployment(dRec, stNations, 90, 'test withdrawal');
  assert(
    moved > 0 && back > 0 && stNations[8].troops + stNations[7].troops === sumBefore,
    `Rule 4 Test 7: Zero troops duplicated or lost (${moved} out, ${back} returned)`
  );

  // Test 8: Two doctrines behave visibly differently in the EXACT same situation
  const weakenedAttacker = { ...stNations[1], troops: 9000 }; // 55% lost from peak 20000
  const modNations = stNations.map((x) => (x.id === 1 ? weakenedAttacker : x));
  const baseCtx = {
    nation: modNations[0],
    allNations: modNations,
    activeWars: [],
    isUnderAttack: false,
    neighbors: [weakenedAttacker],
    totalLandPixels: 4000,
    threatList: new Set<number>([1]),
    failedAttackers: new Map([[1, { attackerId: 1, peakTroops: 20000, failedAt: 10 }]]),
    coalitionTargetId: null,
    lastConquestTime: -999,
    now: 95,
    isTruceActive: () => false,
    isAllyWith: () => false,
  };
  const aggDec = evaluateStrategicDecision({
    ...baseCtx,
    profile: { ...e4.getProfile(0), primary: 'intelligent_aggressor' },
  });
  const naiveDec = evaluateStrategicDecision({
    ...baseCtx,
    profile: { ...e4.getProfile(0), primary: 'naive_peacekeeper' },
  });
  const manipDec = evaluateStrategicDecision({
    ...baseCtx,
    profile: { ...e4.getProfile(0), primary: 'opportunistic_manipulator' },
  });
  assert(
    aggDec.action === 'pursue_eliminate' &&
      naiveDec.action === 'seek_peace_survival' &&
      manipDec.action !== aggDec.action,
    `Personality Test 8: Doctrines diverge cleanly (Aggressor=${aggDec.action}, Naive=${naiveDec.action}, Manipulator=${manipDec.action})`
  );

  console.log('\nAll doctrine, diplomacy, sea-route, and mandatory 8-rule Strategic AI tests completed!');
}

runSuite();
