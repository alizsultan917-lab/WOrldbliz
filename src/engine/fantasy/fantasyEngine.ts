/**
 * FantasyWorldEngine — Self-contained A Song of Ice and Fire simulation layer
 * attached optionally to BlitzSimulation (`sim.fantasy`).
 * Classic/Advanced Blitz runs with `sim.fantasy === null`, ensuring zero regression.
 */

import { getFantasyDoctrine } from '../../data/fantasy/factionDoctrines';
import { FANTASY_FACTIONS, FANTASY_FACTION_BY_ID } from '../../data/fantasy/factions';
import { FANTASY_AMBIENT_EVENTS, FANTASY_DRAGON_POOL, WINTER_PHASE_LABELS } from '../../data/fantasy/fantasyEvents';
import { FANTASY_HOLDINGS } from '../../data/fantasy/holdings';
import { FANTASY_PASSES, FANTASY_SEA_CHOKEPOINTS } from '../../data/fantasy/passes';
import { FANTASY_CAMPAIGNS, FANTASY_SCENARIO_BY_ID } from '../../data/fantasy/scenarios';
import { FANTASY_SIEGE_ENGINES } from '../../data/fantasy/military';
import { soundEngine } from '../sound';
import { DEFAULT_FANTASY_LAYERS } from './fantasyStorage';
import type { Nation, PlacedBuilding } from '../../types/blitz';
import type {
  DragonUnit,
  FantasyChronicleEntry,
  FantasyConfig,
  FantasyDoctrineProfile,
  FantasyHoldingState,
  FantasyHouseState,
  FantasyMapLayerId,
  FantasyResourceId,
  FantasySiegeEngineId,
  FantasySiegeState,
  MarriagePact,
  RoyalTreasuryState,
  SeasonId,
  SmugglingRouteState,
  TradeRouteState,
  WinterThreatState,
} from '../../types/fantasy';

export function computePrestigeTier(score: number): FantasyHouseState['prestigeTier'] {
  if (score >= 2200) return 'Immortal';
  if (score >= 1500) return 'Legendary';
  if (score >= 1000) return 'Illustrious';
  if (score >= 650) return 'Respected';
  if (score >= 350) return 'Notable';
  return 'Obscure';
}

export interface FantasyHostHooks {
  getMapWidth: () => number;
  getMapHeight: () => number;
  getTotalLandPixels: () => number;
  getElapsedSeconds: () => number;
  getNations: () => Nation[];
  getPlayerId: () => number;
  getBuildings: () => PlacedBuilding[];
  getOwnerAt: (x: number, y: number) => number;
  getTerrainAt: (x: number, y: number) => number;
  spawnExplosion: (x: number, y: number, radius: number, color: string, text?: string) => void;
  spawnWhiteWalkerNation: () => number;
  damageNationAt: (targetNationId: number, x: number, y: number, radius: number, troopDmg: number, attackerId: number) => void;
  onDiplomacyAlliance: (aId: number, bId: number) => void;
  onDiplomacyHostility: (aId: number, bId: number) => void;
  onBoostTrust: (aId: number, bId: number, amount: number) => void;
  onBanner: (title: string, subtitle: string, tone: 'gold' | 'green' | 'purple', dur?: number) => void;
  onCampaignVictory: (reason: string) => void;
  onNotify: () => void;
}

export class FantasyWorldEngine {
  public config: FantasyConfig;
  public activeLayers: Record<FantasyMapLayerId, boolean> = { ...DEFAULT_FANTASY_LAYERS };

  public houses: Map<number, FantasyHouseState> = new Map(); // nationId -> state
  public factionIdToNationId: Map<string, number> = new Map();
  public doctrines: Map<number, FantasyDoctrineProfile> = new Map();
  public holdings: FantasyHoldingState[] = [];
  public holdingByDefId: Map<string, FantasyHoldingState> = new Map();
  public sieges: Map<string, FantasySiegeState> = new Map(); // holdingDefId -> active siege
  public dragons: DragonUnit[] = [];
  public tradeRoutes: TradeRouteState[] = [];
  public smugglingRoutes: SmugglingRouteState[] = [];
  public marriages: MarriagePact[] = [];
  public treasury: RoyalTreasuryState = {
    rulerNationId: null,
    treasuryGold: 0,
    taxRate: 0.12,
    lastTributeIncome: 0,
    lastUpkeepSpend: 0,
    vassalDiscontent: 0,
    crownLoans: 0,
    wallFundedLevel: 1,
    royalFleetLevel: 1,
    royalRoadsLevel: 1,
  };

  public season: SeasonId = 'summer';
  public seasonProgress = 0; // 0..1 per season
  public winterThreat: WinterThreatState;
  public chronicle: FantasyChronicleEntry[] = [];
  public campaignObjectivesDone: string[] = [];
  public resolvedPasses: Array<{
    id: string;
    name: string;
    kind: string;
    x: number;
    y: number;
    defenseBonus: number;
    strategicValue: number;
    controllingHoldingId?: string;
    description: string;
  }> = [];
  public resolvedSeaChokepoints: Array<{
    id: string;
    name: string;
    x: number;
    y: number;
    tradeBonusGold: number;
    piracyRisk: number;
    ownerId: number;
    description: string;
  }> = [];

  private hooks: FantasyHostHooks;
  private nextChronicleId = 1;
  private nextMarriageId = 1;
  private politicsTimer = 0;
  private siegeTimer = 0;
  private tradeTimer = 0;
  private winterTimer = 0;
  private ambientEventTimer = 65;
  private scenarioYearBase = 299;

  constructor(config: FantasyConfig, hooks: FantasyHostHooks) {
    this.config = config;
    this.hooks = hooks;
    const scenario = FANTASY_SCENARIO_BY_ID[config.scenarioId];
    this.scenarioYearBase = scenario?.yearLabel.includes('1 AC')
      ? 1
      : scenario?.yearLabel.includes('129')
      ? 129
      : scenario?.yearLabel.includes('282')
      ? 282
      : scenario?.yearLabel.includes('305')
      ? 305
      : 299;

    const winterEnabled =
      config.supernaturalEnabled &&
      (config.campaignId === 'winter_has_arrived' || !!scenario?.winterEnabledByDefault);
    const startPhase = (scenario?.winterPhaseStart ?? 0) as WinterThreatState['phase'];

    this.winterThreat = {
      enabled: winterEnabled,
      triggered: winterEnabled && startPhase >= 1,
      phase: startPhase,
      phaseLabel: WINTER_PHASE_LABELS[startPhase] ?? WINTER_PHASE_LABELS[0],
      phaseElapsedSec: 0,
      wallIntegrity: { castle_black: 100, eastwatch: 100, shadow_tower: 100, nightfort: 90 },
      whiteWalkerNationId: null,
      nightKingHp: 100,
      nightKingAlive: true,
      winterFrontYNorm: config.mapId === 'westeros' ? 0.30 : 0.25,
      deadArmyStrength: 0,
      wildlingsJoined: false,
      housesUnited: [],
      commandersRemaining: 4,
      aftermathWon: false,
      aftermathLost: false,
      warningsSent: 0,
    };

    if (config.campaignId === 'winter_has_arrived' || config.scenarioId === 'winter_endgame') {
      this.season = 'winter';
    }
  }

  public getCurrentYearLabel(): string {
    const yrs = Math.floor(this.hooks.getElapsedSeconds() / 120);
    return `${this.scenarioYearBase + yrs} AC`;
  }

  public addChronicle(
    category: FantasyChronicleEntry['category'],
    tone: FantasyChronicleEntry['tone'],
    title: string,
    body: string,
    x?: number,
    y?: number
  ): void {
    this.chronicle.unshift({
      id: this.nextChronicleId++,
      yearLabel: this.getCurrentYearLabel(),
      elapsedSec: this.hooks.getElapsedSeconds(),
      category,
      tone,
      title,
      body,
      x,
      y,
    });
    if (this.chronicle.length > 80) this.chronicle.pop();
  }

  public initializeWorld(nations: Nation[], factionIdsByNationId: Map<number, string>): void {
    const w = this.hooks.getMapWidth();
    const h = this.hooks.getMapHeight();
    const scenario = FANTASY_SCENARIO_BY_ID[this.config.scenarioId];

    this.houses.clear();
    this.factionIdToNationId.clear();
    this.doctrines.clear();

    // 1. Resolve strategic passes & sea chokepoints for this map
    this.resolvedPasses = FANTASY_PASSES.filter((p) => p.maps.includes(this.config.mapId))
      .map((p) => {
        const norm = this.config.mapId === 'westeros' ? p.westerosPos : p.knownWorldPos;
        if (!norm) return null;
        return {
          id: p.id,
          name: p.name,
          kind: p.kind,
          x: norm[0] * w,
          y: norm[1] * h,
          defenseBonus: p.defenseBonus,
          strategicValue: p.strategicValue,
          controllingHoldingId: p.controllingHoldingId,
          description: p.description,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    this.resolvedSeaChokepoints = FANTASY_SEA_CHOKEPOINTS.filter((s) => s.maps.includes(this.config.mapId))
      .map((s) => {
        const norm = this.config.mapId === 'westeros' ? s.westerosPos : s.knownWorldPos;
        if (!norm) return null;
        return {
          id: s.id,
          name: s.name,
          x: norm[0] * w,
          y: norm[1] * h,
          tradeBonusGold: s.tradeBonusGold,
          piracyRisk: s.piracyRisk,
          ownerId: -1,
          description: s.description,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // 2. Initialize House states & doctrines
    for (const n of nations) {
      const fid = factionIdsByNationId.get(n.id) ?? n.code.toLowerCase();
      this.factionIdToNationId.set(fid, n.id);
      const def = FANTASY_FACTION_BY_ID[fid];
      const doc = getFantasyDoctrine(fid);
      this.doctrines.set(n.id, doc);

      const startPrestige =
        this.config.startingPrestigeMode === 'equal'
          ? 600
          : def?.startingPrestige ?? 500;

      const resources: Record<FantasyResourceId, number> = {
        gold: Math.round(n.gold),
        food: 1200 + (def?.isMajor ? 900 : 250),
        iron: def?.region === 'westerlands' || def?.region === 'iron_islands' ? 900 : 400,
        timber: def?.region === 'the_north' || def?.region === 'stormlands' ? 900 : 420,
        stone: def?.region === 'the_vale' || def?.region === 'westerlands' ? 800 : 380,
        rare_metals: def?.region === 'westerlands' || def?.region === 'free_cities' ? 350 : 120,
        valyrian_steel: fid === 'targaryen' || fid === 'stark' || fid === 'lannister' || fid === 'qohor' ? 1 : 0,
        dragonglass: fid === 'targaryen' || fid === 'nights_watch' || fid === 'asshai' ? 40 : 0,
      };

      const isThrone =
        this.config.historicalAccuracy === 'historical' &&
        scenario?.ironThroneHolderId === fid;

      this.houses.set(n.id, {
        factionId: fid,
        nationId: n.id,
        prestige: startPrestige,
        prestigeTier: computePrestigeTier(startPrestige),
        achievements: [],
        majorVictories: 0,
        majorDefeats: 0,
        betrayalsCommitted: 0,
        liegeId: null,
        vassalIds: [],
        loyalty: 78,
        autonomy: 35,
        isIronThroneHolder: isThrone,
        hasIronThroneClaim: fid === 'targaryen' || fid === 'baratheon' || fid === 'lannister' || fid === 'stark',
        regionalClaims: def ? [def.region] : [],
        isExtinct: false,
        dynastyHeirName: `${def?.shortName ?? n.name} Heir`,
        primaryUnit: doc.preferredUnits[0] ?? 'men_at_arms',
        secondaryUnit: doc.preferredUnits[1] ?? 'spearmen',
        unitCounts: {
          [doc.preferredUnits[0] ?? 'men_at_arms']: Math.round(n.troops * 0.55),
          [doc.preferredUnits[1] ?? 'spearmen']: Math.round(n.troops * 0.3),
          archers: Math.round(n.troops * 0.15),
        },
        siegeEngines: def?.isMajor ? { battering_ram: 1 } : {},
        shipCounts: { [doc.preferredShip]: def?.isMajor ? 2 : 1 },
        resources,
        supplyEfficiency: 1.0,
        unsuppliedPenalty: 0,
        winterPrep: doc.winterResistance,
        dragonEggCount: scenario?.dragonEggHolders?.includes(fid) ? (fid === 'targaryen' ? 3 : 1) : 0,
        dragonEggProgress: scenario?.dragonEggHolders?.includes(fid) ? 25 : 0,
        dragonglassArmed: fid === 'nights_watch',
        marriages: [],
      });

      if (isThrone) {
        this.treasury.rulerNationId = n.id;
        this.treasury.treasuryGold = 450_000;
      }

      // Apply doctrine-based starting personality alignment
      n.personality =
        doc.aggression > 0.72
          ? 'aggressive'
          : doc.economicPreference > 0.82
          ? 'trader'
          : doc.fortificationPriority > 0.75
          ? 'builder'
          : 'balanced';
    }

    // 3. Establish historical vassalage hierarchy
    if (this.config.historicalAccuracy === 'historical') {
      for (const n of nations) {
        const hs = this.houses.get(n.id);
        const def = hs ? FANTASY_FACTION_BY_ID[hs.factionId] : undefined;
        if (!hs || !def?.defaultLiegeId) continue;
        const liegeNid = this.factionIdToNationId.get(def.defaultLiegeId);
        if (liegeNid !== undefined && liegeNid !== n.id) {
          hs.liegeId = liegeNid;
          const liegeHs = this.houses.get(liegeNid);
          if (liegeHs && !liegeHs.vassalIds.includes(n.id)) {
            liegeHs.vassalIds.push(n.id);
          }
        }
      }
    }

    // 4. Initialize Holdings mapped to this map
    this.holdings = [];
    this.holdingByDefId.clear();
    for (const def of FANTASY_HOLDINGS) {
      const norm = this.config.mapId === 'westeros' ? def.westerosPos : def.knownWorldPos;
      if (!norm) continue;
      const hx = Math.round(norm[0] * w);
      const hy = Math.round(norm[1] * h);
      const ownerFromFaction = def.defaultFactionId
        ? this.factionIdToNationId.get(def.defaultFactionId) ?? -1
        : -1;
      const maxGarrison = def.tier * 6500;
      const hs: FantasyHoldingState = {
        defId: def.id,
        name: def.name,
        kind: def.kind,
        tier: def.tier,
        region: def.region,
        x: hx,
        y: hy,
        ownerId: ownerFromFaction,
        garrison: Math.round(maxGarrison * 0.85),
        maxGarrison,
        wallIntegrity: 100,
        foodReserves: 100,
        defenseMult: def.defenseMult,
        isPort: !!def.isPort,
        isWallGate: !!def.isWallGate,
        isDragonseat: !!def.isDragonseat,
        goldYield: def.goldYield,
        foodYield: def.foodYield,
        underSiege: false,
      };
      this.holdings.push(hs);
      this.holdingByDefId.set(def.id, hs);
    }

    // 5. Apply scenario alliances / hostilities
    if (scenario && this.config.startingDiplomacy !== 'peaceful') {
      if (scenario.initialAlliances) {
        for (const [a, b] of scenario.initialAlliances) {
          const aid = this.factionIdToNationId.get(a);
          const bid = this.factionIdToNationId.get(b);
          if (aid !== undefined && bid !== undefined && aid !== bid) {
            this.hooks.onDiplomacyAlliance(aid, bid);
          }
        }
      }
      if (scenario.initialHostilities) {
        for (const [a, b] of scenario.initialHostilities) {
          const aid = this.factionIdToNationId.get(a);
          const bid = this.factionIdToNationId.get(b);
          if (aid !== undefined && bid !== undefined && aid !== bid) {
            this.hooks.onDiplomacyHostility(aid, bid);
          }
        }
      }
    }

    // 6. Initialize Dragons according to Dragon Availability & Scenario
    this.dragons = [];
    if (this.config.dragonAvailability !== 'none' && scenario?.startingDragons) {
      for (const sd of scenario.startingDragons) {
        const ownerNid = this.factionIdToNationId.get(sd.ownerId);
        if (ownerNid === undefined) continue;
        const ownerN = nations[ownerNid];
        if (!ownerN) continue;
        this.dragons.push({
          id: sd.id,
          name: sd.name,
          ownerId: ownerNid,
          riderName: sd.riderName,
          age: sd.age,
          size: sd.size,
          strength: Math.round(2600 + sd.size * 5200),
          health: 100,
          maxHealth: 100,
          xp: Math.round(sd.age * 4),
          temperament: sd.temperament,
          loyalty: 92,
          fatigue: 0,
          alive: true,
          color: sd.color,
          x: ownerN.x + 12,
          y: ownerN.y - 10,
          homeX: ownerN.x,
          homeY: ownerN.y,
          targetX: ownerN.x,
          targetY: ownerN.y,
          mission: 'idle',
          cooldownSec: 0,
          battlesWon: 0,
          kills: 0,
        });
      }
    }

    // If abundant dragon setting is chosen, give the player a young dragon egg ready to hatch
    if (this.config.dragonAvailability === 'abundant') {
      const pHs = this.houses.get(this.hooks.getPlayerId());
      if (pHs) {
        pHs.dragonEggCount = Math.max(pHs.dragonEggCount, 2);
        pHs.dragonEggProgress = Math.max(pHs.dragonEggProgress, 75);
      }
    }

    // 7. Build Trade & Smuggling Networks
    this.refreshTradeAndSmuggling();

    // 8. Opening Chronicle entry
    const mapLabel = this.config.mapId === 'westeros' ? 'Westeros' : 'the Known World';
    this.addChronicle(
      'dynasty',
      'gold',
      `${scenario?.name ?? 'A New Age'} Begins`,
      `Great Houses and free realms contend across ${mapLabel}. Let the chronicle remember the victors.`
    );
    if (this.winterThreat.enabled) {
      this.addChronicle(
        'winter',
        'ice',
        'A Chill Wind Blows South',
        'Ravens from Castle Black warn of strange shadows moving in the Lands of Always Winter.'
      );
    }
  }

  public getHouseState(nationId: number): FantasyHouseState | undefined {
    return this.houses.get(nationId);
  }

  public getDoctrine(nationId: number): FantasyDoctrineProfile {
    const cached = this.doctrines.get(nationId);
    if (cached) return cached;
    const hs = this.houses.get(nationId);
    const d = getFantasyDoctrine(hs?.factionId ?? '');
    this.doctrines.set(nationId, d);
    return d;
  }

  /**
   * Defense multiplier injected into BlitzSimulation's pixel combat formula.
   * Accounts for:
   *  - House winter/desert resistance
   *  - Strategic holding garrison & wall integrity
   *  - Strategic pass/chokepoint ownership bonus
   */
  public getCombatCellMultiplier(
    x: number,
    y: number,
    attackerId: number,
    defenderId: number
  ): { atkMult: number; defMult: number; blockedBySiege: boolean } {
    const t = this.hooks.getTerrainAt(x, y);
    const atkHs = this.houses.get(attackerId);
    const defHs = this.houses.get(defenderId);
    const atkDoc = this.getDoctrine(attackerId);
    const defDoc = this.getDoctrine(defenderId);

    let atkMult = 1.0;
    let defMult = 1.0;

    // Supply efficiency penalty on attacker
    if (atkHs && this.config.supplyDifficulty !== 'forgiving') {
      atkMult *= 1 - atkHs.unsuppliedPenalty * (this.config.supplyDifficulty === 'brutal' ? 1.25 : 0.85);
    }

    // Seasonal & biome resilience
    if (t === 6 || (this.season === 'winter' && y < this.hooks.getMapHeight() * 0.52) || this.season === 'long_night') {
      const atkWinterPenalty = (1 - atkDoc.winterResistance) * (this.season === 'long_night' ? 0.34 : this.season === 'winter' ? 0.2 : 0.1);
      atkMult *= Math.max(0.6, 1 - atkWinterPenalty);
      defMult *= 1 + defDoc.winterResistance * 0.12;
    }
    if (t === 3) {
      const atkDesertPenalty = (1 - atkDoc.desertResistance) * 0.26;
      atkMult *= Math.max(0.68, 1 - atkDesertPenalty);
      defMult *= 1 + defDoc.desertResistance * 0.15;
    }

    // Dragonglass bonus vs White Walkers
    if (defHs?.factionId === 'white_walkers') {
      if (atkHs?.dragonglassArmed) atkMult *= 1.85;
      else atkMult *= 0.68;
    }
    if (atkHs?.factionId === 'white_walkers') {
      atkMult *= 1.22;
    }

    // Strategic castle siege protection (preserves Blitz speed on open fields!)
    let blockedBySiege = false;
    if (this.config.siegeRealism !== 'blitz') {
      const siegeMult = this.config.siegeRealism === 'realistic' ? 1.25 : 0.85;
      for (let i = 0; i < this.holdings.length; i++) {
        const h = this.holdings[i];
        if (h.ownerId !== defenderId || h.tier < 3) continue;
        const r = h.tier >= 5 ? 14 : h.tier >= 4 ? 11 : 8;
        const dx = x - h.x;
        const dy = y - h.y;
        if (dx * dx + dy * dy <= r * r) {
          defMult *= 1 + (h.wallIntegrity / 100) * (h.defenseMult - 1) * siegeMult;
          if (h.wallIntegrity > 30 && h.garrison > 2500) {
            // Register active siege if not already tracked
            if (!this.sieges.has(h.defId) && attackerId >= 0) {
              h.underSiege = true;
              this.sieges.set(h.defId, {
                holdingDefId: h.defId,
                holdingName: h.name,
                tier: h.tier,
                defenderId,
                attackerId,
                x: h.x,
                y: h.y,
                wallIntegrity: h.wallIntegrity,
                garrison: h.garrison,
                foodReserves: h.foodReserves,
                breachProgress: 0,
                attackerTroops: Math.round(this.hooks.getNations()[attackerId]?.troops ?? 5000),
                siegeEngineBonus: this.getSiegeEngineBonus(attackerId),
                durationSec: 0,
                relievedByArmy: false,
              });
              this.addChronicle('siege', 'danger', `Siege of ${h.name}`, `Hostile forces encircle ${h.name}'s walls!`, h.x, h.y);
            }
            blockedBySiege = h.wallIntegrity > 55 && Math.random() < 0.35;
          }
          break;
        }
      }
    }

    return { atkMult, defMult, blockedBySiege };
  }

  public getSiegeEngineBonus(nationId: number): number {
    const hs = this.houses.get(nationId);
    if (!hs) return 1.0;
    let bonus = 1.0;
    for (const [eid, cnt] of Object.entries(hs.siegeEngines)) {
      const def = FANTASY_SIEGE_ENGINES[eid as FantasySiegeEngineId];
      if (def && cnt && cnt > 0) {
        bonus += (def.wallDamage - 1) * Math.min(3, cnt) * 0.45;
      }
    }
    // Also count Siege Yard (launchpad) buildings built via Blitz dock!
    const yards = this.hooks.getBuildings().filter((b) => b.ownerId === nationId && b.type === 'launchpad').length;
    bonus += yards * 0.55;
    return bonus;
  }

  /** Called when a nation is eliminated inside BlitzSimulation */
  public handleHouseEliminated(victimId: number, killerId: number): void {
    const hs = this.houses.get(victimId);
    const nations = this.hooks.getNations();
    const victim = nations[victimId];
    const killer = killerId >= 0 ? nations[killerId] : undefined;
    if (!hs || hs.isExtinct) return;

    hs.isExtinct = true;
    hs.extinctAtSec = this.hooks.getElapsedSeconds();
    hs.extinctByName = killer?.name ?? 'The Long Night';

    // Free or transfer vassals
    for (const vid of hs.vassalIds) {
      const vHs = this.houses.get(vid);
      if (!vHs) continue;
      vHs.liegeId = killer && killer.alive ? killerId : null;
      vHs.loyalty = 45;
      if (killer && killer.alive) {
        const kHs = this.houses.get(killerId);
        if (kHs && !kHs.vassalIds.includes(vid)) kHs.vassalIds.push(vid);
      }
    }
    hs.vassalIds = [];

    // Detach from liege
    if (hs.liegeId !== null) {
      const liegeHs = this.houses.get(hs.liegeId);
      if (liegeHs) liegeHs.vassalIds = liegeHs.vassalIds.filter((x) => x !== victimId);
      hs.liegeId = null;
    }

    // Transfer Iron Throne if fallen
    if (hs.isIronThroneHolder) {
      hs.isIronThroneHolder = false;
      if (killer && killer.alive) {
        this.claimIronThrone(killerId, `seized the Iron Throne after destroying ${victim?.name}`);
      } else {
        this.treasury.rulerNationId = null;
      }
    }

    // Prestige & achievements for conqueror
    if (killer && killer.alive) {
      const kHs = this.houses.get(killerId);
      if (kHs) {
        kHs.majorVictories++;
        this.adjustPrestige(killerId, hs.prestige > 700 ? 180 : 95, `Extinguished ${victim?.name}`);
      }
    }

    // Handle White Walker defeat!
    if (hs.factionId === 'white_walkers' && this.winterThreat.enabled && !this.winterThreat.aftermathWon) {
      this.winterThreat.nightKingAlive = false;
      this.winterThreat.nightKingHp = 0;
      this.triggerWinterAftermathVictory();
    }

    this.addChronicle(
      'extinction',
      'danger',
      `House Extinguished: ${victim?.name ?? hs.factionId}`,
      killer
        ? `${victim?.name} has fallen to ${killer.name}. Its banners are lowered forever.`
        : `${victim?.name} has perished and faded into legend.`,
      victim?.x,
      victim?.y
    );
  }

  public adjustPrestige(nationId: number, delta: number, achievement?: string): void {
    const hs = this.houses.get(nationId);
    if (!hs || hs.isExtinct) return;
    hs.prestige = Math.max(0, Math.round(hs.prestige + delta));
    hs.prestigeTier = computePrestigeTier(hs.prestige);
    if (achievement && !hs.achievements.includes(achievement)) {
      hs.achievements.unshift(achievement);
      if (hs.achievements.length > 10) hs.achievements.pop();
    }
  }

  public claimIronThrone(nationId: number, reason: string): void {
    const nations = this.hooks.getNations();
    const ruler = nations[nationId];
    if (!ruler || !ruler.alive) return;
    for (const [, h] of this.houses) h.isIronThroneHolder = false;
    const hs = this.houses.get(nationId);
    if (hs) {
      hs.isIronThroneHolder = true;
      this.adjustPrestige(nationId, 260, 'Sat the Iron Throne');
    }
    this.treasury.rulerNationId = nationId;
    this.treasury.treasuryGold = Math.max(this.treasury.treasuryGold, 250_000);
    this.addChronicle('politics', 'gold', `A New Crown: ${ruler.name}`, `${ruler.name} ${reason}.`, ruler.x, ruler.y);
    if (ruler.isPlayer) {
      this.hooks.onBanner('Iron Throne Claimed!', `${ruler.name} now rules the Seven Kingdoms.`, 'gold', 4.0);
      soundEngine.playVictory();
    }
  }

  public setRoyalTaxRate(rate: number): void {
    this.treasury.taxRate = Math.max(0, Math.min(0.35, rate));
    this.hooks.onNotify();
  }

  public executeRoyalAction(action: 'raise_host' | 'build_fleet' | 'fortify_wall' | 'royal_roads'): boolean {
    const rulerId = this.treasury.rulerNationId;
    if (rulerId === null || rulerId !== this.hooks.getPlayerId()) return false;
    const ruler = this.hooks.getNations()[rulerId];
    if (!ruler || !ruler.alive) return false;
    const costs = { raise_host: 180_000, build_fleet: 220_000, fortify_wall: 200_000, royal_roads: 160_000 };
    const cost = costs[action];
    if (this.treasury.treasuryGold < cost) return false;
    this.treasury.treasuryGold -= cost;
    if (action === 'raise_host') {
      ruler.troops = Math.min(ruler.troopCap * 1.1, ruler.troops + 18_000);
      this.addChronicle('politics', 'gold', 'Royal Host Mustered', `${ruler.name} funded 18K crown levies from the Royal Treasury.`);
    } else if (action === 'build_fleet') {
      this.treasury.royalFleetLevel++;
      const hs = this.houses.get(rulerId);
      if (hs) hs.shipCounts.royal_fleet = (hs.shipCounts.royal_fleet ?? 0) + 2;
      this.addChronicle('politics', 'info', 'Royal Fleet Expanded', `Crown shipyards launched 2 new War Dromonds.`);
    } else if (action === 'fortify_wall') {
      this.treasury.wallFundedLevel++;
      this.winterThreat.wallIntegrity.castle_black = Math.min(100, this.winterThreat.wallIntegrity.castle_black + 25);
      this.winterThreat.wallIntegrity.eastwatch = Math.min(100, this.winterThreat.wallIntegrity.eastwatch + 25);
      this.winterThreat.wallIntegrity.shadow_tower = Math.min(100, this.winterThreat.wallIntegrity.shadow_tower + 25);
      this.addChronicle('winter', 'ice', 'The Wall Reinforced', `${ruler.name} sent timber, stone, and men to the Night's Watch.`);
    } else if (action === 'royal_roads') {
      this.treasury.royalRoadsLevel++;
      const hs = this.houses.get(rulerId);
      if (hs) hs.supplyEfficiency = Math.min(1, hs.supplyEfficiency + 0.15);
      this.addChronicle('politics', 'success', 'Kingsroad Improved', 'Improved supply lines speed reinforcement across the realm.');
    }
    soundEngine.playTech();
    this.hooks.onNotify();
    return true;
  }

  public proposeMarriage(fromId: number, toId: number): { ok: boolean; message: string } {
    const nations = this.hooks.getNations();
    const a = nations[fromId];
    const b = nations[toId];
    const ha = this.houses.get(fromId);
    const hb = this.houses.get(toId);
    if (!a || !b || !a.alive || !b.alive || !ha || !hb || fromId === toId) {
      return { ok: false, message: 'Invalid houses for marriage pact.' };
    }
    if (ha.marriages.includes(toId)) {
      return { ok: false, message: 'These houses are already united by marriage.' };
    }
    const cost = 75_000;
    if (a.gold < cost) return { ok: false, message: 'Need 75K Gold for a royal wedding.' };
    const docB = this.getDoctrine(toId);
    const acceptChance = Math.min(0.95, 0.38 + docB.diplomacyPreference * 0.4 + (ha.prestige / 2200) * 0.35);
    if (a.isPlayer && Math.random() > acceptChance && hb.factionId !== 'white_walkers') {
      return { ok: false, message: `${b.name} declined the betrothal.` };
    }
    a.gold -= cost;
    ha.marriages.push(toId);
    hb.marriages.push(fromId);
    this.marriages.push({
      id: this.nextMarriageId++,
      houseA: fromId,
      houseB: toId,
      label: `${a.name} — ${b.name}`,
      createdAtSec: this.hooks.getElapsedSeconds(),
      active: true,
      prestigeBonus: 80,
    });
    this.adjustPrestige(fromId, 80, `Wed into ${b.name}`);
    this.adjustPrestige(toId, 60);
    this.hooks.onBoostTrust(fromId, toId, 28);
    this.hooks.onDiplomacyAlliance(fromId, toId);
    this.addChronicle('dynasty', 'gold', 'Royal Marriage Sealed', `${a.name} and ${b.name} bind their dynasties by marriage.`);
    soundEngine.playTech();
    this.hooks.onNotify();
    return { ok: true, message: `Marriage pact sealed with ${b.name}!` };
  }

  public buySiegeEngine(nationId: number, engineId: FantasySiegeEngineId): boolean {
    const n = this.hooks.getNations()[nationId];
    const hs = this.houses.get(nationId);
    const def = FANTASY_SIEGE_ENGINES[engineId];
    if (!n || !hs || !def || n.gold < def.cost) return false;
    n.gold -= def.cost;
    hs.siegeEngines[engineId] = (hs.siegeEngines[engineId] ?? 0) + 1;
    // Also accelerate any siege currently run by this nation
    for (const siege of this.sieges.values()) {
      if (siege.attackerId === nationId) {
        siege.siegeEngineBonus = this.getSiegeEngineBonus(nationId);
      }
    }
    this.addChronicle('siege', 'info', `${def.name} Built`, `${n.name} constructed a new ${def.name} for castle assaults.`);
    soundEngine.playTech();
    this.hooks.onNotify();
    return true;
  }

  public mobilizeDragonglass(nationId: number): boolean {
    const n = this.hooks.getNations()[nationId];
    const hs = this.houses.get(nationId);
    if (!n || !hs || hs.dragonglassArmed || n.gold < 200_000) return false;
    n.gold -= 200_000;
    hs.dragonglassArmed = true;
    hs.resources.dragonglass += 500;
    this.adjustPrestige(nationId, 110, 'Armed the Dragonglass Vanguard');
    this.addChronicle('winter', 'ice', 'Dragonglass Vanguard Armed', `${n.name} forged obsidian & Valyrian blades against the Long Night!`);
    soundEngine.playTech();
    this.hooks.onNotify();
    return true;
  }

  public toggleSmugglingRoute(routeId: string): void {
    const r = this.smugglingRoutes.find((x) => x.id === routeId);
    if (!r) return;
    r.active = !r.active;
    this.addChronicle(
      'trade',
      r.active ? 'purple' : 'info',
      r.active ? 'Smuggling Cove Opened' : 'Smuggling Halted',
      r.active ? `${r.label} begins slipping cargo past blockades.` : `${r.label} has ceased night runs.`
    );
    this.hooks.onNotify();
  }

  public launchDragonStrike(dragonId: string, tx: number, ty: number, targetNationId?: number): boolean {
    const d = this.dragons.find((x) => x.id === dragonId && x.alive);
    if (!d || d.cooldownSec > 0 || d.fatigue > 85) return false;
    d.targetX = tx;
    d.targetY = ty;
    d.targetNationId = targetNationId;
    d.mission = 'strike_army';
    d.cooldownSec = 16;
    d.fatigue = Math.min(100, d.fatigue + 28);
    soundEngine.playWarHorn();
    this.addChronicle('dragon', 'gold', `${d.name} Takes Flight`, `${d.riderName} directs ${d.name} toward enemy lines!`, tx, ty);
    this.hooks.onNotify();
    return true;
  }

  public step(dt: number): void {
    // 1. Always step flying dragons smoothly at 60Hz (cheap!)
    this.stepDragons(dt);

    // 2. Staggered Politics, Treasury, Prestige, Eggs & Resources (every 2.0s)
    this.politicsTimer += dt;
    if (this.politicsTimer >= 2.0) {
      const pDt = this.politicsTimer;
      this.politicsTimer = 0;
      this.stepSeason(pDt);
      this.stepHoldingsAndOwnership();
      this.stepTreasuryAndVassals(pDt);
      this.stepSupplyAndResources(pDt);
      this.stepDragonEggs(pDt);
      this.checkCampaignObjectives();
    }

    // 3. Staggered Siege Warfare tick (every 1.0s)
    this.siegeTimer += dt;
    if (this.siegeTimer >= 1.0) {
      const sDt = this.siegeTimer;
      this.siegeTimer = 0;
      this.stepSieges(sDt);
    }

    // 4. Staggered Trade & Smuggling tick (every 3.5s)
    this.tradeTimer += dt;
    if (this.tradeTimer >= 3.5) {
      const tDt = this.tradeTimer;
      this.tradeTimer = 0;
      this.stepTradeAndSmuggling(tDt);
    }

    // 5. Winter Has Arrived 7-Phase Supernatural Engine (every 1.5s)
    if (this.winterThreat.enabled && !this.winterThreat.aftermathWon && !this.winterThreat.aftermathLost) {
      this.winterTimer += dt;
      if (this.winterTimer >= 1.5) {
        const wDt = this.winterTimer;
        this.winterTimer = 0;
        this.stepWinterHasArrived(wDt);
      }
    }

    // 6. Ambient chronicle events
    this.ambientEventTimer -= dt;
    if (this.ambientEventTimer <= 0) {
      this.ambientEventTimer = 75 + Math.random() * 45;
      const evt = FANTASY_AMBIENT_EVENTS[Math.floor(Math.random() * FANTASY_AMBIENT_EVENTS.length)];
      this.addChronicle(evt.category, evt.tone, evt.title, evt.body);
      if (evt.id === 'valyrian_cache') {
        this.adjustPrestige(this.hooks.getPlayerId(), 40);
      }
    }
  }

  private stepSeason(dt: number): void {
    const cycleRate = this.config.winterSeverity === 'long_night' ? 0.014 : this.config.winterSeverity === 'harsh' ? 0.009 : 0.006;
    if (this.winterThreat.phase >= 3 && !this.winterThreat.aftermathWon) {
      this.season = 'long_night';
      return;
    }
    this.seasonProgress += dt * cycleRate;
    if (this.seasonProgress >= 1) {
      this.seasonProgress = 0;
      if (this.season === 'summer') {
        this.season = 'autumn';
        this.addChronicle('winter', 'info', 'Autumn Descends', 'The white ravens fly from the Citadel. Autumn has begun.');
      } else if (this.season === 'autumn') {
        this.season = 'winter';
        this.addChronicle('winter', 'ice', 'Winter Has Come', 'Snow blankets the North; armies marching far from supply face attrition.');
      } else if (this.season === 'winter') {
        this.season = 'summer';
        this.addChronicle('dynasty', 'success', 'A Dream of Spring', 'Thaws reopen mountain passes and harvests rebound across Westeros.');
      }
    }
  }

  private stepHoldingsAndOwnership(): void {
    const nations = this.hooks.getNations();
    for (const h of this.holdings) {
      const actualOwner = this.hooks.getOwnerAt(h.x, h.y);
      if (actualOwner >= 0 && actualOwner !== h.ownerId) {
        const prevOwner = h.ownerId;
        h.ownerId = actualOwner;
        h.underSiege = false;
        h.wallIntegrity = Math.max(40, h.wallIntegrity);
        this.sieges.delete(h.defId);
        const newN = nations[actualOwner];
        if (newN) {
          this.adjustPrestige(actualOwner, h.tier * 28, h.tier >= 5 ? `Captured ${h.name}` : undefined);
          if (prevOwner >= 0) this.adjustPrestige(prevOwner, -h.tier * 20);
          if (h.defId === 'kings_landing' && !this.houses.get(actualOwner)?.isIronThroneHolder) {
            this.claimIronThrone(actualOwner, `captured King's Landing`);
          }
          if (h.isDragonseat) {
            const hs = this.houses.get(actualOwner);
            if (hs && hs.dragonEggCount === 0 && this.config.dragonAvailability !== 'none') {
              hs.dragonEggCount = 1;
              hs.dragonEggProgress = 15;
              this.addChronicle('dragon', 'purple', 'Dragon Egg Uncovered', `${newN.name} discovered a petrified dragon egg beneath ${h.name}!`, h.x, h.y);
            }
          }
          this.addChronicle('war', actualOwner === this.hooks.getPlayerId() ? 'success' : 'gold', `${h.name} Captured`, `${newN.name} seized control of ${h.name}.`, h.x, h.y);
        }
      } else if (actualOwner === h.ownerId && !h.underSiege) {
        // Slowly repair walls and replenish garrison when peaceful
        h.wallIntegrity = Math.min(100, h.wallIntegrity + 1.4);
        h.garrison = Math.min(h.maxGarrison, h.garrison + 180);
        h.foodReserves = Math.min(100, h.foodReserves + 2);
      }
    }

    // Track sea chokepoint ownership from nearest coast/owner
    for (const sc of this.resolvedSeaChokepoints) {
      const o = this.hooks.getOwnerAt(sc.x, sc.y);
      if (o >= 0) sc.ownerId = o;
    }
  }

  private stepTreasuryAndVassals(dt: number): void {
    const nations = this.hooks.getNations();
    const rulerId = this.treasury.rulerNationId;
    if (rulerId !== null && nations[rulerId]?.alive) {
      let tributeTotal = 0;
      const diffMult = this.config.royalTaxDifficulty === 'harsh' ? 1.35 : this.config.royalTaxDifficulty === 'lenient' ? 0.7 : 1.0;
      for (const [, hs] of this.houses) {
        if (hs.isExtinct || hs.nationId === rulerId || hs.liegeId !== rulerId) continue;
        const vn = nations[hs.nationId];
        if (!vn || !vn.alive) continue;
        const trib = vn.goldRate * this.treasury.taxRate * dt * 0.55;
        if (vn.gold > trib) {
          vn.gold -= trib;
          tributeTotal += trib;
        }
        // Loyalty responds directly to taxation!
        const loyaltyDrift = (0.14 - this.treasury.taxRate) * 14 * diffMult * dt;
        hs.loyalty = Math.max(0, Math.min(100, hs.loyalty + loyaltyDrift * 0.25));
        if (hs.loyalty < 14 && hs.liegeId === rulerId && Math.random() < 0.04) {
          hs.liegeId = null;
          const rHs = this.houses.get(rulerId);
          if (rHs) rHs.vassalIds = rHs.vassalIds.filter((x) => x !== hs.nationId);
          this.hooks.onDiplomacyHostility(hs.nationId, rulerId);
          this.addChronicle('politics', 'danger', `Vassal Rebellion: ${vn.name}`, `${vn.name} refused royal taxes and raised banners in revolt!`, vn.x, vn.y);
        }
      }
      this.treasury.treasuryGold += tributeTotal;
      this.treasury.lastTributeIncome = tributeTotal / Math.max(0.5, dt);
      this.treasury.vassalDiscontent = Math.min(100, Math.max(0, Math.round(this.treasury.taxRate * 260 * diffMult)));
    }
  }

  private stepSupplyAndResources(dt: number): void {
    const nations = this.hooks.getNations();
    const totalLand = this.hooks.getTotalLandPixels();
    for (const n of nations) {
      if (!n.alive) continue;
      const hs = this.houses.get(n.id);
      if (!hs || hs.isExtinct) continue;
      const doc = this.getDoctrine(n.id);

      // Update resource stockpiles scaled by land & holdings
      const landShare = n.pixels / Math.max(1, totalLand);
      hs.resources.gold = Math.round(n.gold);
      const winterFoodMod = this.season === 'long_night' ? 0.42 : this.season === 'winter' ? 0.72 : 1.0;
      hs.resources.food = Math.max(0, Math.round(hs.resources.food + (60 + landShare * 1800) * winterFoodMod * dt - n.troops * 0.0012 * dt));
      hs.resources.iron = Math.round(hs.resources.iron + (14 + landShare * 280) * dt);
      hs.resources.timber = Math.round(hs.resources.timber + (18 + landShare * 320) * dt);
      hs.resources.stone = Math.round(hs.resources.stone + (12 + landShare * 260) * dt);

      // Supply efficiency depends on food reserves, winter prep, and empire stretch
      const stretchPenalty = Math.max(0, (landShare - 0.25) * 0.35);
      const winterPenalty =
        this.season === 'long_night'
          ? (1 - doc.winterResistance) * 0.28
          : this.season === 'winter'
          ? (1 - doc.winterResistance) * 0.14
          : 0;
      const foodPenalty = hs.resources.food < 150 ? 0.18 : 0;
      const rawPenalty = Math.max(0, stretchPenalty + winterPenalty + foodPenalty - (this.treasury.royalRoadsLevel - 1) * 0.04);
      hs.unsuppliedPenalty = Math.min(0.42, rawPenalty);
      hs.supplyEfficiency = Math.max(0.4, 1 - hs.unsuppliedPenalty);

      // Mild winter attrition on unsupplied non-resistant armies
      if (this.season === 'winter' || this.season === 'long_night') {
        const attrMult = this.config.winterSeverity === 'long_night' ? 1.5 : this.config.winterSeverity === 'harsh' ? 1.0 : 0.45;
        const loss = n.troops * (1 - doc.winterResistance) * 0.0028 * attrMult * dt;
        if (loss > 5) n.troops = Math.max(250, n.troops - loss);
      }

      // Passive prestige drift for Throne holder
      if (hs.isIronThroneHolder && this.config.reputationEffectsEnabled) {
        hs.prestige += 0.45 * dt;
        hs.prestigeTier = computePrestigeTier(hs.prestige);
      }
    }
  }

  private stepSieges(dt: number): void {
    const nations = this.hooks.getNations();
    for (const [defId, siege] of Array.from(this.sieges.entries())) {
      const h = this.holdingByDefId.get(defId);
      const atk = nations[siege.attackerId];
      const def = nations[siege.defenderId];
      if (!h || !atk || !atk.alive || !def || !def.alive || h.ownerId !== siege.defenderId) {
        if (h) h.underSiege = false;
        this.sieges.delete(defId);
        continue;
      }
      siege.durationSec += dt;
      siege.attackerTroops = Math.round(atk.troops);
      const engineMult = this.getSiegeEngineBonus(siege.attackerId);
      siege.siegeEngineBonus = engineMult;

      // Relief check: if defender vastly outnumbers attacker, siege breaks
      if (def.troops > atk.troops * 2.4 && siege.durationSec > 6) {
        siege.relievedByArmy = true;
        h.underSiege = false;
        this.sieges.delete(defId);
        this.addChronicle('siege', 'success', `Siege of ${h.name} Broken!`, `${def.name} relieved the garrison and drove back ${atk.name}.`, h.x, h.y);
        continue;
      }

      // Wall battering, starvation & garrison attrition
      const pressure = Math.max(0.5, Math.min(3.5, atk.troops / Math.max(2000, h.garrison)));
      const wallDmg = (1.6 + pressure * 1.1) * engineMult * dt;
      h.wallIntegrity = Math.max(0, h.wallIntegrity - wallDmg);
      h.foodReserves = Math.max(0, h.foodReserves - 2.1 * dt);
      const starveDmg = h.foodReserves <= 10 ? 420 : 120;
      h.garrison = Math.max(0, h.garrison - (starveDmg + pressure * 240 * engineMult) * dt);

      siege.wallIntegrity = h.wallIntegrity;
      siege.garrison = Math.round(h.garrison);
      siege.foodReserves = Math.round(h.foodReserves);
      siege.breachProgress = Math.min(100, Math.round(100 - h.wallIntegrity));

      if (h.wallIntegrity <= 0 || h.garrison <= 0) {
        h.underSiege = false;
        this.sieges.delete(defId);
        this.adjustPrestige(siege.attackerId, 65, `Breached ${h.name}`);
        this.addChronicle('siege', 'gold', `${h.name} Walls Breached!`, `${atk.name}'s siege engines shattered ${h.name}'s defenses.`, h.x, h.y);
        this.hooks.spawnExplosion(h.x, h.y, 18, '#F59E0B', 'BREACH!');
      }
    }
  }

  private refreshTradeAndSmuggling(): void {
    const ports = this.holdings.filter((h) => h.isPort && h.ownerId >= 0);
    const playerId = this.hooks.getPlayerId();
    const nations = this.hooks.getNations();
    this.tradeRoutes = [];
    for (let i = 0; i < Math.min(ports.length, 10); i++) {
      const a = ports[i];
      const b = ports[(i + 1) % ports.length];
      if (!a || !b || a.defId === b.defId) continue;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const blockaded = a.underSiege || b.underSiege || Math.random() < 0.08;
      this.tradeRoutes.push({
        id: `tr_${a.defId}_${b.defId}`,
        fromHoldingId: a.defId,
        toHoldingId: b.defId,
        fromOwnerId: a.ownerId,
        toOwnerId: b.ownerId,
        goldPerSec: Math.round(450 + dist * 0.8),
        blockaded,
        blockadedByNationId: blockaded ? (b.ownerId !== a.ownerId ? b.ownerId : null) : null,
        safety: blockaded ? 0.25 : 0.88,
      });
    }

    // Create smuggling routes when player has ports or nearby blocked lanes
    if (this.smugglingRoutes.length === 0) {
      const smuggleDefs = [
        { id: 'smg_gullet', label: 'Dragonstone — Blackwater Coves', risk: 0.28, gold: 820 },
        { id: 'smg_stepstones', label: 'Stepstones — Sunspear Night Run', risk: 0.42, gold: 1380 },
        { id: 'smg_bite', label: 'White Harbor — Gulltown Fog Lane', risk: 0.22, gold: 740 },
        { id: 'smg_narrow', label: 'Pentos — Stormlands Secret Cove', risk: 0.31, gold: 1090 },
      ];
      const pName = nations.find((n) => !n.isPlayer && n.alive)?.name ?? 'Rival Fleet';
      this.smugglingRoutes = smuggleDefs.map((s) => ({
        id: s.id,
        originHoldingId: 'kings_landing',
        targetHoldingId: 'dragonstone',
        ownerId: playerId,
        estimatedGoldPerSec: s.gold,
        interceptionRisk: s.risk,
        active: false,
        timesIntercepted: 0,
        enemyControllerName: pName,
        label: s.label,
      }));
    }
  }

  private stepTradeAndSmuggling(dt: number): void {
    const nations = this.hooks.getNations();
    const playerId = this.hooks.getPlayerId();
    const p = nations[playerId];
    if (!p || !p.alive) return;

    for (const r of this.smugglingRoutes) {
      if (!r.active) continue;
      if (Math.random() < r.interceptionRisk * 0.08 * dt) {
        r.timesIntercepted++;
        r.active = false;
        p.gold = Math.max(0, p.gold - 25_000);
        this.addChronicle('trade', 'danger', 'Smugglers Intercepted!', `Enemy patrol caught your ship on ${r.label}. Lost 25K gold.`);
      } else {
        p.gold += r.estimatedGoldPerSec * dt;
      }
    }
  }

  private stepDragonEggs(dt: number): void {
    if (this.config.dragonAvailability === 'none') return;
    const nations = this.hooks.getNations();
    const totalLand = this.hooks.getTotalLandPixels();
    for (const n of nations) {
      if (!n.alive) continue;
      const hs = this.houses.get(n.id);
      if (!hs || hs.isExtinct) continue;

      // Free Play supreme power dragon unlocking
      const pct = (n.pixels / Math.max(1, totalLand)) * 100;
      if (
        this.config.dragonAvailability === 'supreme_power' &&
        hs.dragonEggCount === 0 &&
        this.dragons.filter((d) => d.ownerId === n.id && d.alive).length === 0 &&
        pct >= 32
      ) {
        hs.dragonEggCount = 1;
        hs.dragonEggProgress = 10;
        this.addChronicle('dragon', 'purple', 'Ancient Dragon Egg Found', `${n.name}'s rise as a supreme power uncovered a warm dragon egg!`, n.x, n.y);
      }

      if (hs.dragonEggCount > 0) {
        hs.dragonEggProgress += dt * (this.config.dragonAvailability === 'abundant' ? 2.8 : 0.9);
        if (hs.dragonEggProgress >= 100) {
          hs.dragonEggCount--;
          hs.dragonEggProgress = 0;
          const template = FANTASY_DRAGON_POOL[this.dragons.length % FANTASY_DRAGON_POOL.length];
          const newDragon: DragonUnit = {
            id: `dragon_${Date.now()}_${this.dragons.length}`,
            name: template.name,
            ownerId: n.id,
            riderName: `${n.name} Rider`,
            age: 1,
            size: 0.45,
            strength: 3800,
            health: 100,
            maxHealth: 100,
            xp: 0,
            temperament: template.temperament,
            loyalty: 95,
            fatigue: 0,
            alive: true,
            color: template.color,
            x: n.x,
            y: n.y,
            homeX: n.x,
            homeY: n.y,
            targetX: n.x,
            targetY: n.y,
            mission: 'idle',
            cooldownSec: 0,
            battlesWon: 0,
            kills: 0,
          };
          this.dragons.push(newDragon);
          this.adjustPrestige(n.id, 220, `Hatched ${newDragon.name}`);
          this.addChronicle('dragon', 'gold', `Dragon Hatched: ${newDragon.name}!`, `Fire returns to the sky as ${newDragon.name} hatches for ${n.name}!`, n.x, n.y);
          if (n.isPlayer) {
            this.hooks.onBanner('Dragon Hatched!', `${newDragon.name} has joined your house.`, 'gold', 4.0);
            soundEngine.playVictory();
          }
        }
      }
    }
  }

  private stepDragons(dt: number): void {
    const nations = this.hooks.getNations();
    const buildings = this.hooks.getBuildings();
    for (const d of this.dragons) {
      if (!d.alive) continue;
      const owner = nations[d.ownerId];
      if (!owner || !owner.alive) {
        d.alive = false;
        continue;
      }
      d.homeX = owner.x;
      d.homeY = owner.y;
      if (d.cooldownSec > 0) d.cooldownSec = Math.max(0, d.cooldownSec - dt);
      if (d.mission === 'idle' || d.mission === 'returning') {
        d.fatigue = Math.max(0, d.fatigue - dt * 2.5);
        d.health = Math.min(d.maxHealth, d.health + dt * 0.8);
      }
      // Passive aging & growth
      d.age += dt * 0.015;
      if (d.size < 2.8) {
        d.size = Math.min(2.8, d.size + dt * 0.004);
        d.strength = Math.round(2600 + d.size * 5200 + d.xp * 12);
      }

      if (d.mission === 'strike_army') {
        const dx = d.targetX - d.x;
        const dy = d.targetY - d.y;
        const dist = Math.hypot(dx, dy);
        const speed = 92 * (0.9 + (d.isIceWyrm ? 0.1 : 0));
        if (dist > 6) {
          d.x += (dx / dist) * speed * dt;
          d.y += (dy / dist) * speed * dt;
        } else {
          // Check anti-dragon Scorpion defense nearby!
          const scorpion = buildings.find(
            (b) => b.type === 'sam' && b.ownerId !== d.ownerId && Math.hypot(b.x - d.x, b.y - d.y) < 90
          );
          if (scorpion) {
            const boltDmg = 18 + scorpion.level * 12;
            d.health = Math.max(0, d.health - boltDmg);
            this.hooks.spawnExplosion(d.x, d.y, 12, '#38BDF8', `SCORPION -${boltDmg}`);
            if (d.health <= 0) {
              d.alive = false;
              this.adjustPrestige(d.ownerId, -220);
              this.adjustPrestige(scorpion.ownerId, 260, `Slew ${d.name}`);
              this.addChronicle('dragon', 'danger', `${d.name} Slain!`, `A heavy Scorpion bolt brought down ${d.name} in flames!`, d.x, d.y);
              continue;
            }
          }
          // Deliver dragonfire strike!
          const hitNationId =
            d.targetNationId !== undefined
              ? d.targetNationId
              : this.hooks.getOwnerAt(d.x, d.y);
          if (hitNationId >= 0 && hitNationId !== d.ownerId) {
            this.hooks.damageNationAt(hitNationId, d.x, d.y, 16 + d.size * 8, d.strength, d.ownerId);
            d.xp += 35;
            d.battlesWon++;
            d.kills += Math.round(d.strength * 0.45);
          }
          // Also burn any enemy castle walls under the strike
          for (const h of this.holdings) {
            if (h.ownerId !== d.ownerId && Math.hypot(h.x - d.x, h.y - d.y) < 28) {
              h.wallIntegrity = Math.max(0, h.wallIntegrity - (22 + d.size * 10));
              h.garrison = Math.max(0, h.garrison - Math.round(d.strength * 0.4));
            }
          }
          this.hooks.spawnExplosion(d.x, d.y, 20 + d.size * 6, d.isIceWyrm ? '#38BDF8' : '#F97316', d.isIceWyrm ? 'ICEFIRE' : 'DRACARYS');
          d.mission = 'returning';
        }
      } else if (d.mission === 'returning') {
        const dx = d.homeX - d.x;
        const dy = d.homeY - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 14) {
          d.x += (dx / dist) * 78 * dt;
          d.y += (dy / dist) * 78 * dt;
        } else {
          d.mission = 'idle';
        }
      }
    }
  }

  private stepWinterHasArrived(dt: number): void {
    const wt = this.winterThreat;
    wt.phaseElapsedSec += dt;
    const nations = this.hooks.getNations();
    const player = nations[this.hooks.getPlayerId()];

    if (wt.phase === 0) {
      if (wt.phaseElapsedSec > 28 && wt.warningsSent === 0) {
        wt.warningsSent = 1;
        this.addChronicle('winter', 'ice', 'Disappearances Beyond the Wall', 'Night’s Watch rangers vanish near the Haunted Forest. Winter approaches.');
      }
      if (wt.phaseElapsedSec > 55) {
        wt.phase = 1;
        wt.triggered = true;
        wt.phaseElapsedSec = 0;
        wt.phaseLabel = WINTER_PHASE_LABELS[1];
        this.addChronicle('winter', 'ice', WINTER_PHASE_LABELS[1], 'The dead gather beyond the Frostfangs. Free Folk flee south toward the Wall.');
        this.hooks.onBanner('Winter Is Gathering', 'Reinforce the Wall before the Others strike!', 'purple', 4.5);
      }
    } else if (wt.phase === 1) {
      wt.deadArmyStrength += 1200 * dt;
      if (wt.phaseElapsedSec > 45) {
        wt.phase = 2;
        wt.phaseElapsedSec = 0;
        wt.phaseLabel = WINTER_PHASE_LABELS[2];
        this.season = 'winter';
        this.addChronicle('winter', 'danger', WINTER_PHASE_LABELS[2], 'The White Walkers assault Castle Black, Eastwatch, and the Shadow Tower!');
        this.hooks.onBanner('Fall of the Wall!', 'Defend the gateways against the Army of the Dead!', 'purple', 5.0);
        soundEngine.playWarHorn();
      }
    } else if (wt.phase === 2) {
      // Battle for the Wall: drains unless funded/fortified
      const defenseFactor = Math.max(0.4, 1.3 - this.treasury.wallFundedLevel * 0.25);
      wt.wallIntegrity.castle_black = Math.max(0, wt.wallIntegrity.castle_black - 1.9 * defenseFactor * dt);
      wt.wallIntegrity.eastwatch = Math.max(0, wt.wallIntegrity.eastwatch - 2.3 * defenseFactor * dt);
      wt.wallIntegrity.shadow_tower = Math.max(0, wt.wallIntegrity.shadow_tower - 1.7 * defenseFactor * dt);
      wt.wallIntegrity.nightfort = Math.max(0, wt.wallIntegrity.nightfort - 2.1 * defenseFactor * dt);
      const anyBreached =
        wt.wallIntegrity.castle_black <= 0 ||
        wt.wallIntegrity.eastwatch <= 0 ||
        wt.wallIntegrity.shadow_tower <= 0;
      if (anyBreached || wt.phaseElapsedSec > 55) {
        wt.phase = 3;
        wt.phaseElapsedSec = 0;
        wt.phaseLabel = WINTER_PHASE_LABELS[3];
        this.season = 'long_night';
        // Spawn actual White Walker supernatural AI nation!
        const wwId = this.hooks.spawnWhiteWalkerNation();
        wt.whiteWalkerNationId = wwId;
        // Spawn an Ice Wyrm dragon-like threat!
        const wwN = nations[wwId];
        if (wwN) {
          this.dragons.push({
            id: 'ice_wyrm_long_night',
            name: 'Viserion (Ice Wyrm)',
            ownerId: wwId,
            isIceWyrm: true,
            riderName: 'The Night King',
            age: 999,
            size: 2.1,
            strength: 12000,
            health: 100,
            maxHealth: 100,
            xp: 400,
            temperament: 'spectral',
            loyalty: 100,
            fatigue: 0,
            alive: true,
            color: '#38BDF8',
            x: wwN.x,
            y: wwN.y,
            homeX: wwN.x,
            homeY: wwN.y,
            targetX: wwN.x,
            targetY: wwN.y,
            mission: 'idle',
            cooldownSec: 0,
            battlesWon: 0,
            kills: 0,
          });
        }
        this.addChronicle('winter', 'danger', WINTER_PHASE_LABELS[3], 'The Wall is breached! The White Walkers march south into the realm.');
        this.hooks.onBanner('The Wall Has Fallen!', 'The Long Night begins — rally every house!', 'purple', 5.5);
      }
    } else if (wt.phase === 3) {
      wt.winterFrontYNorm = Math.min(0.88, wt.winterFrontYNorm + 0.004 * dt);
      const wwN = wt.whiteWalkerNationId !== null ? nations[wt.whiteWalkerNationId] : undefined;
      if (wwN && wwN.alive) {
        wt.deadArmyStrength = Math.round(wwN.troops);
      }
      if (wt.phaseElapsedSec > 45) {
        wt.phase = 4;
        wt.phaseElapsedSec = 0;
        wt.phaseLabel = WINTER_PHASE_LABELS[4];
        this.addChronicle('winter', 'ice', WINTER_PHASE_LABELS[4], 'Surviving houses face the Great War. Mobilize Dragonglass Vanguards & dragons!');
      }
    } else if (wt.phase === 4) {
      wt.winterFrontYNorm = Math.min(0.92, wt.winterFrontYNorm + 0.002 * dt);
      if (wt.phaseElapsedSec > 40) {
        wt.phase = 5;
        wt.phaseElapsedSec = 0;
        wt.phaseLabel = WINTER_PHASE_LABELS[5];
        this.addChronicle('winter', 'gold', WINTER_PHASE_LABELS[5], 'Shatter the White Walkers and defeat the Night King to end the Long Night!');
      }
    } else if (wt.phase === 5) {
      const wwN = wt.whiteWalkerNationId !== null ? nations[wt.whiteWalkerNationId] : undefined;
      if (wwN && wwN.alive) {
        wt.deadArmyStrength = Math.round(wwN.troops);
        wt.nightKingHp = Math.max(0, Math.min(100, Math.round((wwN.pixels / Math.max(1, this.hooks.getTotalLandPixels() * 0.08)) * 100)));
      } else {
        this.triggerWinterAftermathVictory();
      }
      if (player && !player.alive) {
        wt.aftermathLost = true;
      }
    }
  }

  private triggerWinterAftermathVictory(): void {
    const wt = this.winterThreat;
    wt.phase = 6;
    wt.phaseLabel = WINTER_PHASE_LABELS[6];
    wt.aftermathWon = true;
    wt.nightKingAlive = false;
    this.season = 'summer';
    const playerId = this.hooks.getPlayerId();
    this.adjustPrestige(playerId, 1000, 'Hero of the Long Night');
    this.addChronicle('winter', 'gold', 'Dawn Breaks Across the Realm', 'The White Walkers are shattered! The Long Night ends in glory.');
    this.hooks.onBanner('The Long Night Is Over!', 'Victory against Winter Has Arrived!', 'gold', 6.0);
    if (this.config.campaignId === 'winter_has_arrived') {
      this.hooks.onCampaignVictory('Defeated the White Walkers and ended the Long Night!');
    }
  }

  private checkCampaignObjectives(): void {
    if (this.config.playMode !== 'campaign' || !this.config.campaignId) return;
    const camp = FANTASY_CAMPAIGNS.find((c) => c.id === this.config.campaignId);
    if (!camp) return;
    const pId = this.hooks.getPlayerId();
    const player = this.hooks.getNations()[pId];
    const pHs = this.houses.get(pId);
    if (!player || !pHs || !player.alive) return;
    const pct = (player.pixels / Math.max(1, this.hooks.getTotalLandPixels())) * 100;

    if (camp.id === 'seven_kingdoms') {
      if (pHs.isIronThroneHolder && !this.campaignObjectivesDone.includes('throne')) this.campaignObjectivesDone.push('throne');
      if (pHs.prestige >= 1200 && !this.campaignObjectivesDone.includes('prestige')) this.campaignObjectivesDone.push('prestige');
      if (pct >= 55 && !this.campaignObjectivesDone.includes('area')) this.campaignObjectivesDone.push('area');
      if (this.campaignObjectivesDone.length >= 3) {
        this.hooks.onCampaignVictory('United the Seven Kingdoms and secured the Iron Throne!');
      }
    } else if (camp.id === 'conquest_known_world') {
      const heldChokes = this.resolvedSeaChokepoints.filter((s) => s.ownerId === pId).length;
      if (heldChokes >= 3 && !this.campaignObjectivesDone.includes('chokes')) this.campaignObjectivesDone.push('chokes');
      if (pHs.prestige >= 1400 && !this.campaignObjectivesDone.includes('prestige')) this.campaignObjectivesDone.push('prestige');
      if (pct >= 45 && !this.campaignObjectivesDone.includes('area')) this.campaignObjectivesDone.push('area');
      if (this.campaignObjectivesDone.length >= 3) {
        this.hooks.onCampaignVictory('Conquered the Known World and dominated the seas!');
      }
    } else if (camp.id === 'age_of_dragons') {
      const dstone = this.holdingByDefId.get('dragonstone');
      if (dstone?.ownerId === pId && !this.campaignObjectivesDone.includes('dragonstone')) this.campaignObjectivesDone.push('dragonstone');
      const adultDragons = this.dragons.filter((d) => d.ownerId === pId && d.alive && d.size >= 1.1).length;
      if (adultDragons >= 2 && !this.campaignObjectivesDone.includes('dragons')) this.campaignObjectivesDone.push('dragons');
      if (pHs.isIronThroneHolder && pct >= 50 && !this.campaignObjectivesDone.includes('realm')) this.campaignObjectivesDone.push('realm');
      if (this.campaignObjectivesDone.length >= 3) {
        this.hooks.onCampaignVictory('Secured Targaryen-scale dragon supremacy across the realm!');
      }
    }
  }

  public getPrestigeRanking(): FantasyHouseState[] {
    return Array.from(this.houses.values()).sort((a, b) => b.prestige - a.prestige);
  }

  public getFactionDef(nationId: number) {
    const hs = this.houses.get(nationId);
    return hs ? FANTASY_FACTION_BY_ID[hs.factionId] : undefined;
  }

  /** Serializes fantasy state for versioned Fantasy save slots */
  public serializeState() {
    return {
      houses: Array.from(this.houses.entries()),
      holdings: this.holdings,
      sieges: Array.from(this.sieges.values()),
      dragons: this.dragons,
      treasury: this.treasury,
      marriages: this.marriages,
      smugglingRoutes: this.smugglingRoutes,
      season: this.season,
      seasonProgress: this.seasonProgress,
      winterThreat: this.winterThreat,
      chronicle: this.chronicle,
      campaignObjectivesDone: this.campaignObjectivesDone,
    };
  }

  /** Restores fantasy state from a saved snapshot */
  public restoreState(data: ReturnType<FantasyWorldEngine['serializeState']>): void {
    this.houses = new Map(data.houses);
    this.holdings = data.holdings;
    this.holdingByDefId = new Map(data.holdings.map((h) => [h.defId, h]));
    this.sieges = new Map(data.sieges.map((s) => [s.holdingDefId, s]));
    this.dragons = data.dragons;
    this.treasury = data.treasury;
    this.marriages = data.marriages;
    this.smugglingRoutes = data.smugglingRoutes;
    this.season = data.season;
    this.seasonProgress = data.seasonProgress;
    this.winterThreat = data.winterThreat;
    this.chronicle = data.chronicle;
    this.campaignObjectivesDone = data.campaignObjectivesDone;
  }
}

export { FANTASY_FACTIONS };
