import { BLITZ_COUNTRIES, hexToRgb, LANDMARKS, TRIBE_NAMES } from '../data/blitzCountries';
import { ADVANTAGE_POOL, BLITZ_ERAS, WORLD_EVENTS } from '../data/blitzEras';
import {
  BLITZ_COMBAT_CONFIG,
  BLITZ_GROWTH_CONFIG,
  BLITZ_PROTECTION_BY_DIFFICULTY,
  BLITZ_SIM_CONFIG,
  DEFAULT_ECONOMY_TUNING,
  DEFAULT_EXPANSION_CONTROLS,
  EXPANSION_DESIGNS,
  sanitizeAdvancedAIThreshold,
  sanitizeEconomyTuning,
} from '../config/blitzConfig';
import { generateBlitzMap, lonLatToPixel } from './blitzMap';
import { AttackMinHeap, waveCellNoise } from './attackHeap';
import { DiplomacyEngine } from './diplomacy/diplomacyEngine';
import { tileCost, WorldModel, type TileCostOut } from './ai/worldModel';
import { LightweightAIEngine, type LightweightBorderNeighbor, type LightweightPlanDecision } from './ai/lightweightAI';
import {
  AIDecisionScheduler,
  AIPriority,
  type AISchedulerJob,
  type AISchedulerMetrics,
} from './ai/aiScheduler';
import type { NationAIDecisionTrace } from './diplomacy/strategicAI';
import {
  AdvancedStrategicAI,
  getDoctrineModifiers,
  type AdvancedAIMetrics,
  type NationStrategicState,
} from './ai/advancedStrategicAI';
import {
  evaluateAllianceIntelligence,
  evaluateEconomicIntelligence,
  evaluatePeaceIntelligence,
  type Phase5Metrics,
} from './ai/diplomacyEconomyIntel';
import { SeaRouter } from './seaRoutes';
import { SeededRNG } from './rng';
import { soundEngine } from './sound';
import { getPlayableFantasyFactions, FANTASY_FACTION_BY_ID } from '../data/fantasy/factions';
import { FANTASY_SCENARIO_BY_ID } from '../data/fantasy/scenarios';
import { FANTASY_NEUTRAL_CLAN_ZONES } from '../data/fantasy/neutralClans';
import { FantasyWorldEngine } from './fantasy/fantasyEngine';
import { decodeOwnerGridRle, encodeOwnerGridRle } from './fantasy/fantasyStorage';
import type { FantasySaveSnapshot } from '../types/fantasy';
import type {
  AidTransferToast,
  CoalitionContributionRule,
  CoalitionPosture,
  CoalitionPurpose,
  DiplomaticProposal,
  TerminationApproach,
  TerminationOutcome,
  TreatyType,
} from '../types/diplomacy';
import type {
  AirPlaneUnit,
  BlitzConfig,
  BlitzMapData,
  BoatUnit,
  BuildingSlotId,
  CaptureTrailDot,
  EconomyTuningConfig,
  ExpansionControlsConfig,
  ExpansionDesignId,
  ExpansionWave,
  ExplosionFx,
  GameStage,
  GameplayMode,
  Landmark,
  MissileProjectile,
  Mission,
  Nation,
  NewsItem,
  PlacedBuilding,
  SupplyDrop,
  TacticalShockwaveFx,
  Tribe,
  WorldEventDef,
} from '../types/blitz';

export const OWNER_OCEAN = -2;
export const OWNER_FREE = -1;
export const OWNER_SCORCHED = -3;
// Tribe owners encoded as -(tribeId + 10)
export const tribeOwnerCode = (id: number) => -(id + 10);
export const decodeTribeId = (code: number) => -code - 10;

export class BlitzSimulation {
  public config: BlitzConfig;
  public readonly gameplayMode: GameplayMode;
  public map: BlitzMapData;
  public ownerGrid: Int16Array; // width * height
  public scorchTimer: Float32Array;
  public dirtyPixels: number[] = [];
  public dirtyFull = true;
  public readonly dirtyChunkSize = 128;
  public readonly dirtyChunksX: number;
  public readonly dirtyChunksY: number;
  public dirtyChunkFlags: Uint8Array;
  public dirtyChunkMinX: Uint16Array;
  public dirtyChunkMinY: Uint16Array;
  public dirtyChunkMaxX: Uint16Array;
  public dirtyChunkMaxY: Uint16Array;
  public dirtyChunkQueue: Int32Array;
  public dirtyChunkCount = 0;
  public mapRevision = 1;
  private readonly blkSize = 32;
  private readonly blkW: number;
  private readonly blkH: number;
  private blockMaskLo: Uint32Array;
  private blockMaskHi: Uint32Array;
  private blockSpecialMask: Uint8Array;

  public stage: GameStage = 'CHOOSING_START';
  public preMatchCountdown = 5.0;
  public protectionRemaining = 180; // Easy 5m, Normal 3m, Hard 2m, Expert 1m
  public elapsedSeconds = 0;
  public sendPercent = 0.1;
  public autoExpand = false;
  public autoExpandTimer = 0;

  public nations: Nation[] = [];
  public playerId = 0;
  public tribes: Tribe[] = [];
  public landmarks: Landmark[] = [];
  public buildings: PlacedBuilding[] = [];
  public waves: ExpansionWave[] = [];
  public boats: BoatUnit[] = [];
  public planes: AirPlaneUnit[] = [];
  public missiles: MissileProjectile[] = [];
  public explosions: ExplosionFx[] = [];
  public captureTrails: CaptureTrailDot[] = [];
  public shockwaves: TacticalShockwaveFx[] = [];
  public expansionDesign: ExpansionDesignId;
  public expansionControls: ExpansionControlsConfig;
  public supplyDrops: SupplyDrop[] = [];
  public missions: Mission[] = [];
  public news: NewsItem[] = [];
  public aidToasts: AidTransferToast[] = [];
  public aidLog: AidTransferToast[] = [];
  public unreadWorldDiploCount = 0;

  public upcomingEvent: { def: WorldEventDef; countdown: number } | null = null;
  public activeEvent: { def: WorldEventDef; remaining: number } | null = null;
  public eventTimer = 55;
  public supplyDropTimer = 45;
  public emergencyTroopsCooldownRemaining = 0;
  public emergencyTroopsUses = 0;
  public economyTuning: EconomyTuningConfig = { ...DEFAULT_ECONOMY_TUNING };

  public winnerId: number | null = null;
  public winReason: string | null = null;
  public isSpectating = false;
  public banner: { title: string; subtitle: string; tone: 'gold' | 'green' | 'purple'; timer: number } | null = null;

  public activeBuildSlot: BuildingSlotId | null = null;
  public severalBuildMode = false;
  public tipText: string | null = null;
  public tipDismissed = false;

  public diplomacy: DiplomacyEngine;
  public seaRouter: SeaRouter;
  public worldModel!: WorldModel;
  public fantasy: FantasyWorldEngine | null = null;
  private fantasyFactionIdByNationId: Map<number, string> = new Map();
  private tileCostScratch: TileCostOut = { troopCost: 0, defenderLoss: 0 };
  private buildingAtCell: Map<number, PlacedBuilding> = new Map();
  private waveQueues: Map<number, { heap: AttackMinHeap; seen: Set<number>; pocketSeeds?: number[] }> = new Map();
  private holePassTick = 0;
  private heapPopOut = { cell: 0, priority: 0, depth: 0 };
  private directionalWars: Map<string, number> = new Map(); // "${attackerId}>${defenderId}" -> lastTimestamp
  private lastCellLostTime: Map<number, number> = new Map(); // defenderId -> last cell loss timestamp
  private pendingDeaths: Map<number, number> = new Map(); // deadNationId -> killerId (-1 if none)
  private suppressSetOwnerDeath = false;
  public pendingAttackWarnings: Array<{
    attackerId: number;
    attackerName: string;
    attackerColor: string;
    tx: number;
    ty: number;
    percent: number;
    kind: 'land' | 'naval';
    launchAt: number;
    warnedAt: number;
  }> = [];
  private lastWarnedAttackLaunch: Map<number, number> = new Map(); // attackerId -> elapsedSeconds
  private playerAttackedNations: Set<number> = new Set(); // nations attacked by the player (no 10s warning needed)
  private readonly attackWarningLeadSec = 10;
  private rng: SeededRNG;
  private nextId = 1;
  private econTimer = 0;
  private diploTickTimer = 0;
  private worldModelTimer = 0;
  private advancedAIState: {
    initialized: boolean;
    modeTag: 'advanced';
    engine: AdvancedStrategicAI;
  } | null = null;
  public advancedAIActivationThreshold: number;
  public readonly lightweightAI = new LightweightAIEngine();
  public readonly aiScheduler = new AIDecisionScheduler();
  private tier2ActiveNations = new Set<number>();
  private eligibleMajorPowers = new Set<number>();
  private survivingMajorPowerCount = 0;
  private lastClassifiedAliveCount = -1;
  private majorPowerClassifyTimer = 0;
  private nextTier2PromotionAt = 0;
  private lastLossAlertPx: Map<number, number> = new Map();
  private readonly drainedJobsScratch: AISchedulerJob[] = [];
  private readonly lwNeighborsScratch: LightweightBorderNeighbor[] = [];
  private cachedBuildCountByOwner: Map<number, number> = new Map();
  private cachedBuildCountAt = -999;
  private inInstantReact = false;
  private aiLastReinforceTime: Map<number, number> = new Map();
  private aiLastMissileTime: Map<number, number> = new Map();
  private labelsDirty = true;
  private clashFxTimer = 0;
  private clashBurstAccum: Map<string, number> = new Map();
  private lccStride = 4;
  private lccW = 0;
  private lccH = 0;
  private lccVisited: Uint8Array = new Uint8Array(0);
  private lccQueue: Int32Array = new Int32Array(0);
  private freeCompSize: Int32Array = new Int32Array(0);
  private pocketStamp: Int32Array = new Int32Array(0);
  private pocketStampToken = 0;
  private pocketBfsQueue: Int32Array = new Int32Array(512);
  private capturedThisTick: number[] = [];
  private holeSealQueue: Int32Array = new Int32Array(65536);
  private freeLandClusters: Array<{ x: number; y: number; pixels: number; shorePoints: Array<[number, number]> }> = [];
  private freeCompTimer = 0;
  private darkHorseTimer = 38;
  private superpowerTradeTimer = 4;
  private aiNavalTimer: Map<number, number> = new Map();
  private playerWasSuperpower = false;
  private announcedSuperpowers: Set<number> = new Set();
  private borderNeighborPairs: Set<string> = new Set();
  private borderContacts: Map<number, Map<number, [number, number]>> = new Map();
  private borderScanTimer = 0;
  private returningTroops: Map<number, number> = new Map();
  private waveLastReinforceTime: Map<number, number> = new Map();
  private scorchedCells: number[] = [];
  private landmassOwnedCounts: Int32Array = new Int32Array(0);
  private landmassController: Int16Array = new Int16Array(0);
  private landmassCount = 0;
  private landmassInitialized = false;
  private uiNotify?: () => void;

  constructor(config: BlitzConfig, uiNotify?: () => void, preloadedMap?: BlitzMapData) {
    const mode: GameplayMode = config.gameplayMode === 'advanced' ? 'advanced' : 'classic';
    this.gameplayMode = mode;
    this.advancedAIActivationThreshold = sanitizeAdvancedAIThreshold(config.advancedAIActivationThreshold);
    this.expansionDesign = config.expansionDesign ?? 'balanced_tide';
    this.expansionControls = {
      ...DEFAULT_EXPANSION_CONTROLS,
      ...(config.expansionControls ?? {}),
    };
    this.economyTuning = sanitizeEconomyTuning(config.economyTuning ?? config.fantasyConfig?.economyTuning);
    if (typeof config.autoExpand === 'boolean') {
      this.autoExpand = config.autoExpand;
    }
    if (typeof config.sendPercent === 'number' && Number.isFinite(config.sendPercent)) {
      this.sendPercent = Math.max(0.05, Math.min(1.0, config.sendPercent));
    }
    this.config = {
      ...config,
      gameplayMode: mode,
      advancedAIActivationThreshold: this.advancedAIActivationThreshold,
      expansionDesign: this.expansionDesign,
      expansionControls: { ...this.expansionControls },
      economyTuning: { ...this.economyTuning },
      autoExpand: this.autoExpand,
      sendPercent: this.sendPercent,
    };
    this.advancedAIState =
      mode === 'advanced'
        ? {
            initialized: true,
            modeTag: 'advanced',
            engine: new AdvancedStrategicAI(),
          }
        : null;
    this.uiNotify = uiNotify;
    this.rng = new SeededRNG(config.seed + 1337);
    this.map = preloadedMap ?? generateBlitzMap(config.mapRegion, config.worldSize, config.seed);
    const seaCell = Math.max(4, Math.round(this.map.width / 260));
    this.seaRouter = new SeaRouter(this.map, seaCell);

    const total = this.map.width * this.map.height;
    this.dirtyChunksX = Math.ceil(this.map.width / this.dirtyChunkSize);
    this.dirtyChunksY = Math.ceil(this.map.height / this.dirtyChunkSize);
    const totalChunks = this.dirtyChunksX * this.dirtyChunksY;
    this.dirtyChunkFlags = new Uint8Array(totalChunks);
    this.dirtyChunkMinX = new Uint16Array(totalChunks);
    this.dirtyChunkMinY = new Uint16Array(totalChunks);
    this.dirtyChunkMaxX = new Uint16Array(totalChunks);
    this.dirtyChunkMaxY = new Uint16Array(totalChunks);
    this.dirtyChunkQueue = new Int32Array(totalChunks);
    this.blkW = Math.ceil(this.map.width / this.blkSize);
    this.blkH = Math.ceil(this.map.height / this.blkSize);
    const blkTotal = this.blkW * this.blkH;
    this.blockMaskLo = new Uint32Array(blkTotal);
    this.blockMaskHi = new Uint32Array(blkTotal);
    this.blockSpecialMask = new Uint8Array(blkTotal);
    this.ownerGrid = new Int16Array(total);
    this.scorchTimer = new Float32Array(total);
    this.lccStride = Math.max(3, Math.floor(this.map.width / 320));
    this.lccW = Math.ceil(this.map.width / this.lccStride);
    this.lccH = Math.ceil(this.map.height / this.lccStride);
    this.lccVisited = new Uint8Array(this.lccW * this.lccH);
    this.lccQueue = new Int32Array(this.lccW * this.lccH);
    this.freeCompSize = new Int32Array(this.lccW * this.lccH);
    this.pocketStamp = new Int32Array(total);
    this.pocketStampToken = 0;
    for (let i = 0; i < total; i++) {
      const ov = this.map.terrain[i] === 0 ? OWNER_OCEAN : OWNER_FREE;
      this.ownerGrid[i] = ov;
      if (ov === OWNER_FREE) {
        const x = i % this.map.width;
        const y = (i / this.map.width) | 0;
        this.blockSpecialMask[(y >> 5) * this.blkW + (x >> 5)] |= 1;
      }
    }

    // Protection timer scaled by difficulty (from centralized config)
    this.protectionRemaining = BLITZ_PROTECTION_BY_DIFFICULTY[config.difficulty] ?? 180;
    const isClassicAllianceRules = mode === 'classic' && config.universeMode !== 'fantasy';

    this.diplomacy = new DiplomacyEngine(
      config.seed,
      {
        getTotalLandPixels: () => this.map.totalLandPixels,
        getActiveWarsWith: (nid) => this.getActiveWarsWith(nid),
        isUnderAttack: (nid) => this.isNationUnderAttack(nid),
        isNeighbor: (a, b) => this.areNationsNeighbors(a, b),
        getProtectionRemaining: () => this.protectionRemaining,
        transferTroops: (fromId, toId, amount, purpose) => this.executeDiplomaticTroopTransfer(fromId, toId, amount, purpose),
        returnTroops: (fromId, toId, amount) => this.executeDiplomaticTroopReturn(fromId, toId, amount),
        setPeaceTruce: (aId, bId) => {
          this.cancelHostilities(aId, bId);
        },
        cancelHostilities: (aId, bId) => {
          this.cancelHostilities(aId, bId);
        },
        hasBunkerBonus: (nid) =>
          this.buildings.some((b) => b.ownerId === nid && (b.type === 'bunker' || b.type === 'sam')),
        onEvent: (evt) => {
          // Strict separation: treaties, alliances, coalitions, warnings & threats between OTHER nations
          // excluding the player stay INSIDE the organized Notifications Hub — never spamming the main map!
          const involvesPlayer =
            evt.initiatorId === this.playerId || evt.targetIds.includes(this.playerId);
          if (!involvesPlayer) {
            this.unreadWorldDiploCount++;
            return;
          }
          // Player-relevant events: log gently without cluttering the center screen
          const init = this.nations[evt.initiatorId];
          this.addNews(evt.message, evt.tone, init?.x, init?.y, 'player');
          if (evt.type === 'alliance_violated') {
            this.showBanner('Treaty Betrayed', evt.message, 'purple', 3.4);
          } else if (evt.type === 'alliance_renewed') {
            this.showBanner('Alliance Renewed', evt.message, 'gold', 3.0);
          } else if (evt.type === 'alliance_expired') {
            this.showBanner('Alliance Expired', evt.message, 'purple', 3.0);
          }
        },
        onPlayerProposal: () => {
          // Incoming offers render as interactive 5-second on-screen cards with Accept/Decline
          // and auto-move into the Notifications tab if untouched!
          soundEngine.playSelect();
          this.uiNotify?.();
        },
        onAidTransfer: (fromId, toId, amount, purpose) => {
          const isReceive = toId === this.playerId;
          const isSend = fromId === this.playerId;
          if (!isReceive && !isSend) return;
          const toast: AidTransferToast = {
            id: this.nextId++,
            kind: isReceive ? 'troops_received' : 'troops_sent',
            fromId,
            toId,
            amount,
            purpose,
            timestamp: this.elapsedSeconds,
            timer: 5.5,
          };
          this.aidToasts.unshift(toast);
          if (this.aidToasts.length > 4) this.aidToasts.pop();
          this.aidLog.unshift({ ...toast });
          if (this.aidLog.length > 40) this.aidLog.pop();
          this.uiNotify?.();
        },
        onlyPlayerCanSendTroops: true,
        onlyPlayerCanBreakAlliance: isClassicAllianceRules,
        getAllianceDurationSec: () =>
          isClassicAllianceRules
            ? Math.max(60, Math.min(900, Math.round(this.config.allianceDurationSec ?? 180)))
            : null,
        allianceRenewalWindowSec: 50,
      },
      {
        enabled: config.diplomacyRandomnessEnabled ?? true,
        scale: config.diplomacyRandomnessScale ?? 1.0,
      }
    );

    const isFantasy = config.universeMode === 'fantasy' && !!config.fantasyConfig && !!preloadedMap;
    if (isFantasy && config.fantasyConfig) {
      this.fantasy = new FantasyWorldEngine(config.fantasyConfig, {
        getMapWidth: () => this.map.width,
        getMapHeight: () => this.map.height,
        getTotalLandPixels: () => this.map.totalLandPixels,
        getElapsedSeconds: () => this.elapsedSeconds,
        getNations: () => this.nations,
        getPlayerId: () => this.playerId,
        getBuildings: () => this.buildings,
        getOwnerAt: (x, y) => {
          const cx = Math.max(0, Math.min(this.map.width - 1, Math.floor(x)));
          const cy = Math.max(0, Math.min(this.map.height - 1, Math.floor(y)));
          return this.ownerGrid[cy * this.map.width + cx];
        },
        getTerrainAt: (x, y) => {
          const cx = Math.max(0, Math.min(this.map.width - 1, Math.floor(x)));
          const cy = Math.max(0, Math.min(this.map.height - 1, Math.floor(y)));
          return this.map.terrain[cy * this.map.width + cx];
        },
        spawnExplosion: (x, y, radius, color, text) => {
          this.explosions.push({
            id: this.nextId++,
            x,
            y,
            radius,
            age: 0,
            duration: 1.1,
            color,
            text,
          });
        },
        spawnWhiteWalkerNation: () => this.spawnWhiteWalkerNation(),
        damageNationAt: (targetNationId, x, y, radius, troopDmg, attackerId) =>
          this.damageNationAt(targetNationId, x, y, radius, troopDmg, attackerId),
        onDiplomacyAlliance: (aId, bId) => {
          const a = this.nations[aId];
          const b = this.nations[bId];
          if (!a || !b || !a.alive || !b.alive) return;
          if (!a.allies.includes(bId)) a.allies.push(bId);
          if (!b.allies.includes(aId)) b.allies.push(aId);
          const ra = this.diplomacy.getRelation(aId, bId);
          const rb = this.diplomacy.getRelation(bId, aId);
          ra.trust = Math.min(100, ra.trust + 35);
          rb.trust = Math.min(100, rb.trust + 35);
          ra.hostility = Math.max(0, ra.hostility - 45);
          rb.hostility = Math.max(0, rb.hostility - 45);
          ra.status = 'allied';
          rb.status = 'allied';
        },
        onDiplomacyHostility: (aId, bId) => {
          const ra = this.diplomacy.getRelation(aId, bId);
          const rb = this.diplomacy.getRelation(bId, aId);
          ra.hostility = Math.min(100, ra.hostility + 60);
          rb.hostility = Math.min(100, rb.hostility + 60);
          ra.trust = Math.max(0, ra.trust - 30);
          rb.trust = Math.max(0, rb.trust - 30);
        },
        onBoostTrust: (aId, bId, amount) => {
          const ra = this.diplomacy.getRelation(aId, bId);
          const rb = this.diplomacy.getRelation(bId, aId);
          ra.trust = Math.max(0, Math.min(100, ra.trust + amount));
          rb.trust = Math.max(0, Math.min(100, rb.trust + amount));
        },
        onBanner: (title, subtitle, tone, dur = 3.8) => this.showBanner(title, subtitle, tone, dur),
        onCampaignVictory: (reason) => {
          if (this.stage === 'PLAYING' && this.winnerId === null) {
            this.winnerId = this.playerId;
            this.winReason = reason;
            this.stage = 'GAME_OVER';
            soundEngine.playVictory();
            this.uiNotify?.();
          }
        },
        onNotify: () => this.uiNotify?.(),
      });
      this.spawnFantasyNations();
      this.spawnFantasyNeutralClans();
    } else {
      this.spawnLandmarks();
      this.spawnNations();
      this.spawnTribes();
    }
    this.initLandmassTracking();
    this.recomputeAllLabelAnchors();
    this.recomputeFreeLandComponents();
    this.diplomacy.initNations(this.nations);
    if (this.fantasy) {
      this.fantasy.initializeWorld(this.nations, this.fantasyFactionIdByNationId);
    }
    this.worldModel = new WorldModel({
      map: this.map,
      config: this.config,
      ownerGrid: this.ownerGrid,
      nations: this.nations,
      buildings: this.buildings,
      waves: this.waves,
      elapsedSeconds: 0,
      getSlotRadius: (slot) => this.getSlotRadius(slot),
      isSameOrAllied: (aId, bId) => this.isSameOrAllied(aId, bId),
      isTruceActive: (aId, bId) => this.diplomacy.isTruceActive(aId, bId, this.elapsedSeconds),
      getActiveWarsWith: (nid) => this.getActiveWarsWith(nid),
      getRelationStats: (fromId, toId) => {
        const r = this.diplomacy.getRelation(fromId, toId);
        return { hostility: r.hostility, trust: r.trust };
      },
      getProfile: (nid) => this.diplomacy.getProfile(nid),
      getIncomingHostileTroops: (attackerId, targetId) => this.getIncomingHostileTroops(attackerId, targetId),
      getRecentExpansionRate: (nid) => this.getRecentExpansionRate(nid),
    });
    if (this.advancedAIState) {
      const engine = this.advancedAIState.engine;
      this.diplomacy.setAdvancedPolicy({
        evaluateAlliance: (ctx) => {
          const st = engine.getNationState(ctx.receiver.id);
          const mods = getDoctrineModifiers(this.diplomacy.getProfile(ctx.receiver.id));
          const propNation = this.nations[ctx.proposer.id];
          const isSuper = !!propNation && (!!propNation.isSuperpower || propNation.pixels > this.map.totalLandPixels * 0.14);
          return evaluateAllianceIntelligence(
            {
              receiverId: ctx.receiver.id,
              proposerId: ctx.proposer.id,
              kind: ctx.kind,
              receiverTroops: ctx.receiver.troops,
              receiverTroopCap: ctx.receiver.troopCap,
              proposerTroops: ctx.proposer.troops,
              proposerTroopCap: ctx.proposer.troopCap,
              proposerReputation: ctx.proposerReputation,
              betrayalCount: ctx.betrayalCount,
              allianceAcceptPenalty: ctx.allianceAcceptPenalty,
              hostility: ctx.hostility,
              trust: ctx.trust,
              receiverWars: ctx.receiverWars,
              proposerWars: ctx.proposerWars,
              proposerAlliedWithEnemy: ctx.proposerAlliedWithEnemy,
              commonEnemyCount: ctx.commonEnemyCount,
              isUnderAttack: ctx.isUnderAttack,
              isSuperpowerThreatProposer: isSuper,
              activeCampaignTargetId: st?.campaign?.targetId ?? null,
              objective: st?.objective ?? null,
              topThreatId: st?.topThreatId ?? null,
              topThreatScore: st?.topThreat ?? 0,
              mods,
              baseScore: ctx.baseScore,
              baseAccept: ctx.baseAccept,
            },
            engine.phase5Metrics
          );
        },
        evaluatePeace: (ctx) => {
          const st = engine.getNationState(ctx.target.id);
          const mods = getDoctrineModifiers(this.diplomacy.getProfile(ctx.target.id));
          const campOpp = st?.campaign
            ? st.cachedOpportunities.find((o) => o.foeId === ctx.offerer.id) ?? null
            : null;
          return evaluatePeaceIntelligence(
            {
              targetId: ctx.target.id,
              offererId: ctx.offerer.id,
              targetTroops: ctx.target.troops,
              targetTroopCap: ctx.target.troopCap,
              offererTroops: ctx.offerer.troops,
              targetPixels: ctx.target.pixels,
              offererPixels: ctx.offerer.pixels,
              targetActiveWars: ctx.targetActiveWars,
              offererActiveWars: ctx.offererActiveWars,
              isUnderAttack: ctx.isUnderAttack,
              objective: st?.objective ?? null,
              campaign: st?.campaign ?? null,
              campaignWinProb: campOpp ? campOpp.forecast.winProbability : null,
              topThreatId: st?.topThreatId ?? null,
              topThreatScore: st?.topThreat ?? 0,
              peaceBreaks: ctx.peaceBreaks,
              mods,
            },
            engine.phase5Metrics
          );
        },
      });
    }
    this.initMissions();
    this.updateMajorPowerClassification();
    this.dirtyFull = true;
  }

  private warPairKey(a: number, b: number): string {
    return a < b ? `${a}:${b}` : `${b}:${a}`;
  }

  private dirWarKey(attackerId: number, defenderId: number): string {
    return `${attackerId}>${defenderId}`;
  }

  private recordWarActivity(attackerId: number, defenderId: number): void {
    if (attackerId < 0 || defenderId < 0 || attackerId === defenderId) return;
    this.directionalWars.set(this.dirWarKey(attackerId, defenderId), this.elapsedSeconds);
    this.lastCellLostTime.set(defenderId, this.elapsedSeconds);
  }

  private getActiveWarsWith(nationId: number): number[] {
    const partners = new Set<number>();
    for (const [k, lastTs] of this.directionalWars.entries()) {
      if (this.elapsedSeconds - lastTs > 28) continue;
      const sep = k.indexOf('>');
      if (sep <= 0) continue;
      const atk = Number(k.slice(0, sep));
      const def = Number(k.slice(sep + 1));
      if (atk === nationId && this.nations[def]?.alive) partners.add(def);
      else if (def === nationId && this.nations[atk]?.alive) partners.add(atk);
    }
    return Array.from(partners);
  }

  private isPointNearOwner(px: number, py: number, targetOwnerId: number, radius = 4): boolean {
    const { width, height } = this.map;
    const cx = Math.max(0, Math.min(width - 1, Math.floor(px)));
    const cy = Math.max(0, Math.min(height - 1, Math.floor(py)));
    if (this.ownerGrid[cy * width + cx] === targetOwnerId) return true;
    const r = Math.max(1, Math.ceil(radius));
    const r2 = radius * radius;
    const step = Math.max(1, Math.floor(r / 4));
    for (let y = Math.max(0, cy - r); y <= Math.min(height - 1, cy + r); y += step) {
      const row = y * width;
      for (let x = Math.max(0, cx - r); x <= Math.min(width - 1, cx + r); x += step) {
        if ((x - px) ** 2 + (y - py) ** 2 <= r2 && this.ownerGrid[row + x] === targetOwnerId) {
          return true;
        }
      }
    }
    return false;
  }

  public isNationUnderAttack(nationId: number): boolean {
    // 1. Active hostile wave targeting me
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      if (w.active && w.targetId === nationId && w.troops > 0 && w.ownerId !== nationId) {
        return true;
      }
    }
    // 2. Inbound non-returning hostile transport boat targeting me
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      if (b.isTrade || b.isWarship || b.returningHome || b.ownerId === nationId || b.troops <= 0) continue;
      if (b.targetOwnerId === nationId || this.isPointNearOwner(b.targetX, b.targetY, nationId, 4)) {
        return true;
      }
    }
    // 3. Inbound missile/nuke/MIRV targeting me
    for (let i = 0; i < this.missiles.length; i++) {
      const m = this.missiles[i];
      if (m.ownerId === nationId) continue;
      if (m.targetOwnerId === nationId || this.isPointNearOwner(m.targetX, m.targetY, nationId, m.radius)) {
        return true;
      }
    }
    // 4. Lost territory cells to an enemy within the last N seconds (8s)
    const lastLoss = this.lastCellLostTime.get(nationId);
    if (lastLoss !== undefined && this.elapsedSeconds - lastLoss <= 8) {
      return true;
    }
    return false;
  }

  public isSameOrAllied(aId: number, bId: number): boolean {
    if (aId === bId) return true;
    if (aId < 0 || bId < 0) return false;
    const a = this.nations[aId];
    const b = this.nations[bId];
    if (a && a.allies.includes(bId)) return true;
    if (b && b.allies.includes(aId)) return true;
    return this.diplomacy.hasTreaty(aId, bId, ['defensive_alliance', 'offensive_alliance', 'protectorate']);
  }

  public canHarm(attackerId: number, targetId: number): { ok: boolean; reason?: string } {
    const atk = this.nations[attackerId];
    if (!atk || !atk.alive || this.pendingDeaths.has(attackerId)) {
      return { ok: false, reason: 'attacker is eliminated' };
    }
    if (targetId === OWNER_OCEAN) {
      return { ok: false, reason: 'cannot target ocean' };
    }
    if (targetId === attackerId) {
      return { ok: false, reason: 'cannot attack own territory' };
    }
    if (targetId < 0) {
      return { ok: true };
    }
    const def = this.nations[targetId];
    if (!def || !def.alive || this.pendingDeaths.has(targetId)) {
      return { ok: false, reason: 'target nation is eliminated' };
    }
    if (this.protectionRemaining > 0) {
      return { ok: false, reason: 'protection period is active' };
    }
    if (this.isSameOrAllied(attackerId, targetId)) {
      return { ok: false, reason: 'target is an ally' };
    }
    if (this.diplomacy.isTruceActive(attackerId, targetId, this.elapsedSeconds)) {
      return { ok: false, reason: 'active peace treaty or truce' };
    }
    return { ok: true };
  }

  public cancelHostilities(aId: number, bId: number): void {
    this.directionalWars.delete(this.dirWarKey(aId, bId));
    this.directionalWars.delete(this.dirWarKey(bId, aId));
    if (aId === this.playerId) {
      this.playerAttackedNations.delete(bId);
      this.lastWarnedAttackLaunch.delete(bId);
      this.pendingAttackWarnings = this.pendingAttackWarnings.filter((w) => w.attackerId !== bId);
    } else if (bId === this.playerId) {
      this.playerAttackedNations.delete(aId);
      this.lastWarnedAttackLaunch.delete(aId);
      this.pendingAttackWarnings = this.pendingAttackWarnings.filter((w) => w.attackerId !== aId);
    }

    // 1. Recall both sides' active waves through returningTroops
    for (let wi = this.waves.length - 1; wi >= 0; wi--) {
      const w = this.waves[wi];
      if ((w.ownerId === aId && w.targetId === bId) || (w.ownerId === bId && w.targetId === aId)) {
        const owner = this.nations[w.ownerId];
        if (owner && owner.alive && w.troops > 0) {
          this.queueReturningTroops(owner.id, w.troops);
        }
        w.active = false;
        w.troops = 0;
        this.waveQueues.delete(w.id);
        this.waveLastReinforceTime.delete(w.id);
        this.waves.splice(wi, 1);
      }
    }

    // 2. Turn transport boats around safely back to origin
    for (const b of this.boats) {
      if (b.isTrade || b.isWarship || b.returningHome) continue;
      const otherId = b.ownerId === aId ? bId : b.ownerId === bId ? aId : -1;
      if (otherId < 0) continue;
      const targetsOther =
        b.targetOwnerId === otherId || this.isPointNearOwner(b.targetX, b.targetY, otherId, 6);
      if (!targetsOther) continue;

      b.returningHome = true;
      b.targetOwnerId = b.ownerId;
      const rev: [number, number][] = [[b.x, b.y]];
      if (b.waypoints && b.waypoints.length >= 2) {
        const passedIdx = Math.max(0, Math.min(b.waypoints.length - 1, (b.waypointIdx ?? 1) - 1));
        for (let k = passedIdx; k >= 0; k--) {
          rev.push([b.waypoints[k][0], b.waypoints[k][1]]);
        }
      } else {
        rev.push([b.startX, b.startY]);
      }
      if (rev.length === 1) rev.push([b.startX, b.startY]);
      b.waypoints = rev;
      b.waypointIdx = 1;
      b.progress = 0;
      b.targetX = b.startX;
      b.targetY = b.startY;
      b.heading = Math.atan2(rev[1][1] - b.y, rev[1][0] - b.x);
    }

    // 3. Cancel paratrooper planes not yet landed
    for (let pi = this.planes.length - 1; pi >= 0; pi--) {
      const p = this.planes[pi];
      const otherId = p.ownerId === aId ? bId : p.ownerId === bId ? aId : -1;
      if (otherId < 0) continue;
      if (p.targetOwnerId === otherId || this.isPointNearOwner(p.targetX, p.targetY, otherId, 6)) {
        this.planes.splice(pi, 1);
      }
    }

    // 4. Cancel missiles/nukes/MIRVs not yet landed
    for (let mi = this.missiles.length - 1; mi >= 0; mi--) {
      const m = this.missiles[mi];
      const otherId = m.ownerId === aId ? bId : m.ownerId === bId ? aId : -1;
      if (otherId < 0) continue;
      if (m.targetOwnerId === otherId || this.isPointNearOwner(m.targetX, m.targetY, otherId, m.radius)) {
        this.missiles.splice(mi, 1);
      }
    }
  }

  private areNationsNeighbors(aId: number, bId: number): boolean {
    const a = this.nations[aId];
    const b = this.nations[bId];
    if (!a || !b || !a.alive || !b.alive) return false;
    if (this.borderNeighborPairs.has(this.warPairKey(aId, bId))) return true;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const threshold = this.map.width * 0.16;
    return dist <= threshold;
  }

  private refreshBorderAdjacency(): void {
    const { width, height } = this.map;
    const step = Math.max(2, Math.floor(width / 340));
    this.borderNeighborPairs.clear();
    this.borderContacts.clear();

    const recordPair = (a: number, b: number, ax: number, ay: number, bx: number, by: number) => {
      if (a < 0 || b < 0 || a === b) return;
      if (!this.nations[a]?.alive || !this.nations[b]?.alive) return;
      this.borderNeighborPairs.add(this.warPairKey(a, b));
      let mA = this.borderContacts.get(a);
      if (!mA) {
        mA = new Map();
        this.borderContacts.set(a, mA);
      }
      if (!mA.has(b)) mA.set(b, [bx, by]);
      let mB = this.borderContacts.get(b);
      if (!mB) {
        mB = new Map();
        this.borderContacts.set(b, mB);
      }
      if (!mB.has(a)) mB.set(a, [ax, ay]);
    };

    for (let y = 1; y < height - step; y += step) {
      const row = y * width;
      for (let x = 1; x < width - step; x += step) {
        const i = row + x;
        const o = this.ownerGrid[i];
        if (o < 0) continue;
        const or = this.ownerGrid[i + step];
        if (or >= 0 && or !== o) {
          recordPair(o, or, x, y, x + step, y);
        }
        const od = this.ownerGrid[i + step * width];
        if (od >= 0 && od !== o) {
          recordPair(o, od, x, y, x, y + step);
        }
      }
    }
  }

  private executeDiplomaticTroopTransfer(fromId: number, toId: number, amount: number, purpose: string): number {
    const from = this.nations[fromId];
    const to = this.nations[toId];
    if (!from || !to || !from.alive || !to.alive) return 0;
    if (!from.isPlayer) return 0;
    const actual = Math.min(Math.floor(from.troops * 0.45), Math.max(0, Math.floor(amount)));
    if (actual <= 0) return 0;
    from.troops = Math.max(0, from.troops - actual);
    this.queueReturningTroops(to.id, actual);
    this.explosions.push({
      id: this.nextId++,
      x: to.x,
      y: to.y,
      radius: 14,
      age: 0,
      duration: 1.2,
      color: '#38BDF8',
      text: `+${Math.round(actual / 1000)}K (${purpose === 'capital_defense' ? 'Aid' : 'Allies'})`,
    });
    return actual;
  }

  private queueReturningTroops(nationId: number, amount: number): void {
    if (amount <= 0) return;
    const n = this.nations[nationId];
    if (!n || !n.alive) return;
    this.returningTroops.set(nationId, (this.returningTroops.get(nationId) || 0) + amount);
  }

  private stepReturningTroops(dt: number): void {
    if (this.returningTroops.size === 0) return;
    for (const [nid, pool] of this.returningTroops.entries()) {
      const n = this.nations[nid];
      if (!n || !n.alive || pool <= 0.5) {
        this.returningTroops.delete(nid);
        continue;
      }
      const maxCap = n.troopCap * 1.08;
      const headroom = Math.max(0, maxCap - n.troops);
      if (headroom <= 0) {
        continue;
      }
      const flow = Math.min(pool, Math.max(180, pool * 1.9) * dt);
      const accepted = Math.min(flow, headroom);
      n.troops += accepted;
      const rem = pool - accepted;
      if (rem <= 0.5) {
        this.returningTroops.delete(nid);
      } else {
        this.returningTroops.set(nid, rem);
      }
    }
  }

  private executeDiplomaticTroopReturn(fromId: number, toId: number, amount: number): number {
    const from = this.nations[fromId];
    const to = this.nations[toId];
    if (!from || !from.alive) return 0;
    const availableFromHost = to && to.alive ? Math.min(Math.floor(to.troops * 0.55), amount) : amount;
    if (to && to.alive) to.troops = Math.max(0, to.troops - availableFromHost);
    this.queueReturningTroops(from.id, availableFromHost);
    return availableFromHost;
  }

  private addNews(
    text: string,
    tone: NewsItem['tone'] = 'info',
    x?: number,
    y?: number,
    category: NewsItem['category'] = 'player'
  ): void {
    this.news.unshift({ id: this.nextId++, text, tone, x, y, age: 0, category });
    if (this.news.length > 6) this.news.pop();
  }

  public getOnScreenProposals(): DiplomaticProposal[] {
    return this.diplomacy.proposals.filter(
      (p) =>
        p.toId === this.playerId &&
        p.status === 'pending' &&
        !p.filedInInbox &&
        (p.toastRemaining ?? 0) > 0
    );
  }

  public dismissProposalToInbox(proposalId: number): void {
    const p = this.diplomacy.proposals.find((x) => x.id === proposalId);
    if (p) {
      p.toastRemaining = 0;
      p.filedInInbox = true;
      this.uiNotify?.();
    }
  }

  public clearUnreadWorldDiplo(): void {
    this.unreadWorldDiploCount = 0;
    this.uiNotify?.();
  }

  public getEconomicCoalitionBonus(nationId: number): number {
    let bonus = 1.0;
    for (const c of this.diplomacy.coalitions) {
      if (!c.active || c.purpose !== 'economic' || !c.memberIds.includes(nationId)) continue;
      const memberFactor = Math.min(0.22, 0.06 + Math.max(0, c.memberIds.length - 1) * 0.04);
      bonus += memberFactor * (c.contributionRule === 'mandatory' ? 1.25 : 1.0);
    }
    return bonus;
  }

  public createPlayerCoalition(opts: {
    name: string;
    purpose: CoalitionPurpose;
    posture: CoalitionPosture;
    contributionRule: CoalitionContributionRule;
    targetId?: number;
    mandatoryTroopPct?: number;
    mandatoryGoldAmt?: number;
    inviteIds?: number[];
  }): void {
    const player = this.getPlayer();
    if (!player) return;
    const c = this.diplomacy.createCustomCoalition(player, opts, this.nations, this.elapsedSeconds);
    this.showBanner('Coalition Formed', `${c.name} (${c.memberIds.length} member${c.memberIds.length === 1 ? '' : 's'})`, 'gold', 3.4);
    soundEngine.playTech();
    this.recomputeNationRates(player);
    this.uiNotify?.();
  }

  public joinCoalition(coalitionId: number): boolean {
    const player = this.getPlayer();
    if (!player) return false;
    const ok = this.diplomacy.joinCoalition(player, coalitionId, this.nations, this.elapsedSeconds);
    if (ok) {
      soundEngine.playTech();
      this.recomputeNationRates(player);
      this.uiNotify?.();
    }
    return ok;
  }

  public leaveCoalition(coalitionId: number): boolean {
    const player = this.getPlayer();
    if (!player) return false;
    const ok = this.diplomacy.leaveCoalition(player, coalitionId, this.elapsedSeconds);
    if (ok) {
      this.recomputeNationRates(player);
      this.uiNotify?.();
    }
    return ok;
  }

  public contributeToCoalition(coalitionId: number, mode: 'troops' | 'gold'): boolean {
    const player = this.getPlayer();
    const c = this.diplomacy.coalitions.find((x) => x.id === coalitionId && x.active);
    if (!player || !c || !c.memberIds.includes(player.id)) return false;
    if (mode === 'gold') {
      const amt = c.mandatoryGoldAmt ?? 40_000;
      if (player.gold < amt) return false;
      player.gold -= amt;
      c.treasuryGold = (c.treasuryGold || 0) + amt;
      const toast: AidTransferToast = {
        id: this.nextId++,
        kind: 'gold_sent',
        fromId: player.id,
        toId: c.leaderId,
        amount: amt,
        purpose: c.name,
        timestamp: this.elapsedSeconds,
        timer: 4.8,
      };
      this.aidToasts.unshift(toast);
      this.aidLog.unshift({ ...toast });
      if (this.aidLog.length > 40) this.aidLog.pop();
      // Share half of gold pool with fellow members for real economic teamwork
      const peers = c.memberIds.filter((id) => id !== player.id && this.nations[id]?.alive);
      if (peers.length > 0) {
        const share = Math.floor((amt * 0.5) / peers.length);
        for (const pid of peers) this.nations[pid].gold += share;
      }
      c.cohesion = Math.min(100, c.cohesion + 4);
      soundEngine.playSelect();
      this.uiNotify?.();
      return true;
    }
    const pct = (c.mandatoryTroopPct ?? 10) / 100;
    const totalAmt = Math.floor(player.troops * pct);
    if (totalAmt < 400) return false;
    const peers = c.memberIds.filter((id) => id !== player.id && this.nations[id]?.alive);
    if (peers.length === 0) return false;
    const targetPeer = peers.sort((a, b) => this.nations[a].troops - this.nations[b].troops)[0];
    this.diplomacy.deployTroops(player, this.nations[targetPeer], totalAmt, 'limited', 'coalition', this.elapsedSeconds, this.nations);
    c.totalTroopsPooled = (c.totalTroopsPooled || 0) + totalAmt;
    c.cohesion = Math.min(100, c.cohesion + 5);
    soundEngine.playDeploy();
    this.uiNotify?.();
    return true;
  }

  public showBanner(title: string, subtitle: string, tone: 'gold' | 'green' | 'purple', duration = 3.6): void {
    this.banner = { title, subtitle, tone, timer: duration };
  }

  private findNearestLand(px: number, py: number, maxR = 26): [number, number] | null {
    const { width, height, terrain } = this.map;
    const cx = Math.max(1, Math.min(width - 2, Math.floor(px)));
    const cy = Math.max(1, Math.min(height - 2, Math.floor(py)));
    if (terrain[cy * width + cx] > 0) return [cx, cy];
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
          if (terrain[y * width + x] > 0) return [x, y];
        }
      }
    }
    return null;
  }

  private spawnLandmarks(): void {
    const { width, height, bounds } = this.map;
    for (const def of LANDMARKS) {
      if (def.lon < bounds.minLon || def.lon > bounds.maxLon || def.lat < bounds.minLat || def.lat > bounds.maxLat) {
        continue;
      }
      const [px, py] = lonLatToPixel(def.lon, def.lat, bounds, width, height);
      const land = this.findNearestLand(px, py, 20);
      if (!land) continue;
      this.landmarks.push({
        id: def.id,
        name: def.name,
        x: land[0],
        y: land[1],
        goldPerSec: def.goldPerSec,
        effectiveGoldPerSec: def.goldPerSec,
        trafficWeight: def.trafficWeight ?? (def.kind === 'canal' ? 2.5 : 1.0),
        trafficCount: 0,
        isChokepoint: !!def.isChokepoint || def.kind === 'canal',
        kind: def.kind,
        ownerId: -1,
      });
    }
  }

  private transferBuildingAtCell(idx: number, prevOwner: number, newOwner: number): void {
    const b = this.buildingAtCell.get(idx);
    if (!b || b.ownerId === newOwner) return;
    const prevN = prevOwner >= 0 ? this.nations[prevOwner] : undefined;
    const nextN = newOwner >= 0 ? this.nations[newOwner] : undefined;
    if (prevN) {
      prevN.buildingCounts[b.type] = Math.max(0, (prevN.buildingCounts[b.type] || 1) - 1);
      if (b.type === 'city') {
        const cityCap = BLITZ_SIM_CONFIG.cityTroopCapBonus * b.level;
        prevN.troopCap = Math.max(BLITZ_GROWTH_CONFIG.baseTroopCap, prevN.troopCap - cityCap);
      }
      this.recomputeNationRates(prevN);
    }
    if (nextN) {
      b.ownerId = newOwner;
      nextN.buildingCounts[b.type] = (nextN.buildingCounts[b.type] || 0) + 1;
      if (b.type === 'city') {
        nextN.troopCap += BLITZ_SIM_CONFIG.cityTroopCapBonus * b.level;
      }
      this.recomputeNationRates(nextN);
      if (nextN.isPlayer) {
        this.addNews(`Captured enemy ${b.type}!`, 'success', b.x, b.y);
      } else if (prevN?.isPlayer) {
        this.addNews(`Lost ${b.type} to ${nextN.name}!`, 'danger', b.x, b.y);
      }
    } else {
      this.buildingAtCell.delete(idx);
      const bi = this.buildings.indexOf(b);
      if (bi >= 0) this.buildings.splice(bi, 1);
    }
  }

  private initLandmassTracking(): void {
    const landmasses = this.map.landmasses || [];
    const lmGrid = this.map.landmassIdGrid;
    this.landmassCount = landmasses.length;
    if (this.landmassCount === 0 || !lmGrid || lmGrid.length === 0) {
      this.landmassOwnedCounts = new Int32Array(0);
      this.landmassController = new Int16Array(0);
      this.landmassInitialized = false;
      return;
    }
    this.landmassOwnedCounts = new Int32Array(this.nations.length * this.landmassCount);
    this.landmassController = new Int16Array(this.landmassCount);
    this.landmassController.fill(-1);
    const total = this.ownerGrid.length;
    for (let i = 0; i < total; i++) {
      const o = this.ownerGrid[i];
      if (o < 0) continue;
      const lmId = lmGrid[i];
      if (lmId >= 0) {
        this.landmassOwnedCounts[o * this.landmassCount + lmId]++;
      }
    }
    for (let lmId = 0; lmId < this.landmassCount; lmId++) {
      const lmTotal = landmasses[lmId].totalPixels;
      for (let nid = 0; nid < this.nations.length; nid++) {
        if (this.landmassOwnedCounts[nid * this.landmassCount + lmId] >= lmTotal) {
          this.landmassController[lmId] = nid;
          break;
        }
      }
    }
    this.landmassInitialized = true;
  }

  private onLandmassOwnerChange(idx: number, prev: number, next: number): void {
    if (!this.landmassInitialized || this.landmassCount === 0) return;
    const lmId = this.map.landmassIdGrid[idx];
    if (lmId < 0) return;
    const lmCount = this.landmassCount;
    if (prev >= 0) {
      const k = prev * lmCount + lmId;
      if (this.landmassOwnedCounts[k] > 0) this.landmassOwnedCounts[k]--;
      if (this.landmassController[lmId] === prev) {
        this.landmassController[lmId] = -1;
      }
    }
    if (next >= 0) {
      const k = next * lmCount + lmId;
      const owned = ++this.landmassOwnedCounts[k];
      const lm = this.map.landmasses[lmId];
      if (
        lm &&
        owned >= lm.totalPixels &&
        this.landmassController[lmId] !== next &&
        this.stage === 'PLAYING'
      ) {
        this.landmassController[lmId] = next;
        const conqueror = this.nations[next];
        if (lm.isSignificant && conqueror && conqueror.alive) {
          this.shockwaves.push({
            id: this.nextId++,
            kind: 'landmass_conquest',
            x: lm.cx,
            y: lm.cy,
            radius: Math.max(42, Math.min(280, lm.radius * 0.92)),
            age: 0,
            duration: 1.9,
            color: '#F3C63F',
            accentColor: conqueror.color,
            title: 'LANDMASS SECURED',
            subtitle: `${conqueror.name} claims 100% control`,
            borderSamples: lm.coastSamples,
          });
          this.addNews(
            `${conqueror.name} secured complete control of a landmass!`,
            'gold',
            lm.cx,
            lm.cy
          );
          if (conqueror.isPlayer) {
            this.showBanner(
              'Landmass Secured!',
              '100% continental/island control established.',
              'gold',
              3.0
            );
            soundEngine.playVictory();
          } else {
            soundEngine.playCapture(true);
          }
        }
      }
    }
  }

  private getLandmassCompletionRatio(nationId: number, cellIdx: number): number {
    if (!this.landmassInitialized || this.landmassCount === 0 || nationId < 0) return 0;
    const lmId = this.map.landmassIdGrid[cellIdx];
    if (lmId < 0) return 0;
    const lm = this.map.landmasses[lmId];
    if (!lm || lm.totalPixels <= 0) return 0;
    return this.landmassOwnedCounts[nationId * this.landmassCount + lmId] / lm.totalPixels;
  }

  private removeCellStats(owner: number, idx: number): void {
    if (owner < 0) return;
    const n = this.nations[owner];
    if (!n) return;
    const x = idx % this.map.width;
    const y = (idx / this.map.width) | 0;
    n.pixels = Math.max(0, n.pixels - 1);
    n.sumX -= x;
    n.sumY -= y;
  }

  private addCellStats(owner: number, idx: number): void {
    if (owner < 0) return;
    const n = this.nations[owner];
    if (!n) return;
    const x = idx % this.map.width;
    const y = (idx / this.map.width) | 0;
    n.pixels++;
    if (n.pixels > (n.peakPixels || 0)) n.peakPixels = n.pixels;
    n.sumX += x;
    n.sumY += y;
  }

  private markBlockOwner(idx: number, owner: number): void {
    const x = idx % this.map.width;
    const y = (idx / this.map.width) | 0;
    const bIdx = (y >> 5) * this.blkW + (x >> 5);
    if (owner >= 0) {
      if (owner < 32) this.blockMaskLo[bIdx] |= 1 << owner;
      else if (owner < 64) this.blockMaskHi[bIdx] |= 1 << (owner - 32);
    } else if (owner === OWNER_FREE || owner === OWNER_SCORCHED) {
      this.blockSpecialMask[bIdx] |= 1;
    } else if (owner <= -10) {
      this.blockSpecialMask[bIdx] |= 2;
    }
  }

  private blockHasOwner(bIdx: number, owner: number): boolean {
    if (owner >= 0) {
      if (owner < 32) return (this.blockMaskLo[bIdx] & (1 << owner)) !== 0;
      if (owner < 64) return (this.blockMaskHi[bIdx] & (1 << (owner - 32))) !== 0;
      return true;
    }
    if (owner === OWNER_FREE || owner === OWNER_SCORCHED) {
      return (this.blockSpecialMask[bIdx] & 1) !== 0;
    }
    if (owner <= -10) {
      return (this.blockSpecialMask[bIdx] & 2) !== 0;
    }
    return true;
  }

  private blockOrNbrHasOwner(bx: number, by: number, owner: number): boolean {
    if (owner >= 64) return true;
    const nx0 = bx > 0 ? bx - 1 : 0;
    const nx1 = bx < this.blkW - 1 ? bx + 1 : this.blkW - 1;
    const ny0 = by > 0 ? by - 1 : 0;
    const ny1 = by < this.blkH - 1 ? by + 1 : this.blkH - 1;
    if (owner >= 0) {
      if (owner < 32) {
        const bit = 1 << owner;
        for (let yy = ny0; yy <= ny1; yy++) {
          const row = yy * this.blkW;
          for (let xx = nx0; xx <= nx1; xx++) {
            if ((this.blockMaskLo[row + xx] & bit) !== 0) return true;
          }
        }
        return false;
      }
      const bit = 1 << (owner - 32);
      for (let yy = ny0; yy <= ny1; yy++) {
        const row = yy * this.blkW;
        for (let xx = nx0; xx <= nx1; xx++) {
          if ((this.blockMaskHi[row + xx] & bit) !== 0) return true;
        }
      }
      return false;
    }
    const specBit = owner <= -10 ? 2 : 1;
    for (let yy = ny0; yy <= ny1; yy++) {
      const row = yy * this.blkW;
      for (let xx = nx0; xx <= nx1; xx++) {
        if ((this.blockSpecialMask[row + xx] & specBit) !== 0) return true;
      }
    }
    return false;
  }

  private clearNationBlockBits(id: number): void {
    if (id < 0 || id >= 64) return;
    if (id < 32) {
      const mask = ~(1 << id);
      for (let b = 0; b < this.blockMaskLo.length; b++) this.blockMaskLo[b] &= mask;
    } else {
      const mask = ~(1 << (id - 32));
      for (let b = 0; b < this.blockMaskHi.length; b++) this.blockMaskHi[b] &= mask;
    }
  }

  private rebuildBlockMasks(): void {
    this.blockMaskLo.fill(0);
    this.blockMaskHi.fill(0);
    this.blockSpecialMask.fill(0);
    const { width, height } = this.map;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      const bRow = (y >> 5) * this.blkW;
      for (let x = 0; x < width; x++) {
        const ov = this.ownerGrid[row + x];
        if (ov === OWNER_OCEAN) continue;
        const bIdx = bRow + (x >> 5);
        if (ov >= 0) {
          if (ov < 32) this.blockMaskLo[bIdx] |= 1 << ov;
          else if (ov < 64) this.blockMaskHi[bIdx] |= 1 << (ov - 32);
        } else if (ov === OWNER_FREE || ov === OWNER_SCORCHED) {
          this.blockSpecialMask[bIdx] |= 1;
        } else if (ov <= -10) {
          this.blockSpecialMask[bIdx] |= 2;
        }
      }
    }
  }

  private markDirtyBox(x0: number, y0: number, x1: number, y1: number, mode: 1 | 2): void {
    const cs = this.dirtyChunkSize;
    const cxs = this.dirtyChunksX;
    const cx0 = (x0 / cs) | 0;
    const cy0 = (y0 / cs) | 0;
    const cx1 = (x1 / cs) | 0;
    const cy1 = (y1 / cs) | 0;
    for (let cy = cy0; cy <= cy1; cy++) {
      const chunkY0 = cy * cs;
      const chunkY1 = Math.min(this.map.height - 1, chunkY0 + cs - 1);
      const ly0 = y0 > chunkY0 ? y0 : chunkY0;
      const ly1 = y1 < chunkY1 ? y1 : chunkY1;
      for (let cx = cx0; cx <= cx1; cx++) {
        const chunkX0 = cx * cs;
        const chunkX1 = Math.min(this.map.width - 1, chunkX0 + cs - 1);
        const lx0 = x0 > chunkX0 ? x0 : chunkX0;
        const lx1 = x1 < chunkX1 ? x1 : chunkX1;
        const cIdx = cy * cxs + cx;
        const prevFlag = this.dirtyChunkFlags[cIdx];
        if (prevFlag === 0) {
          this.dirtyChunkFlags[cIdx] = mode;
          this.dirtyChunkMinX[cIdx] = lx0;
          this.dirtyChunkMaxX[cIdx] = lx1;
          this.dirtyChunkMinY[cIdx] = ly0;
          this.dirtyChunkMaxY[cIdx] = ly1;
          this.dirtyChunkQueue[this.dirtyChunkCount++] = cIdx;
        } else {
          if (mode > prevFlag) this.dirtyChunkFlags[cIdx] = mode;
          if (lx0 < this.dirtyChunkMinX[cIdx]) this.dirtyChunkMinX[cIdx] = lx0;
          if (lx1 > this.dirtyChunkMaxX[cIdx]) this.dirtyChunkMaxX[cIdx] = lx1;
          if (ly0 < this.dirtyChunkMinY[cIdx]) this.dirtyChunkMinY[cIdx] = ly0;
          if (ly1 > this.dirtyChunkMaxY[cIdx]) this.dirtyChunkMaxY[cIdx] = ly1;
        }
      }
    }
    this.mapRevision++;
  }

  private setOwner(idx: number, next: number, killerId = -1): void {
    const prev = this.ownerGrid[idx];
    if (prev === next) return;
    this.removeCellStats(prev, idx);
    this.ownerGrid[idx] = next;
    this.addCellStats(next, idx);
    this.markBlockOwner(idx, next);
    this.onLandmassOwnerChange(idx, prev, next);
    this.transferBuildingAtCell(idx, prev, next);
    this.worldModel?.notifyCellOwnerChanged(idx, prev, next);
    this.dirtyPixels.push(idx);
    const width = this.map.width;
    const height = this.map.height;
    const x = idx % width;
    const y = (idx / width) | 0;
    this.markDirtyBox(x > 0 ? x - 1 : 0, y > 0 ? y - 1 : 0, x < width - 1 ? x + 1 : width - 1, y < height - 1 ? y + 1 : height - 1, 1);
    this.labelsDirty = true;

    if (!this.suppressSetOwnerDeath && prev >= 0) {
      const attacker = next >= 0 && next !== prev ? next : killerId >= 0 && killerId !== prev ? killerId : -1;
      if (attacker >= 0) {
        this.recordWarActivity(attacker, prev);
      }
      const prevNation = this.nations[prev];
      if (prevNation && !prevNation.isPlayer) {
        const refPx = this.lastLossAlertPx.get(prev) ?? Math.max(prevNation.pixels, 1);
        const heavyLoss = prevNation.pixels > 0 && (prevNation.pixels <= refPx * 0.88 || prevNation.pixels <= 18);
        if (heavyLoss) this.lastLossAlertPx.set(prev, prevNation.pixels);
        if (attacker >= 0) {
          this.lightweightAI.recordAggression(prev, attacker, heavyLoss ? 22 : 3, this.elapsedSeconds);
        }
        this.aiScheduler.notifyBorderShift(
          attacker,
          prev,
          this.borderContacts.get(prev)?.keys(),
          this.elapsedSeconds,
          heavyLoss
        );
      }
      if (prevNation && prevNation.alive && prevNation.pixels === 0 && !this.pendingDeaths.has(prev)) {
        this.pendingDeaths.set(prev, attacker);
      }
    }
  }

  private verifyZeroDeadNationCells(deadId?: number, killerId = -1): void {
    const killerNation = killerId >= 0 && killerId !== deadId ? this.nations[killerId] : undefined;
    const reassignTo = killerNation && killerNation.alive ? killerId : OWNER_FREE;
    const total = this.ownerGrid.length;
    const width = this.map.width;
    const height = this.map.height;
    let cleared = 0;
    for (let i = 0; i < total; i++) {
      const o = this.ownerGrid[i];
      if (o < 0) continue;
      if ((deadId !== undefined && o === deadId) || !this.nations[o]?.alive) {
        this.onLandmassOwnerChange(i, o, reassignTo);
        this.ownerGrid[i] = reassignTo;
        this.markBlockOwner(i, reassignTo);
        const px = i % width;
        const py = (i / width) | 0;
        if (reassignTo >= 0 && killerNation) {
          killerNation.pixels++;
          if (killerNation.pixels > (killerNation.peakPixels || 0)) {
            killerNation.peakPixels = killerNation.pixels;
          }
          killerNation.sumX += px;
          killerNation.sumY += py;
        }
        this.markDirtyBox(
          px > 0 ? px - 1 : 0,
          py > 0 ? py - 1 : 0,
          px < width - 1 ? px + 1 : width - 1,
          py < height - 1 ? py + 1 : height - 1,
          2
        );
        this.worldModel?.notifyCellOwnerChanged(i, o, reassignTo);
        cleared++;
      }
    }
    if (cleared > 0) {
      this.labelsDirty = true;
      if (reassignTo >= 0 && killerNation && killerNation.alive) {
        this.recomputeNationRates(killerNation);
      }
    }
  }

  private eliminateNation(id: number, killerId: number): void {
    const victim = this.nations[id];
    if (!victim || !victim.alive) return;
    const victimPeak = Math.max(victim.peakPixels || 0, victim.pixels, 80);
    const oldX = victim.x;
    const oldY = victim.y;
    victim.alive = false;
    victim.troops = 0;
    victim.troopRate = 0;
    victim.goldRate = 0;
    victim.isSuperpower = false;
    victim.allies = [];
    victim.tradingWith = [];
    victim.embargoed = [];

    const killerNation = killerId >= 0 && killerId !== id ? this.nations[killerId] : undefined;
    const reassignTo = killerNation && killerNation.alive ? killerId : OWNER_FREE;
    const gridW = this.map.width;
    const gridH = this.map.height;
    let sweptCells = 0;
    const defeatBorderSamples: Array<[number, number]> = [];
    let borderSampleTick = 0;

    for (let by = 0; by < this.blkH; by++) {
      const yStart = by << 5;
      const yEnd = Math.min(gridH - 1, yStart + 31);
      const bRow = by * this.blkW;
      for (let bx = 0; bx < this.blkW; bx++) {
        if (!this.blockHasOwner(bRow + bx, id)) continue;
        const xStart = bx << 5;
        const xEnd = Math.min(gridW - 1, xStart + 31);
        for (let py = yStart; py <= yEnd; py++) {
          const row = py * gridW;
          for (let px = xStart; px <= xEnd; px++) {
            const idx = row + px;
            if (this.ownerGrid[idx] !== id) continue;
            const isEdge =
              px === 0 ||
              py === 0 ||
              px === gridW - 1 ||
              py === gridH - 1 ||
              this.ownerGrid[idx - 1] !== id ||
              this.ownerGrid[idx + 1] !== id ||
              this.ownerGrid[idx - gridW] !== id ||
              this.ownerGrid[idx + gridW] !== id;
            if (isEdge) {
              borderSampleTick++;
              if (defeatBorderSamples.length < 140 && (borderSampleTick % 3 === 1 || victim.pixels <= 160)) {
                defeatBorderSamples.push([px, py]);
              }
            }
            this.ownerGrid[idx] = reassignTo;
            this.markBlockOwner(idx, reassignTo);
            this.onLandmassOwnerChange(idx, id, reassignTo);
            if (reassignTo >= 0 && killerNation) {
              killerNation.pixels++;
              if (killerNation.pixels > (killerNation.peakPixels || 0)) {
                killerNation.peakPixels = killerNation.pixels;
              }
              killerNation.sumX += px;
              killerNation.sumY += py;
            }
            this.markDirtyBox(
              px > 0 ? px - 1 : 0,
              py > 0 ? py - 1 : 0,
              px < gridW - 1 ? px + 1 : gridW - 1,
              py < gridH - 1 ? py + 1 : gridH - 1,
              2
            );
            this.worldModel?.notifyCellOwnerChanged(idx, id, reassignTo);
            sweptCells++;
          }
        }
      }
    }
    victim.pixels = 0;
    victim.sumX = 0;
    victim.sumY = 0;
    this.verifyZeroDeadNationCells(id, killerId);
    this.clearNationBlockBits(id);
    if (sweptCells > 0) {
      this.labelsDirty = true;
      if (reassignTo >= 0 && killerNation && killerNation.alive) {
        this.recomputeNationRates(killerNation);
      }
    }
    this.checkLandmarks();

    for (let wi = this.waves.length - 1; wi >= 0; wi--) {
      const w = this.waves[wi];
      if (w.ownerId === id) {
        w.active = false;
        w.troops = 0;
        this.waveQueues.delete(w.id);
        this.waveLastReinforceTime.delete(w.id);
        this.waves.splice(wi, 1);
      } else if (w.targetId === id) {
        const atk = this.nations[w.ownerId];
        if (atk && atk.alive && w.troops > 0) {
          this.queueReturningTroops(atk.id, w.troops);
        }
        w.active = false;
        this.waveQueues.delete(w.id);
        this.waveLastReinforceTime.delete(w.id);
        this.waves.splice(wi, 1);
      }
    }

    for (let bi = this.boats.length - 1; bi >= 0; bi--) {
      if (this.boats[bi].ownerId === id) {
        this.boats.splice(bi, 1);
      }
    }
    for (let pi = this.planes.length - 1; pi >= 0; pi--) {
      if (this.planes[pi].ownerId === id) {
        this.planes.splice(pi, 1);
      }
    }
    for (let mi = this.missiles.length - 1; mi >= 0; mi--) {
      if (this.missiles[mi].ownerId === id) {
        this.missiles.splice(mi, 1);
      }
    }

    this.returningTroops.delete(id);
    this.aiLastReinforceTime.delete(id);
    this.aiLastMissileTime.delete(id);
    this.aiNavalTimer.delete(id);
    this.lastWarnedAttackLaunch.delete(id);
    this.playerAttackedNations.delete(id);
    this.pendingAttackWarnings = this.pendingAttackWarnings.filter((w) => w.attackerId !== id);
    const formerNeighbors: number[] = [];
    const oldContacts = this.borderContacts.get(id);
    if (oldContacts) {
      for (const nid of oldContacts.keys()) formerNeighbors.push(nid);
    }
    this.borderContacts.delete(id);
    for (const [, m] of this.borderContacts) m.delete(id);
    this.lastCellLostTime.delete(id);
    for (const k of Array.from(this.directionalWars.keys())) {
      const sep = k.indexOf('>');
      if (sep <= 0) continue;
      const atk = Number(k.slice(0, sep));
      const def = Number(k.slice(sep + 1));
      if (atk === id || def === id) this.directionalWars.delete(k);
    }

    for (let bi = this.buildings.length - 1; bi >= 0; bi--) {
      const b = this.buildings[bi];
      if (b.ownerId === id) {
        this.buildingAtCell.delete(Math.floor(b.y) * this.map.width + Math.floor(b.x));
        this.buildings.splice(bi, 1);
      }
    }

    for (const other of this.nations) {
      if (!other || other.id === id) continue;
      other.allies = other.allies.filter((x) => x !== id);
      other.tradingWith = other.tradingWith.filter((x) => x !== id);
      other.embargoed = other.embargoed.filter((x) => x !== id);
    }

    this.diplomacy.handleNationEliminated(id, this.nations, this.elapsedSeconds);
    this.fantasy?.handleHouseEliminated(id, killerId);

    this.lightweightAI.handleEliminated(id);
    this.aiScheduler.removeNation(id);
    this.tier2ActiveNations.delete(id);
    this.eligibleMajorPowers.delete(id);
    this.lastLossAlertPx.delete(id);
    if (killerId >= 0 && killerId !== id && this.nations[killerId]?.alive && !this.nations[killerId]?.isPlayer) {
      this.aiScheduler.enqueue(killerId, AIPriority.STRATEGIC_CHANGE, 'neighbor_eliminated', this.elapsedSeconds, 0.04, true);
    }
    for (let fi = 0; fi < formerNeighbors.length; fi++) {
      const nid = formerNeighbors[fi];
      const nbr = this.nations[nid];
      if (nbr && nbr.alive && !nbr.isPlayer) {
        this.aiScheduler.enqueue(nid, AIPriority.STRATEGIC_CHANGE, 'neighbor_eliminated', this.elapsedSeconds, 0.06 + (fi % 4) * 0.03, true);
      }
    }
    this.updateMajorPowerClassification();

    const killer = killerId >= 0 && killerId !== id ? this.nations[killerId] : undefined;
    if (this.stage === 'PLAYING') {
      const fxRadius = Math.max(28, Math.min(220, Math.sqrt(Math.max(sweptCells, victimPeak * 0.4)) * 1.15));
      this.shockwaves.push({
        id: this.nextId++,
        kind: 'nation_defeat',
        x: oldX,
        y: oldY,
        radius: fxRadius,
        age: 0,
        duration: 1.55,
        color: killer && killer.alive ? killer.color : '#EF4444',
        accentColor: '#F3C63F',
        title: `${victim.name} Defeated`,
        subtitle: killer && killer.alive ? `Annexed by ${killer.name}` : 'Nation Collapsed',
        borderSamples: defeatBorderSamples,
      });
    }

    if (killer && killer.alive) {
      killer.countriesConquered++;
      this.diplomacy.recordConquest(killer.id, this.elapsedSeconds);
      this.addNews(`${victim.name} was conquered by ${killer.name}!`, 'danger', oldX, oldY);
      if (killer.isPlayer) soundEngine.playCapture(true);
    } else {
      this.addNews(`${victim.name} collapsed!`, 'danger', oldX, oldY);
    }
  }

  private processPendingDeaths(): void {
    // Catch any nation whose land dropped to 0 even if not explicitly queued
    for (let i = 0; i < this.nations.length; i++) {
      const n = this.nations[i];
      if (n && n.alive && n.pixels <= 0 && !this.pendingDeaths.has(n.id)) {
        this.pendingDeaths.set(n.id, -1);
      }
    }
    if (this.pendingDeaths.size === 0) return;
    const entries = Array.from(this.pendingDeaths.entries());
    this.pendingDeaths.clear();
    let anyEliminated = false;
    for (const [id, killerId] of entries) {
      const n = this.nations[id];
      if (n && n.alive && n.pixels <= 0) {
        this.eliminateNation(id, killerId);
        anyEliminated = true;
      }
    }
    if (anyEliminated) {
      this.checkVictory();
    }
  }

  /** Recomputes a nation's troopCap, troopRate, and goldRate directly from exact owned land, buildings, and landmarks. */
  public recomputeNationRates(n: Nation): void {
    const rushMult = this.activeEvent?.def.id === 'gold_rush' ? 3.0 : 1.0;
    const warFever = this.activeEvent?.def.id === 'war_fever' ? 1.35 : 1.0;
    const eraGrow = BLITZ_ERAS[this.config.startingEra].growthMult;
    const harvestMult = this.activeEvent?.def.id === 'harvest' ? 1.6 : 1.0;
    let cities = 0;
    let factories = 0;
    let ports = 0;
    let barracks = 0;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.ownerId !== n.id) continue;
      if (b.type === 'city') cities += b.level;
      else if (b.type === 'factory') factories += b.level;
      else if (b.type === 'port') ports += b.level;
      else if (b.type === 'barracks') barracks += b.level;
    }
    let lmGold = 0;
    for (let i = 0; i < this.landmarks.length; i++) {
      const l = this.landmarks[i];
      if (l.ownerId === n.id) lmGold += (l.effectiveGoldPerSec || l.goldPerSec) * rushMult;
    }
    const t = this.economyTuning;
    const baseCapPerPx = BLITZ_GROWTH_CONFIG.capPerPxBySize[this.config.worldSize] ?? 7.0;
    const fantasyLandNorm = this.fantasy
      ? Math.max(0.28, Math.min(1.4, 900_000 / Math.max(1, this.map.totalLandPixels)))
      : 1.0;
    const capPerPx = baseCapPerPx * fantasyLandNorm * t.landTroopCapMult;
    n.troopCap = Math.round((t.baseTroopCap + n.pixels * capPerPx + cities * t.cityTroopCapBonus) * harvestMult);
    const ratio = Math.max(0, Math.min(1, n.troops / Math.max(1, n.troopCap)));
    const remainingHeadroom = Math.max(0, 1 - ratio);
    const rawCurve =
      (BLITZ_GROWTH_CONFIG.base +
        BLITZ_GROWTH_CONFIG.coeff * Math.pow(Math.max(1, n.troops), BLITZ_GROWTH_CONFIG.exponent)) *
      remainingHeadroom;
    const barracksRate = barracks * t.barracksTroopRateBonus * Math.max(0.15, remainingHeadroom);
    const baseRate =
      n.troops < n.troopCap
        ? Math.max(BLITZ_GROWTH_CONFIG.minRateWhileBelowCap, rawCurve + barracksRate)
        : 0;
    let fantasyGoldBonus = 0;
    let fantasySupplyMult = 1.0;
    if (this.fantasy) {
      for (let i = 0; i < this.fantasy.holdings.length; i++) {
        const h = this.fantasy.holdings[i];
        if (h.ownerId === n.id) fantasyGoldBonus += h.goldYield * 35;
      }
      const hs = this.fantasy.getHouseState(n.id);
      if (hs) fantasySupplyMult = Math.max(0.65, hs.supplyEfficiency);
    }
    n.troopRate = baseRate * n.growthBonus * warFever * eraGrow * fantasySupplyMult * t.troopRateMult;
    const baseGoldPerPx = BLITZ_GROWTH_CONFIG.goldPerPxBySize[this.config.worldSize] ?? 1.7;
    const goldPerPx = baseGoldPerPx * fantasyLandNorm * t.landGoldRateMult;
    n.goldRate =
      (t.baseGoldRate +
        n.pixels * goldPerPx +
        factories * t.factoryGoldBonus +
        ports * t.portGoldBonus +
        lmGold +
        fantasyGoldBonus) *
      n.tradeBonus *
      this.getEconomicCoalitionBonus(n.id) *
      t.goldRateMult;
  }

  private paintBlob(
    cx: number,
    cy: number,
    radius: number,
    ownerCode: number,
    nation?: Nation,
    mode: 'all' | 'free_only' | 'tribe_or_free' | 'harmable_only' = 'all',
    tribeTargetCode?: number,
    killerId = -1
  ): number {
    const { width, height, terrain } = this.map;
    let painted = 0;
    const r2 = radius * radius;
    const x0 = Math.max(0, Math.floor(cx - radius));
    const y0 = Math.max(0, Math.floor(cy - radius));
    const x1 = Math.min(width - 1, Math.ceil(cx + radius));
    const y1 = Math.min(height - 1, Math.ceil(cy + radius));
    const effKiller = ownerCode >= 0 ? ownerCode : killerId;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r2) continue;
        const idx = y * width + x;
        if (terrain[idx] === 0) continue;
        const prev = this.ownerGrid[idx];
        if (prev === ownerCode) continue;
        if (mode === 'free_only' && prev !== OWNER_FREE && prev !== OWNER_SCORCHED) continue;
        if (mode === 'tribe_or_free' && prev !== tribeTargetCode && prev !== OWNER_FREE && prev !== OWNER_SCORCHED) {
          continue;
        }
        if (mode === 'harmable_only' && ownerCode >= 0 && prev >= 0 && !this.canHarm(ownerCode, prev).ok) {
          continue;
        }
        this.setOwner(idx, ownerCode, effKiller);
        painted++;
      }
    }
    if (nation && nation.pixels > 0 && this.elapsedSeconds === 0) {
      nation.x = nation.sumX / nation.pixels;
      nation.y = nation.sumY / nation.pixels;
    }
    return painted;
  }

  private clearNationPixels(nationId: number): void {
    const n = this.nations[nationId];
    if (!n) return;
    const total = this.map.width * this.map.height;
    this.suppressSetOwnerDeath = true;
    try {
      for (let i = 0; i < total; i++) {
        if (this.ownerGrid[i] === nationId) {
          this.setOwner(i, OWNER_FREE);
        }
      }
    } finally {
      this.suppressSetOwnerDeath = false;
    }
    n.pixels = 0;
    n.largestComponentPixels = 0;
    n.sumX = 0;
    n.sumY = 0;
    this.labelsDirty = true;
  }

  /**
   * Computes each alive nation's Largest Connected Component (LCC) on a fast coarse grid
   * and snaps its label anchor strictly inside that largest contiguous landmass.
   * Ensures names never float over lost territory, ocean, or small detached enclaves.
   */
  public recomputeAllLabelAnchors(): void {
    const { width, height } = this.map;
    const stride = this.lccStride;
    const gw = this.lccW;
    const gh = this.lccH;
    const visited = this.lccVisited;
    const queue = this.lccQueue;
    visited.fill(0);

    const bestCount = new Int32Array(this.nations.length);
    const bestAnchorX = new Float32Array(this.nations.length);
    const bestAnchorY = new Float32Array(this.nations.length);

    for (let gy = 0; gy < gh; gy++) {
      const py0 = Math.min(height - 1, gy * stride);
      const rowOffset = gy * gw;
      for (let gx = 0; gx < gw; gx++) {
        const gIdx = rowOffset + gx;
        if (visited[gIdx]) continue;
        const px0 = Math.min(width - 1, gx * stride);
        const owner = this.ownerGrid[py0 * width + px0];
        if (owner < 0 || !this.nations[owner]?.alive) {
          visited[gIdx] = 1;
          continue;
        }

        // BFS 4-connected region on coarse grid
        let qHead = 0;
        let qTail = 0;
        queue[qTail++] = gIdx;
        visited[gIdx] = 1;
        let sumGx = 0;
        let sumGy = 0;

        while (qHead < qTail) {
          const cur = queue[qHead++];
          const cy = (cur / gw) | 0;
          const cx = cur - cy * gw;
          sumGx += cx;
          sumGy += cy;

          if (cx > 0) {
            const ni = cur - 1;
            if (!visited[ni] && this.ownerGrid[Math.min(height - 1, cy * stride) * width + Math.min(width - 1, (cx - 1) * stride)] === owner) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
          if (cx + 1 < gw) {
            const ni = cur + 1;
            if (!visited[ni] && this.ownerGrid[Math.min(height - 1, cy * stride) * width + Math.min(width - 1, (cx + 1) * stride)] === owner) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
          if (cy > 0) {
            const ni = cur - gw;
            if (!visited[ni] && this.ownerGrid[Math.min(height - 1, (cy - 1) * stride) * width + Math.min(width - 1, cx * stride)] === owner) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
          if (cy + 1 < gh) {
            const ni = cur + gw;
            if (!visited[ni] && this.ownerGrid[Math.min(height - 1, (cy + 1) * stride) * width + Math.min(width - 1, cx * stride)] === owner) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
        }

        if (qTail > bestCount[owner]) {
          bestCount[owner] = qTail;
          const meanGx = sumGx / qTail;
          const meanGy = sumGy / qTail;
          // Snap anchor to the closest owned cell INSIDE this largest region (never ocean/lost land!)
          let minD2 = Infinity;
          let snapX = Math.min(width - 1, Math.round(meanGx * stride));
          let snapY = Math.min(height - 1, Math.round(meanGy * stride));
          for (let k = 0; k < qTail; k++) {
            const ci = queue[k];
            const cy = (ci / gw) | 0;
            const cx = ci - cy * gw;
            const dx = cx - meanGx;
            const dy = cy - meanGy;
            const d2 = dx * dx + dy * dy;
            if (d2 < minD2) {
              minD2 = d2;
              snapX = Math.min(width - 1, cx * stride);
              snapY = Math.min(height - 1, cy * stride);
            }
          }
          bestAnchorX[owner] = snapX;
          bestAnchorY[owner] = snapY;
        }
      }
    }

    const cellArea = stride * stride;
    for (let i = 0; i < this.nations.length; i++) {
      const n = this.nations[i];
      if (!n || !n.alive) continue;
      if (bestCount[i] > 0) {
        n.x = bestAnchorX[i];
        n.y = bestAnchorY[i];
        n.largestComponentPixels = Math.min(n.pixels, bestCount[i] * cellArea);
      } else {
        n.largestComponentPixels = n.pixels;
      }
    }
    this.labelsDirty = false;
  }

  /**
   * Computes contiguous FREE landmass sizes on the coarse grid so AI nations
   * actively compete for the BIGGEST free landmass near them (and islands naval-hop to it!).
   */
  public recomputeFreeLandComponents(): void {
    const { width, height } = this.map;
    const stride = this.lccStride;
    const gw = this.lccW;
    const gh = this.lccH;
    const visited = this.lccVisited;
    const queue = this.lccQueue;
    const compSize = this.freeCompSize;
    visited.fill(0);
    compSize.fill(0);
    const clusters: Array<{ x: number; y: number; pixels: number; shorePoints: Array<[number, number]> }> = [];
    const cellArea = stride * stride;

    for (let gy = 0; gy < gh; gy++) {
      const py0 = Math.min(height - 1, gy * stride);
      const rowOff = gy * gw;
      for (let gx = 0; gx < gw; gx++) {
        const gIdx = rowOff + gx;
        if (visited[gIdx]) continue;
        const px0 = Math.min(width - 1, gx * stride);
        const o = this.ownerGrid[py0 * width + px0];
        if (o !== OWNER_FREE && o !== OWNER_SCORCHED) {
          visited[gIdx] = 1;
          continue;
        }
        let qHead = 0;
        let qTail = 0;
        queue[qTail++] = gIdx;
        visited[gIdx] = 1;
        let sumX = 0;
        let sumY = 0;
        const rawShores: Array<[number, number]> = [];
        while (qHead < qTail) {
          const cur = queue[qHead++];
          const cy = (cur / gw) | 0;
          const cx = cur - cy * gw;
          sumX += cx;
          sumY += cy;
          let touchesOcean = false;
          if (cx > 0) {
            const ni = cur - 1;
            const no = this.ownerGrid[Math.min(height - 1, cy * stride) * width + Math.min(width - 1, (cx - 1) * stride)];
            if (no === OWNER_OCEAN) touchesOcean = true;
            else if (!visited[ni] && (no === OWNER_FREE || no === OWNER_SCORCHED)) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
          if (cx + 1 < gw) {
            const ni = cur + 1;
            const no = this.ownerGrid[Math.min(height - 1, cy * stride) * width + Math.min(width - 1, (cx + 1) * stride)];
            if (no === OWNER_OCEAN) touchesOcean = true;
            else if (!visited[ni] && (no === OWNER_FREE || no === OWNER_SCORCHED)) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
          if (cy > 0) {
            const ni = cur - gw;
            const no = this.ownerGrid[Math.min(height - 1, (cy - 1) * stride) * width + Math.min(width - 1, cx * stride)];
            if (no === OWNER_OCEAN) touchesOcean = true;
            else if (!visited[ni] && (no === OWNER_FREE || no === OWNER_SCORCHED)) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
          if (cy + 1 < gh) {
            const ni = cur + gw;
            const no = this.ownerGrid[Math.min(height - 1, (cy + 1) * stride) * width + Math.min(width - 1, cx * stride)];
            if (no === OWNER_OCEAN) touchesOcean = true;
            else if (!visited[ni] && (no === OWNER_FREE || no === OWNER_SCORCHED)) {
              visited[ni] = 1;
              queue[qTail++] = ni;
            }
          }
          if (touchesOcean) {
            rawShores.push([
              Math.min(width - 1, Math.round((cx + 0.5) * stride)),
              Math.min(height - 1, Math.round((cy + 0.5) * stride)),
            ]);
          }
        }
        const realPx = qTail * cellArea;
        for (let k = 0; k < qTail; k++) {
          compSize[queue[k]] = realPx;
        }
        if (qTail >= 8) {
          const shorePoints: Array<[number, number]> = [];
          if (rawShores.length > 0) {
            const take = Math.min(12, rawShores.length);
            const stepS = rawShores.length / take;
            for (let s = 0; s < take; s++) {
              const pt = rawShores[Math.floor(s * stepS)];
              const landed = this.findNearestLand(pt[0], pt[1], stride + 2);
              if (landed) shorePoints.push(landed);
            }
          }
          clusters.push({
            x: Math.min(width - 1, Math.round((sumX / qTail) * stride)),
            y: Math.min(height - 1, Math.round((sumY / qTail) * stride)),
            pixels: realPx,
            shorePoints,
          });
        }
      }
    }
    clusters.sort((a, b) => b.pixels - a.pixels);
    this.freeLandClusters = clusters.slice(0, 28);
  }

  private getFreeLandSizeAt(px: number, py: number): number {
    const gx = Math.max(0, Math.min(this.lccW - 1, (px / this.lccStride) | 0));
    const gy = Math.max(0, Math.min(this.lccH - 1, (py / this.lccStride) | 0));
    return this.freeCompSize[gy * this.lccW + gx] || 0;
  }

  private spawnNations(): void {
    const { width, height, bounds } = this.map;
    const pool = BLITZ_COUNTRIES.filter((c) => {
      if (this.config.mapRegion === 'asia') return c.inAsia;
      if (this.config.mapRegion === 'europe') return c.inEurope;
      return true;
    });

    const selectedDef =
      pool.find((c) => c.code === this.config.playerCountryCode) ||
      BLITZ_COUNTRIES.find((c) => c.code === this.config.playerCountryCode) ||
      pool[0];

    const personalities: Nation['personality'][] = ['aggressive', 'builder', 'trader', 'balanced'];
    const targetAI =
      this.config.worldSize === 'compact'
        ? 22
        : this.config.worldSize === 'standard'
        ? 34
        : this.config.worldSize === 'large'
        ? 46
        : 58;

    const createNation = (def: (typeof BLITZ_COUNTRIES)[number], isPlayer: boolean, id: number): Nation => {
      const [rawX, rawY] =
        this.config.mapRegion === 'procedural'
          ? [this.rng.range(width * 0.12, width * 0.88), this.rng.range(height * 0.12, height * 0.88)]
          : lonLatToPixel(def.lon, def.lat, bounds, width, height);
      const land = this.findNearestLand(rawX, rawY, 40) || [Math.floor(width / 2), Math.floor(height / 2)];
      const maritimeCodes = new Set(['NZ', 'PG', 'ID', 'JP', 'GB', 'SG', 'PH', 'MY', 'LK', 'TW', 'CU', 'MG', 'IS', 'IE']);
      const archetypePool: Array<NonNullable<Nation['balanceArchetype']>> = ['rusher', 'curve_master', 'fortress', 'maritime'];
      const balanceArchetype: NonNullable<Nation['balanceArchetype']> =
        def.majorPower && !isPlayer
          ? 'curve_master'
          : maritimeCodes.has(def.code)
          ? 'maritime'
          : archetypePool[id % archetypePool.length];
      return {
        id,
        code: def.code,
        name: def.name,
        color: def.color,
        colorRgb: hexToRgb(def.color),
        flag: def.flag,
        isPlayer,
        alive: true,
        x: land[0],
        y: land[1],
        sumX: 0,
        sumY: 0,
        pixels: 0,
        troops: 8500,
        troopCap: 25_900,
        gold: 160_000,
        goldRate: 1200,
        troopRate: 300,
        allies: [],
        tradingWith: [],
        embargoed: [],
        buildingCounts: {},
        advantages: [],
        pendingAdvantageChoices: 0,
        attackBonus: 1.0,
        growthBonus: 1.0,
        tradeBonus: 1.0,
        defenseBonus: 1.0,
        discountMult: 1.0,
        tribesConquered: 0,
        countriesConquered: 0,
        aiTimer: this.rng.range(0.02, 0.18),
        personality: this.rng.pick(personalities),
        nextMilestonePct: 0.4,
        hasPlacedStart: !isPlayer,
        lastExpansionTime: 0,
        ambitionTier: def.majorPower && !isPlayer ? 'major' : 'normal',
        isSuperpower: false,
        powerScore: 0,
        risingSurgeRemaining: 0,
        tradeBlockedTargets: [],
        tradeRerouteLandmarkId: null,
        balanceArchetype,
        targetReserveRatio: def.majorPower ? 0.24 : 0.28,
      };
    };

    // Helper: Poisson-disk sampling over connected land components (for procedural maps & fallback spots)
    const sampleConnectedLandSpawns = (needed: number, minGap: number): Array<[number, number]> => {
      const stride = 2;
      const gw = Math.ceil(width / stride);
      const gh = Math.ceil(height / stride);
      const seen = new Uint8Array(gw * gh);
      const q = new Int32Array(gw * gh);
      const comps: Array<{ pts: Array<[number, number]>; interior: Array<[number, number]> }> = [];
      const inset = Math.max(2, Math.floor(startRadius * 0.45));

      for (let gy = 1; gy < gh - 1; gy++) {
        for (let gx = 1; gx < gw - 1; gx++) {
          const gi = gy * gw + gx;
          if (seen[gi]) continue;
          seen[gi] = 1;
          const px = Math.min(width - 1, gx * stride);
          const py = Math.min(height - 1, gy * stride);
          if (this.map.terrain[py * width + px] === 0) continue;

          let head = 0;
          let tail = 0;
          q[tail++] = gi;
          const pts: Array<[number, number]> = [];
          const interior: Array<[number, number]> = [];
          while (head < tail) {
            const cur = q[head++];
            const cy = (cur / gw) | 0;
            const cx = cur - cy * gw;
            const x = Math.min(width - 2, cx * stride);
            const y = Math.min(height - 2, cy * stride);
            pts.push([x, y]);
            if (
              x > inset &&
              y > inset &&
              x < width - 1 - inset &&
              y < height - 1 - inset &&
              this.map.terrain[y * width + (x - inset)] > 0 &&
              this.map.terrain[y * width + (x + inset)] > 0 &&
              this.map.terrain[(y - inset) * width + x] > 0 &&
              this.map.terrain[(y + inset) * width + x] > 0
            ) {
              interior.push([x, y]);
            }
            const nbs = [cur - 1, cur + 1, cur - gw, cur + gw];
            for (let k = 0; k < 4; k++) {
              const ni = nbs[k];
              if (ni < 0 || ni >= gw * gh || seen[ni]) continue;
              const ncy = (ni / gw) | 0;
              const ncx = ni - ncy * gw;
              if (Math.abs(ncx - cx) + Math.abs(ncy - cy) !== 1) continue;
              seen[ni] = 1;
              const npx = Math.min(width - 1, ncx * stride);
              const npy = Math.min(height - 1, ncy * stride);
              if (this.map.terrain[npy * width + npx] > 0) {
                q[tail++] = ni;
              }
            }
          }
          if (pts.length > 0) comps.push({ pts, interior });
        }
      }

      comps.sort((a, b) => b.pts.length - a.pts.length);
      const viableComps = comps.filter((c) => c.pts.length >= Math.max(8, Math.floor(startRadius * 0.5)));
      const activeComps = viableComps.length > 0 ? viableComps : comps;
      const totalPts = activeComps.reduce((s, c) => s + c.pts.length, 0);
      if (totalPts === 0) return [];

      // Allocate target counts across large connected landmasses proportionally, shuffling candidate lists deterministically
      const allInterior: Array<[number, number]> = [];
      const allLand: Array<[number, number]> = [];
      for (const comp of activeComps) {
        for (let k = 0; k < comp.interior.length; k++) allInterior.push(comp.interior[k]);
        for (let k = 0; k < comp.pts.length; k++) allLand.push(comp.pts[k]);
      }

      const selected: Array<[number, number]> = [];
      const isFarEnough = (x: number, y: number, dMin2: number) => {
        for (let k = 0; k < selected.length; k++) {
          const dx = selected[k][0] - x;
          const dy = selected[k][1] - y;
          if (dx * dx + dy * dy < dMin2) return false;
        }
        return true;
      };

      let curSpacing = Math.max(minGap, Math.sqrt(this.map.totalLandPixels / Math.max(1, needed)) * 0.68);
      const hardFloor = Math.max(2 * startRadius + 2, minGap * 0.72);
      const tryPool = (poolPts: Array<[number, number]>, spacing: number, maxAttempts: number) => {
        if (poolPts.length === 0) return;
        const dMin2 = spacing * spacing;
        for (let a = 0; a < maxAttempts && selected.length < needed; a++) {
          const pt = poolPts[this.rng.int(0, poolPts.length)];
          if (this.ownerGrid[pt[1] * width + pt[0]] !== OWNER_FREE) continue;
          if (isFarEnough(pt[0], pt[1], dMin2)) {
            selected.push([pt[0], pt[1]]);
          }
        }
      };

      while (selected.length < needed && curSpacing >= hardFloor) {
        tryPool(allInterior, curSpacing, needed * 140);
        if (selected.length < needed) {
          tryPool(allLand, curSpacing, needed * 120);
        }
        if (selected.length < needed) {
          const nextSpacing = curSpacing * 0.86;
          if (nextSpacing < hardFloor && curSpacing > hardFloor) curSpacing = hardFloor;
          else curSpacing = nextSpacing;
        }
      }

      // Deterministic scan fallback if dart-throwing missed tight crevices
      if (selected.length < needed) {
        for (let relax = hardFloor; relax >= startRadius + 2 && selected.length < needed; relax *= 0.82) {
          const dMin2 = relax * relax;
          for (let k = 0; k < allLand.length && selected.length < needed; k += 3) {
            const pt = allLand[k];
            if (this.ownerGrid[pt[1] * width + pt[0]] === OWNER_FREE && isFarEnough(pt[0], pt[1], dMin2)) {
              selected.push([pt[0], pt[1]]);
            }
          }
        }
      }
      return selected;
    };

    const startRadius = BLITZ_GROWTH_CONFIG.startRadiusBySize[this.config.worldSize] ?? 19;
    const minSpawnSpacing = 2 * startRadius + Math.max(6, Math.round(startRadius * 0.4));
    const isProcedural = this.config.mapRegion === 'procedural';
    const procSpawns = isProcedural ? sampleConnectedLandSpawns(1 + targetAI, minSpawnSpacing) : [];
    const placedSpawns: Array<[number, number]> = [];

    const findSpacedFreeSpot = (cx: number, cy: number, idealDist: number): [number, number] => {
      const ix = Math.max(1, Math.min(width - 2, Math.floor(cx)));
      const iy = Math.max(1, Math.min(height - 2, Math.floor(cy)));
      const farOk = (x: number, y: number, d2: number) => {
        if (this.ownerGrid[y * width + x] !== OWNER_FREE) return false;
        for (let k = 0; k < placedSpawns.length; k++) {
          const dx = placedSpawns[k][0] - x;
          const dy = placedSpawns[k][1] - y;
          if (dx * dx + dy * dy < d2) return false;
        }
        return true;
      };
      if (farOk(ix, iy, idealDist * idealDist)) return [ix, iy];
      for (let minD = idealDist; minD >= startRadius + 2; minD = Math.max(startRadius + 2, minD * 0.78)) {
        const d2 = minD * minD;
        for (let r = 4; r <= 120; r += 4) {
          for (let a = 0; a < 16; a++) {
            const ang = (a * Math.PI * 2) / 16;
            const x = Math.max(1, Math.min(width - 2, Math.round(ix + Math.cos(ang) * r)));
            const y = Math.max(1, Math.min(height - 2, Math.round(iy + Math.sin(ang) * r)));
            if (farOk(x, y, d2)) return [x, y];
          }
        }
        if (minD === startRadius + 2) break;
      }
      // Broad free-land fallback
      const step = 4;
      let bestPt: [number, number] | null = null;
      let bestD2 = Infinity;
      for (let y = 2; y < height - 2; y += step) {
        const row = y * width;
        for (let x = 2; x < width - 2; x += step) {
          if (this.ownerGrid[row + x] !== OWNER_FREE) continue;
          const d2 = (x - ix) ** 2 + (y - iy) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestPt = [x, y];
          }
        }
      }
      return bestPt || [ix, iy];
    };

    // Player is always nation id 0
    const player = createNation(selectedDef, true, 0);
    if (isProcedural && procSpawns.length > 0) {
      player.x = procSpawns[0][0];
      player.y = procSpawns[0][1];
    }
    this.nations.push(player);
    this.playerId = 0;

    // Give player initial spot near their chosen country (never overwriting other nations)
    this.paintBlob(player.x, player.y, startRadius, 0, player, 'free_only');
    placedSpawns.push([player.x, player.y]);

    // Smart balanced regional spawning:
    // 1. Always spawn ambitious major powers (US, CA, CN, JP, RU, AU)
    // 2. Always spawn key regional anchors (NZ, PNG, Indonesia, Singapore, Belarus, etc.)
    // 3. Always spawn the 6 closest nations to the player's chosen start (never an empty continent!)
    // 4. Fill remaining slots round-robin across regions so every continent stays active.
    const candidates = pool.filter((c) => c.code !== selectedDef.code);
    const chosenCodes = new Set<string>();
    const others: typeof candidates = [];
    const addCandidate = (c: (typeof candidates)[number] | undefined) => {
      if (!c || chosenCodes.has(c.code) || others.length >= targetAI) return;
      chosenCodes.add(c.code);
      others.push(c);
    };

    const priorityCodes = [
      // 6 ambitious major powers (Big Dogs)
      'US', 'CA', 'CN', 'JP', 'RU', 'AU',
      // Oceania & SE Asia (never leave Australia/Oceania empty!)
      'NZ', 'PG', 'ID', 'SG',
      // Key Eurasian / chokepoint / strategic regional anchors
      'BY', 'UA', 'GB', 'FR', 'DE', 'TR', 'IR', 'SA', 'EG', 'IN', 'BR', 'ZA', 'CO', 'MX', 'ES', 'KR', 'MY', 'VN',
    ];
    for (const code of priorityCodes) {
      addCandidate(candidates.find((c) => c.code === code));
    }

    // Closest geographic neighbors to the player
    const byDist = [...candidates].sort((a, b) => {
      const da = Math.hypot(a.lon - selectedDef.lon, a.lat - selectedDef.lat);
      const db = Math.hypot(b.lon - selectedDef.lon, b.lat - selectedDef.lat);
      return da - db;
    });
    for (const c of byDist.slice(0, 8)) addCandidate(c);

    // Round-robin fill from remaining countries for global diversity
    const byRegion: Record<string, typeof candidates> = {
      oceania: [],
      asia: [],
      europe: [],
      americas: [],
      africa: [],
    };
    for (const c of candidates) {
      if (chosenCodes.has(c.code)) continue;
      const r = c.region || (c.inEurope ? 'europe' : c.inAsia ? 'asia' : c.lon < -30 ? 'americas' : 'africa');
      (byRegion[r] || byRegion.africa).push(c);
    }
    const rKeys = ['oceania', 'asia', 'europe', 'americas', 'africa'];
    let added = true;
    while (others.length < targetAI && added) {
      added = false;
      for (const rk of rKeys) {
        const list = byRegion[rk];
        if (list.length > 0 && others.length < targetAI) {
          addCandidate(list.shift());
          added = true;
        }
      }
    }

    let idx = 1;
    for (const def of others) {
      const n = createNation(def, false, idx++);
      if (isProcedural && procSpawns[n.id]) {
        n.x = procSpawns[n.id][0];
        n.y = procSpawns[n.id][1];
      } else {
        const spot = findSpacedFreeSpot(n.x, n.y, minSpawnSpacing);
        n.x = spot[0];
        n.y = spot[1];
      }
      this.nations.push(n);
      const painted = this.paintBlob(n.x, n.y, startRadius, n.id, n, 'free_only');
      if (painted === 0) {
        const fallback = findSpacedFreeSpot(n.x, n.y, startRadius + 2);
        n.x = fallback[0];
        n.y = fallback[1];
        this.paintBlob(n.x, n.y, startRadius, n.id, n, 'free_only');
      }
      placedSpawns.push([n.x, n.y]);
    }
  }

  private spawnTribes(): void {
    const { width, height, terrain } = this.map;
    const count =
      this.config.worldSize === 'compact'
        ? 26
        : this.config.worldSize === 'standard'
        ? 44
        : this.config.worldSize === 'large'
        ? 64
        : 84;
    const colors = ['#D96858', '#6B88A8', '#B864A4', '#C49A48', '#5E9C84', '#A87458'];

    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 40) {
      tries++;
      const x = this.rng.int(12, width - 12);
      const y = this.rng.int(12, height - 12);
      const idx = y * width + x;
      if (terrain[idx] === 0 || this.ownerGrid[idx] !== OWNER_FREE) continue;
      // Keep spacing normalized for finer map grids
      const minSpacing = BLITZ_GROWTH_CONFIG.tribeSpacingBySize[this.config.worldSize] ?? 46;
      const minSpacing2 = minSpacing * minSpacing;
      let ok = true;
      for (const t of this.tribes) {
        if ((t.x - x) ** 2 + (t.y - y) ** 2 < minSpacing2) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const tribe: Tribe = {
        id: placed,
        name: TRIBE_NAMES[placed % TRIBE_NAMES.length],
        color: this.rng.pick(colors),
        x,
        y,
        troops: this.rng.int(2200, 3200),
        alive: true,
        radius: BLITZ_GROWTH_CONFIG.tribeRadiusBySize[this.config.worldSize] ?? 20,
      };
      this.tribes.push(tribe);
      this.paintBlob(x, y, tribe.radius, tribeOwnerCode(tribe.id));
      placed++;
    }
  }

  private initMissions(): void {
    if (this.fantasy) {
      this.missions = [
        { id: 'm1', kind: 'build_city', label: 'Build 1 Castle', target: 1, progress: 0, rewardGold: 85_000, completed: false },
        { id: 'm2', kind: 'build_port', label: 'Build 1 Harbor', target: 1, progress: 0, rewardGold: 85_000, completed: false },
        { id: 'm3', kind: 'reach_pct', label: 'Control 10% of the Realm', target: 10, progress: 0, rewardGold: 130_000, completed: false },
      ];
      return;
    }
    this.missions = [
      { id: 'm1', kind: 'conquer_tribes', label: 'Conquer 2 tribes', target: 2, progress: 0, rewardGold: 70_000, completed: false },
      { id: 'm2', kind: 'build_city', label: 'Build 1 city', target: 1, progress: 0, rewardGold: 70_000, completed: false },
      { id: 'm3', kind: 'build_port', label: 'Build 1 port', target: 1, progress: 0, rewardGold: 70_000, completed: false },
    ];
  }

  private replaceCompletedMission(index: number): void {
    const player = this.getPlayer();
    const curPct = Math.round(this.getAreaPct(player.id) * 10) / 10;
    const pool: Omit<Mission, 'id' | 'progress' | 'completed'>[] = [
      { kind: 'reach_pct', label: `Grow to ${(curPct + 0.6).toFixed(1)}% of the land`, target: Math.min(this.config.goalAreaPercent, curPct + 0.6), rewardGold: 105_000 },
      { kind: 'build_factory', label: 'Build 1 factory', target: 1, rewardGold: 95_000 },
      { kind: 'build_bunker', label: 'Build 1 bunker', target: 1, rewardGold: 65_000 },
      { kind: 'conquer_tribes', label: 'Conquer 2 more tribes', target: player.tribesConquered + 2, rewardGold: 90_000 },
      { kind: 'hold_landmark', label: 'Hold a landmark', target: 1, rewardGold: 120_000 },
    ];
    const next = this.rng.pick(pool);
    this.missions[index] = {
      ...next,
      id: `m_${this.nextId++}`,
      progress: 0,
      completed: false,
    };
  }

  public getPlayer(): Nation {
    return this.nations[this.playerId];
  }

  public getAreaPct(nationId: number): number {
    const n = this.nations[nationId];
    if (!n) return 0;
    return (n.pixels / Math.max(1, this.map.totalLandPixels)) * 100;
  }

  public getActionCost(actionId: BuildingSlotId, nation: Nation): number {
    const def = BLITZ_ERAS[this.config.startingEra].actions.find((a) => a.id === actionId);
    if (!def) return 999999;
    const owned = nation.buildingCounts[actionId] || 0;
    const scale = def.isWeapon || def.isUnit ? 1 : Math.pow(2, Math.min(6, owned));
    return Math.round(def.cost * scale * nation.discountMult);
  }

  /**
   * Single source of truth for building & weapon radii (in map pixels),
   * shared identically between canvas visualization and actual gameplay checks!
   */
  public getSlotRadius(slot: BuildingSlotId): number {
    const mapScale = this.map.width / 900;
    switch (slot) {
      case 'bunker':
        return 36 * mapScale;
      case 'sam':
        // Small fixed interception radius identical across ALL 3 SAM levels!
        return 32 * mapScale;
      case 'airport':
      case 'paratrooper':
        return 125 * mapScale;
      case 'launchpad':
        return this.getLaunchPadRange(1);
      case 'missile':
        return 16 * mapScale;
      case 'nuke':
        return 30 * mapScale;
      case 'mirv':
        return 38 * mapScale;
      default:
        return 0;
    }
  }

  public getLaunchPadTierName(level: number): 'SRBM' | 'MRBM' | 'IRBM' | 'ICBM' {
    if (level >= 4) return 'ICBM';
    if (level === 3) return 'IRBM';
    if (level === 2) return 'MRBM';
    return 'SRBM';
  }

  /** Launch Pad range by level: Lv1 SRBM, Lv2 MRBM, Lv3 IRBM, Lv4 ICBM (global, Superpower only). */
  public getLaunchPadRange(level: number): number {
    const mapScale = this.map.width / 900;
    if (level >= 4) return Math.hypot(this.map.width, this.map.height) + 100;
    if (level === 3) return 420 * mapScale;
    if (level === 2) return 250 * mapScale;
    return 140 * mapScale;
  }

  /** SAM Missile Defence reload cooldown (seconds) by level (1..3). */
  public getSamMaxCooldown(level: number): number {
    if (level >= 3) return 8;
    if (level === 2) return 16;
    return 28;
  }

  public getBuildingMaxLevel(slot: BuildingSlotId): number {
    return slot === 'launchpad' ? 4 : 3;
  }

  public getUpgradeCost(b: PlacedBuilding, nation: Nation): number {
    if (b.type === 'launchpad') {
      const tierCosts = [0, 2_200_000, 4_000_000, 7_500_000];
      return Math.round((tierCosts[b.level] ?? 9_999_999) * nation.discountMult);
    }
    if (b.type === 'sam') {
      const tierCosts = [0, 1_600_000, 3_200_000];
      return Math.round((tierCosts[b.level] ?? 9_999_999) * nation.discountMult);
    }
    return this.getActionCost(b.type, nation);
  }

  public getPadForTarget(nationId: number, tx: number, ty: number, weapon: 'missile' | 'nuke' | 'mirv'): PlacedBuilding | null {
    const minLevel = weapon === 'mirv' ? 4 : weapon === 'nuke' ? 2 : 1;
    let best: PlacedBuilding | null = null;
    let bestD = Infinity;
    for (const b of this.buildings) {
      if (b.ownerId !== nationId || b.type !== 'launchpad') continue;
      if (b.level < minLevel) continue;
      const d = Math.hypot(b.x - tx, b.y - ty);
      if (d <= this.getLaunchPadRange(b.level) && d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  private findNearestWater(px: number, py: number, maxR = 24): [number, number] | null {
    const { width, height, coastDist } = this.map;
    const cx = Math.max(1, Math.min(width - 2, Math.floor(px)));
    const cy = Math.max(1, Math.min(height - 2, Math.floor(py)));
    if (coastDist[cy * width + cx] >= 1) return [cx, cy];
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const x = cx + dx;
          const y = cy + dy;
          if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
          if (coastDist[y * width + x] >= 1) return [x, y];
        }
      }
    }
    return null;
  }

  public movePlayerStart(x: number, y: number): boolean {
    if (this.stage !== 'CHOOSING_START') return false;
    const { width, height } = this.map;
    const cx = Math.max(1, Math.min(width - 2, Math.floor(x)));
    const cy = Math.max(1, Math.min(height - 2, Math.floor(y)));
    const player = this.getPlayer();
    let land: [number, number] | null = null;
    if (this.ownerGrid[cy * width + cx] === OWNER_FREE || this.ownerGrid[cy * width + cx] === player.id) {
      land = [cx, cy];
    } else {
      for (let r = 1; r <= 18 && !land; r++) {
        for (let dy = -r; dy <= r && !land; dy++) {
          for (let dx = -r; dx <= r && !land; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 1 || ny < 1 || nx >= width - 1 || ny >= height - 1) continue;
            const o = this.ownerGrid[ny * width + nx];
            if (o === OWNER_FREE || o === player.id) land = [nx, ny];
          }
        }
      }
    }
    if (!land) return false;
    this.clearNationPixels(player.id);
    player.x = land[0];
    player.y = land[1];
    player.hasPlacedStart = true;
    const startRadius = BLITZ_GROWTH_CONFIG.startRadiusBySize[this.config.worldSize] ?? 19;
    this.paintBlob(land[0], land[1], startRadius, player.id, player, 'free_only');
    soundEngine.playSelect();
    this.checkLandmarks();
    this.worldModel?.markAllDirty();
    this.uiNotify?.();
    return true;
  }

  public startNow(): void {
    if (this.stage === 'CHOOSING_START') {
      this.stage = 'PLAYING';
      this.preMatchCountdown = 0;
      if (this.gameplayMode === 'advanced') {
        for (let i = 0; i < this.nations.length; i++) {
          const n = this.nations[i];
          if (!n.isPlayer) n.aiTimer = (n.id % 6) * 0.04;
        }
      }
      soundEngine.playDeploy();
      this.uiNotify?.();
    }
  }

  private applyAdvantageToNation(n: Nation, advantageId: string): void {
    n.advantages.push(advantageId);
    if (advantageId === 'drill_sergeants') n.growthBonus *= 1.2;
    if (advantageId === 'merchants') n.tradeBonus *= 1.4;
    if (advantageId === 'shock_troops') n.attackBonus *= 1.15;
    if (advantageId === 'fortress_builders') n.discountMult *= 0.82;
    if (advantageId === 'iron_wall') n.defenseBonus *= 1.22;
  }

  public pickAdvantage(advantageId: string): void {
    const player = this.getPlayer();
    if (!player || player.pendingAdvantageChoices <= 0) return;
    player.pendingAdvantageChoices--;
    this.applyAdvantageToNation(player, advantageId);
    soundEngine.playTech();
    this.uiNotify?.();
  }

  public getEmergencyTroopsCost(): number {
    const t = this.economyTuning;
    const factor = Math.pow(1 + t.emergencyCostIncreasePct / 100, this.emergencyTroopsUses);
    return Math.round(t.emergencyBaseCost * factor);
  }

  public getEmergencyTroopsCooldownDuration(): number {
    const t = this.economyTuning;
    return Math.max(1, t.emergencyBaseCooldownSec + t.emergencyCooldownStepSec * this.emergencyTroopsUses);
  }

  public buyEmergencyTroops(): boolean {
    if (this.stage !== 'PLAYING' || this.winnerId !== null) return false;
    if (this.emergencyTroopsCooldownRemaining > 0) return false;
    const player = this.getPlayer();
    const cost = this.getEmergencyTroopsCost();
    if (!player || !player.alive || player.gold < cost) return false;
    player.gold -= cost;
    const frac = Math.max(0.05, Math.min(0.6, this.economyTuning.emergencyTroopsPct / 100));
    const add = Math.max(4000, Math.round(player.troopCap * frac));
    player.troops = Math.min(player.troopCap * 1.15, player.troops + add);
    this.emergencyTroopsCooldownRemaining = this.getEmergencyTroopsCooldownDuration();
    this.emergencyTroopsUses++;
    soundEngine.playDeploy();
    this.addNews(`Reinforced +${Math.round(add / 1000)}K troops!`, 'success', player.x, player.y);
    this.uiNotify?.();
    return true;
  }

  public previewBreakAlliance(
    targetId: number,
    approach: TerminationApproach,
    goldOffered?: number
  ): TerminationOutcome | null {
    const player = this.getPlayer();
    const rival = this.nations[targetId];
    if (!player || !rival || targetId === player.id) return null;
    return this.diplomacy.evaluateTerminationConsequences(
      player,
      rival,
      approach,
      this.nations,
      this.elapsedSeconds,
      { goldOffered }
    );
  }

  public breakAllianceWithApproach(
    targetId: number,
    approach: TerminationApproach,
    goldOffered?: number
  ): TerminationOutcome | null {
    const player = this.getPlayer();
    const rival = this.nations[targetId];
    if (!player || !rival || targetId === player.id) return null;
    const outcome = this.diplomacy.terminateAllianceWithApproach(
      player,
      rival,
      approach,
      this.nations,
      this.elapsedSeconds,
      { goldOffered, reason: `ended via ${approach.replace(/_/g, ' ')}` }
    );
    if (approach === 'advance_notice') {
      this.showBanner('Notice Delivered', `Alliance with ${rival.name} dissolves in 30s.`, 'gold', 3.0);
    } else if (outcome.severity >= 52) {
      this.showBanner('Alliance Betrayed', `${rival.name} will remember this (${outcome.classification.replace(/_/g, ' ')}).`, 'purple', 3.4);
      soundEngine.playWarHorn();
    } else {
      this.showBanner('Alliance Ended', `${rival.name}: ${outcome.classification.replace(/_/g, ' ')}.`, 'gold', 3.0);
    }
    this.uiNotify?.();
    return outcome;
  }

  public askAlliance(targetId: number, treatyType: TreatyType = 'defensive_alliance'): void {
    const player = this.getPlayer();
    const rival = this.nations[targetId];
    if (!player || !rival || targetId === player.id) return;
    if (player.allies.includes(targetId)) {
      this.diplomacy.breakAlliance(player, rival, this.nations, this.elapsedSeconds, 'terminated immediately by player');
    } else {
      const res = this.diplomacy.evaluateAllianceOffer(player, rival, this.nations, treatyType, this.elapsedSeconds);
      if (res.accept) {
        this.diplomacy.signTreaty(treatyType, player, rival, this.elapsedSeconds, {
          durationSec: treatyType === 'nap' ? 140 : undefined,
        });
        soundEngine.playSelect();
      } else {
        this.addNews(`${rival.name} declined ${treatyType.replace('_', ' ')} (${res.reason}).`, 'info', rival.x, rival.y);
        this.showBanner('Proposal Declined', `${rival.name} declined: ${res.reason}.`, 'purple', 2.6);
      }
    }
    this.uiNotify?.();
  }

  public getAllianceDurationSec(): number | null {
    if (this.gameplayMode !== 'classic' || this.config.universeMode === 'fantasy') return null;
    return Math.max(60, Math.min(900, Math.round(this.config.allianceDurationSec ?? 180)));
  }

  public getAllianceRemainingWith(targetId: number): number | null {
    const player = this.getPlayer();
    if (!player) return null;
    return this.diplomacy.getAllianceRemainingSec(player.id, targetId, this.elapsedSeconds);
  }

  public canRenewAllianceWith(targetId: number): boolean {
    const player = this.getPlayer();
    if (!player) return false;
    return this.diplomacy.canRenewAlliance(player.id, targetId, this.elapsedSeconds);
  }

  public renewAllianceWith(targetId: number): boolean {
    const player = this.getPlayer();
    const ally = this.nations[targetId];
    if (!player || !ally || !ally.alive || !player.allies.includes(targetId)) return false;
    const ok = this.diplomacy.renewAlliance(player, ally, this.elapsedSeconds);
    if (ok) {
      soundEngine.playSelect();
      this.uiNotify?.();
    }
    return ok;
  }

  public requestTroopsFrom(targetId: number): void {
    const player = this.getPlayer();
    const ally = this.nations[targetId];
    if (!player || !ally || targetId === player.id) return;
    this.diplomacy.evaluateTroopRequest(player, ally, false, 'limited', 'defense', this.nations, this.elapsedSeconds);
    this.uiNotify?.();
  }

  public demandTroopsFrom(targetId: number): void {
    const player = this.getPlayer();
    const ally = this.nations[targetId];
    if (!player || !ally || targetId === player.id) return;
    this.diplomacy.evaluateTroopRequest(player, ally, true, 'moderate', 'offensive', this.nations, this.elapsedSeconds);
    this.uiNotify?.();
  }

  public sendTroopsTo(targetId: number, frac = 0.15): void {
    const player = this.getPlayer();
    const ally = this.nations[targetId];
    if (!player || !ally || targetId === player.id) return;
    const amt = Math.floor(player.troops * frac);
    if (amt >= 400) {
      this.diplomacy.deployTroops(player, ally, amt, 'limited', 'defense', this.elapsedSeconds, this.nations);
      soundEngine.playDeploy();
    }
    this.uiNotify?.();
  }

  public setExpansionDesign(design: ExpansionDesignId): void {
    this.expansionDesign = design;
    this.config.expansionDesign = design;
    const meta = EXPANSION_DESIGNS.find((d) => d.id === design);
    if (meta && this.stage === 'PLAYING') {
      this.addNews(`Expansion pattern set to ${meta.name}.`, 'info');
    }
    this.uiNotify?.();
  }

  public setExpansionControls(partial: Partial<ExpansionControlsConfig>): void {
    this.expansionControls = {
      ...this.expansionControls,
      ...partial,
    };
    this.config.expansionControls = { ...this.expansionControls };
    this.uiNotify?.();
  }

  public resetExpansionControls(): void {
    this.expansionControls = { ...DEFAULT_EXPANSION_CONTROLS };
    this.config.expansionControls = { ...this.expansionControls };
    this.uiNotify?.();
  }

  public getPeaceRemainingWith(targetId: number): number {
    return this.diplomacy.getTruceRemaining(this.playerId, targetId, this.elapsedSeconds);
  }

  public hasPeaceTreatyWith(targetId: number): boolean {
    return this.diplomacy.hasPeaceTreaty(this.playerId, targetId, this.elapsedSeconds);
  }

  public withdrawPeaceWith(targetId: number): {
    ok: boolean;
    reason?: string;
    trustDelta: number;
    hostilityDelta: number;
    reputationDelta: number;
  } {
    const player = this.getPlayer();
    const rival = this.nations[targetId];
    if (!player || !rival || targetId === player.id) {
      return { ok: false, reason: 'invalid rival', trustDelta: 0, hostilityDelta: 0, reputationDelta: 0 };
    }
    const res = this.diplomacy.withdrawPeaceTreaty(player, rival, this.nations, this.elapsedSeconds);
    if (res.ok) {
      this.showBanner(
        'Peace Treaty Withdrawn',
        `${rival.name}: Trust ${res.trustDelta}, Hostility +${res.hostilityDelta}, Rep ${res.reputationDelta}`,
        'purple',
        3.6
      );
      soundEngine.playWarHorn();
      this.uiNotify?.();
    } else if (res.reason) {
      this.showBanner('No Active Peace', res.reason, 'gold', 2.2);
    }
    return res;
  }

  public offerPeaceTo(targetId: number): void {
    const player = this.getPlayer();
    const foe = this.nations[targetId];
    if (!player || !foe || targetId === player.id) return;
    const res = this.diplomacy.evaluatePeaceOffer(player, foe, this.nations, this.elapsedSeconds);
    if (res.accept) {
      this.diplomacy.signTreaty('nap', player, foe, this.elapsedSeconds, { durationSec: 120 });
      this.cancelHostilities(player.id, foe.id);
      this.showBanner('Ceasefire Signed', `${foe.name} accepted a 120s truce (${res.reason}).`, 'green', 2.8);
    } else {
      this.addNews(`${foe.name} rejected your peace offer: ${res.reason}.`, 'danger', foe.x, foe.y);
      this.showBanner('Peace Rejected', `${foe.name} ${res.reason}.`, 'purple', 2.8);
    }
    this.uiNotify?.();
  }

  public respondToProposal(proposalId: number, decision: 'accept' | 'reject' | 'delay'): void {
    this.diplomacy.resolveProposal(proposalId, decision, this.nations, this.elapsedSeconds);
    if (decision === 'accept') soundEngine.playTech();
    this.uiNotify?.();
  }

  public toggleTrade(targetId: number): void {
    const player = this.getPlayer();
    const rival = this.nations[targetId];
    if (!player || !rival || targetId === player.id) return;
    if (player.tradingWith.includes(targetId)) {
      player.tradingWith = player.tradingWith.filter((id) => id !== targetId);
      this.addNews(`Stopped trading with ${rival.name}.`, 'info');
    } else {
      player.tradingWith.push(targetId);
      this.addNews(`Trade agreement opened with ${rival.name}!`, 'gold');
      soundEngine.playSelect();
    }
    this.uiNotify?.();
  }

  public sendGold(targetId: number, amount = 50_000): void {
    const player = this.getPlayer();
    const rival = this.nations[targetId];
    if (!player || !rival || player.gold < amount) return;
    player.gold -= amount;
    rival.gold += amount;
    const toast: AidTransferToast = {
      id: this.nextId++,
      kind: 'gold_sent',
      fromId: player.id,
      toId: rival.id,
      amount,
      purpose: 'diplomatic gift',
      timestamp: this.elapsedSeconds,
      timer: 5.0,
    };
    this.aidToasts.unshift(toast);
    if (this.aidToasts.length > 4) this.aidToasts.pop();
    this.aidLog.unshift({ ...toast });
    if (this.aidLog.length > 40) this.aidLog.pop();
    this.uiNotify?.();
  }

  public getSuperpowers(): Nation[] {
    return this.nations
      .filter((n) => n && n.alive && n.isSuperpower)
      .sort((a, b) => (b.powerScore || 0) - (a.powerScore || 0));
  }

  public getChokepoints(): Landmark[] {
    return this.landmarks
      .filter((l) => l.isChokepoint || l.kind === 'canal')
      .sort((a, b) => (b.effectiveGoldPerSec || b.goldPerSec) - (a.effectiveGoldPerSec || a.goldPerSec));
  }

  public toggleTradeBlockade(targetId: number, actorId = this.playerId): boolean {
    const actor = this.nations[actorId];
    const target = this.nations[targetId];
    if (!actor || !target || !actor.alive || !target.alive || actor.id === target.id) return false;
    if (!actor.isSuperpower) {
      if (actor.isPlayer) {
        this.showBanner('Superpower required', 'Reach top-4 power rank to blockade rival trade routes.', 'purple', 2.8);
      }
      return false;
    }
    if (!actor.tradeBlockedTargets) actor.tradeBlockedTargets = [];
    const idx = actor.tradeBlockedTargets.indexOf(targetId);
    if (idx >= 0) {
      actor.tradeBlockedTargets.splice(idx, 1);
      if (actor.isPlayer || target.isPlayer) {
        this.addNews(`${actor.name} lifted trade blockade on ${target.name}.`, 'info', target.x, target.y);
      }
    } else {
      actor.tradeBlockedTargets.push(targetId);
      const rel = this.diplomacy.getRelation(targetId, actorId);
      if (rel) {
        rel.hostility = Math.min(100, rel.hostility + 22);
        rel.trust = Math.max(0, rel.trust - 14);
      }
      // Immediately mark any in-transit trade boats owned by or bound for target
      for (const b of this.boats) {
        if (b.isTrade && (b.ownerId === targetId || b.destinationOwnerId === targetId)) {
          b.blockedBy = actorId;
        }
      }
      if (actor.isPlayer || target.isPlayer) {
        this.addNews(`${actor.name} blockaded ${target.name}'s trade routes!`, 'danger', target.x, target.y);
        if (actor.isPlayer) soundEngine.playWarHorn();
      }
    }
    this.uiNotify?.();
    return true;
  }

  public setTradeReroute(landmarkId: string | null, actorId = this.playerId): boolean {
    const actor = this.nations[actorId];
    if (!actor || !actor.alive) return false;
    if (!actor.isSuperpower) {
      if (actor.isPlayer) {
        this.showBanner('Superpower required', 'Become a Superpower to redirect global shipping lanes.', 'purple', 2.8);
      }
      return false;
    }
    if (landmarkId === null) {
      actor.tradeRerouteLandmarkId = null;
      if (actor.isPlayer) this.addNews('Trade route redirection cleared.', 'info');
      this.uiNotify?.();
      return true;
    }
    const lm = this.landmarks.find((l) => l.id === landmarkId && (l.isChokepoint || l.kind === 'canal'));
    if (!lm || lm.ownerId !== actor.id) {
      if (actor.isPlayer) {
        this.showBanner('Hold chokepoint first', 'Capture a strategic canal or strait to reroute traffic there.', 'purple', 2.6);
      }
      return false;
    }
    actor.tradeRerouteLandmarkId = lm.id;
    if (actor.isPlayer) {
      this.addNews(`Global trade diverted through ${lm.name}!`, 'gold', lm.x, lm.y);
      soundEngine.playSelect();
    }
    this.uiNotify?.();
    return true;
  }

  private getBlockaderOf(nationId: number): number | undefined {
    for (const n of this.nations) {
      if (n && n.alive && n.isSuperpower && n.tradeBlockedTargets?.includes(nationId)) {
        return n.id;
      }
    }
    return undefined;
  }

  /**
   * Intelligent safest-spot infrastructure placement:
   * - Cities, factories, barracks, airports & launch pads maximize REAL distance from hostile borders!
   * - Ports choose safe coastal water furthest from rival land frontiers.
   * - SAM defence protects the nation's highest-value cluster of cities, factories & launch pads.
   * - Bunkers hold threatened enemy borders.
   */
  public getOptimalBuildSpot(nation: Nation, slot: BuildingSlotId): [number, number] | null {
    const { width, height, terrain } = this.map;
    const isPort = slot === 'port' || slot === 'warship';
    const isBunker = slot === 'bunker';
    const isSam = slot === 'sam';
    const isAmbitious = nation.ambitionTier === 'major' || nation.ambitionTier === 'rising' || !!nation.isSuperpower;

    // Gather sampled foreign/enemy border points around this nation for real safety distance!
    const maxSpanCap = Math.max(280, Math.round(width * 0.18));
    const span = Math.max(64, Math.min(maxSpanCap, Math.ceil(Math.sqrt(Math.max(25, nation.pixels)) * 2.8)));
    const x0 = Math.max(2, Math.floor(nation.x - span));
    const y0 = Math.max(2, Math.floor(nation.y - span));
    const x1 = Math.min(width - 3, Math.ceil(nation.x + span));
    const y1 = Math.min(height - 3, Math.ceil(nation.y + span));

    const enemyPts: Array<[number, number]> = [];
    const eStep = Math.max(4, Math.floor(span / 24));
    for (let y = y0; y <= y1; y += eStep) {
      const row = y * width;
      for (let x = x0; x <= x1; x += eStep) {
        const o = this.ownerGrid[row + x];
        if (o !== nation.id && o !== OWNER_OCEAN && o !== OWNER_FREE) {
          enemyPts.push([x, y]);
        }
      }
    }

    const coreAssets = isSam
      ? this.buildings.filter((b) => b.ownerId === nation.id && (b.type === 'city' || b.type === 'factory' || b.type === 'launchpad'))
      : [];

    const minSpace = 24 * (width / 900);
    const minSpace2 = minSpace * minSpace;
    const step = Math.max(3, Math.floor(span / 28));
    let best: [number, number] | null = null;
    let bestScore = -1e9;

    for (let y = y0; y <= y1; y += step) {
      for (let x = x0; x <= x1; x += step) {
        const idx = y * width + x;
        if (this.ownerGrid[idx] !== nation.id) continue;
        let nearB = false;
        for (let bi = 0; bi < this.buildings.length; bi++) {
          const b = this.buildings[bi];
          if ((b.x - x) ** 2 + (b.y - y) ** 2 < minSpace2) {
            nearB = true;
            break;
          }
        }
        if (nearB) continue;

        let adjWater = false;
        let adjEnemy = false;
        for (let dy = -2; dy <= 2; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= height) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= width) continue;
            const ni = yy * width + xx;
            if (terrain[ni] === 0) adjWater = true;
            else if (this.ownerGrid[ni] !== nation.id && this.ownerGrid[ni] !== OWNER_OCEAN && this.ownerGrid[ni] !== OWNER_FREE) adjEnemy = true;
          }
        }
        if (isPort && !adjWater) continue;

        // Real minimum distance to closest hostile nation border (capped cleanly so interior scores meaningfully)
        let minEnemyDist = 180;
        for (let ei = 0; ei < enemyPts.length; ei++) {
          const d = Math.hypot(enemyPts[ei][0] - x, enemyPts[ei][1] - y);
          if (d < minEnemyDist) minEnemyDist = d;
        }

        let score = this.rng.range(0, 4);
        if (isBunker) {
          score += (adjEnemy ? 90 : 0) + Math.max(0, 120 - minEnemyDist) * 0.9;
        } else if (isSam) {
          let protectedVal = 0;
          const sr = this.getSlotRadius('sam');
          for (const a of coreAssets) {
            if (Math.hypot(a.x - x, a.y - y) <= sr) {
              protectedVal += a.type === 'launchpad' ? 60 : a.type === 'city' ? 45 : 35;
            }
          }
          score += protectedVal + minEnemyDist * 0.45;
        } else if (isPort) {
          score += 40 + minEnemyDist * (isAmbitious ? 1.5 : 1.0);
        } else {
          // Cities, Factories, Barracks, Airports, Launch Pads -> DEEPEST SAFEST INTERIOR!
          const safeWeight = isAmbitious ? 1.8 : 1.25;
          score += minEnemyDist * safeWeight - (adjEnemy ? 120 : 0);
          // Slight preference near largest landmass center for maximum defense depth
          const dc = Math.hypot(x - nation.x, y - nation.y);
          score -= dc * 0.14;
        }

        if (score > bestScore) {
          bestScore = score;
          best = [x, y];
        }
      }
    }
    return best;
  }

  public placeBuildingOrWeapon(nation: Nation, slot: BuildingSlotId, tx: number, ty: number): boolean {
    if (slot === 'barracks' && this.gameplayMode === 'classic') return false;
    const cost = this.getActionCost(slot, nation);
    if (nation.gold < cost) return false;
    const { width, height } = this.map;
    const x = Math.max(2, Math.min(width - 3, Math.floor(tx)));
    const y = Math.max(2, Math.min(height - 3, Math.floor(ty)));
    const idx = y * width + x;

    // Weapons: Paratrooper, Cruise Missile, Nuke, MIRV
    if (slot === 'paratrooper') {
      const targetOwner = this.ownerGrid[idx];
      if (targetOwner >= 0) {
        const harm = this.canHarm(nation.id, targetOwner);
        if (!harm.ok) {
          if (nation.isPlayer) this.showBanner('Cannot drop here', harm.reason || 'Invalid target.', 'purple', 2.4);
          return false;
        }
      } else if (targetOwner === OWNER_OCEAN) {
        if (nation.isPlayer) this.showBanner('Select land target', 'Paratroopers cannot land in ocean water.', 'purple', 2.2);
        return false;
      } else if (this.protectionRemaining > 0) {
        for (let dy = -5; dy <= 5; dy++) {
          for (let dx = -5; dx <= 5; dx++) {
            const nx = Math.max(0, Math.min(width - 1, x + dx));
            const ny = Math.max(0, Math.min(height - 1, y + dy));
            const o = this.ownerGrid[ny * width + nx];
            if (o >= 0 && o !== nation.id) {
              if (nation.isPlayer) this.showBanner('Protection active', 'Cannot air-drop on or adjacent to rival nations yet.', 'gold', 2.4);
              return false;
            }
          }
        }
      }
      const airports = this.buildings.filter((b) => b.ownerId === nation.id && b.type === 'airport');
      if (airports.length === 0) {
        if (nation.isPlayer) this.showBanner('Build an Airport first', 'Paratroopers launch from Airports.', 'purple', 2.4);
        return false;
      }
      const dropRange = this.getSlotRadius('airport');
      let airport = airports[0];
      let bestD = Infinity;
      for (const ap of airports) {
        const d = Math.hypot(ap.x - x, ap.y - y);
        if (d < bestD) {
          bestD = d;
          airport = ap;
        }
      }
      if (bestD > dropRange) {
        if (nation.isPlayer) this.showBanner('Out of Airport range', 'Choose a landing spot inside your Airport circle.', 'purple', 2.4);
        return false;
      }
      nation.gold -= cost;
      this.planes.push({
        id: this.nextId++,
        ownerId: nation.id,
        x: airport.x,
        y: airport.y,
        startX: airport.x,
        startY: airport.y,
        targetX: x,
        targetY: y,
        progress: 0,
        speed: 0.42,
        troops: Math.max(3000, Math.round(nation.troopCap * 0.14)),
        shotDown: false,
        color: nation.color,
        targetOwnerId: targetOwner >= 0 ? targetOwner : undefined,
      });
      if (nation.isPlayer) soundEngine.playDeploy();
      this.uiNotify?.();
      return true;
    }

    if (slot === 'missile' || slot === 'nuke' || slot === 'mirv') {
      const targetOwner = this.ownerGrid[idx];
      if (targetOwner >= 0 && targetOwner !== nation.id) {
        const harm = this.canHarm(nation.id, targetOwner);
        if (!harm.ok) {
          if (nation.isPlayer) this.showBanner('Cannot strike target', harm.reason || 'Invalid target.', 'purple', 2.4);
          return false;
        }
      }
      const blastR = this.getSlotRadius(slot);
      if (this.protectionRemaining > 0) {
        const checkR = Math.ceil(blastR + (slot === 'mirv' ? blastR * 0.9 : 0));
        const rStep = Math.max(1, Math.floor(checkR / 8));
        for (let py = Math.max(0, y - checkR); py <= Math.min(height - 1, y + checkR); py += rStep) {
          const row = py * width;
          for (let px = Math.max(0, x - checkR); px <= Math.min(width - 1, x + checkR); px += rStep) {
            const o = this.ownerGrid[row + px];
            if (o >= 0 && o !== nation.id) {
              if (nation.isPlayer) this.showBanner('Protection active', 'Weapons cannot target rival nations during protection.', 'gold', 2.4);
              return false;
            }
          }
        }
      }
      const pads = this.buildings.filter((b) => b.ownerId === nation.id && b.type === 'launchpad');
      if (pads.length === 0) {
        if (nation.isPlayer) this.showBanner('Build a Launch Pad', 'Missiles require a Launch Pad (SRBM/MRBM/IRBM/ICBM).', 'purple', 2.8);
        return false;
      }
      const pad = this.getPadForTarget(nation.id, x, y, slot);
      if (!pad) {
        if (nation.isPlayer) {
          const msg =
            slot === 'mirv'
              ? 'Requires an ICBM Launch Pad (Lv 4, Superpower only).'
              : slot === 'nuke'
              ? 'Requires an MRBM Launch Pad (Lv 2+) in range.'
              : 'Target is out of your Launch Pad range. Upgrade to MRBM/IRBM/ICBM!';
          this.showBanner('Out of Launch Pad range', msg, 'purple', 3.0);
        }
        return false;
      }
      nation.gold -= cost;
      const count = slot === 'mirv' ? 5 : 1;
      const spread = blastR * 0.9;
      for (let i = 0; i < count; i++) {
        const ox = count > 1 ? this.rng.range(-spread, spread) : 0;
        const oy = count > 1 ? this.rng.range(-spread * 0.8, spread * 0.8) : 0;
        const txClamped = Math.max(4, Math.min(width - 4, x + ox));
        const tyClamped = Math.max(4, Math.min(height - 4, y + oy));
        const subOwner = this.ownerGrid[Math.floor(tyClamped) * width + Math.floor(txClamped)];
        if (nation.isPlayer && subOwner >= 0 && subOwner !== nation.id) {
          this.markPlayerAttackedNation(subOwner);
        }
        this.missiles.push({
          id: this.nextId++,
          ownerId: nation.id,
          kind: slot,
          startX: pad.x,
          startY: pad.y,
          targetX: txClamped,
          targetY: tyClamped,
          progress: 0,
          speed: slot === 'missile' ? 0.82 : 0.52,
          radius: slot === 'mirv' ? blastR * 0.55 : blastR,
          color: slot === 'nuke' ? '#F97316' : '#EF4444',
          targetOwnerId: subOwner >= 0 ? subOwner : targetOwner >= 0 ? targetOwner : undefined,
        });
      }
      if (nation.isPlayer) soundEngine.playStrike();
      this.addNews(`${nation.name} launched a ${slot.toUpperCase()} strike from ${this.getLaunchPadTierName(pad.level)} pad!`, 'danger', x, y);
      this.uiNotify?.();
      return true;
    }

    if (slot === 'warship') {
      const spawn = this.findNearestWater(x, y, 28);
      if (!spawn) {
        if (nation.isPlayer) this.showBanner('Select coastal water', 'Warships must be launched in ocean water.', 'purple', 2.2);
        return false;
      }
      let patrolRoute: [number, number][] | null = null;
      for (let t = 0; t < 6; t++) {
        const cand = this.findNearestWater(
          spawn[0] + this.rng.range(-120, 120),
          spawn[1] + this.rng.range(-90, 90),
          24
        );
        if (cand && Math.hypot(cand[0] - spawn[0], cand[1] - spawn[1]) > 25) {
          patrolRoute = this.seaRouter.findRoute(spawn[0], spawn[1], cand[0], cand[1]);
          if (patrolRoute) break;
        }
      }
      const endPt = patrolRoute ? patrolRoute[patrolRoute.length - 1] : spawn;
      const wp0 = patrolRoute && patrolRoute.length > 1 ? patrolRoute[1] : endPt;
      nation.gold -= cost;
      this.boats.push({
        id: this.nextId++,
        ownerId: nation.id,
        isTrade: false,
        isWarship: true,
        x: spawn[0],
        y: spawn[1],
        startX: spawn[0],
        startY: spawn[1],
        targetX: endPt[0],
        targetY: endPt[1],
        progress: 0,
        speed: 24,
        troops: 0,
        goldValue: 0,
        color: nation.color,
        waypoints: patrolRoute || [spawn, endPt],
        waypointIdx: 1,
        heading: Math.atan2(wp0[1] - spawn[1], wp0[0] - spawn[0]),
      });
      if (nation.isPlayer) soundEngine.playDeploy();
      this.uiNotify?.();
      return true;
    }

    // Standard land buildings (check if clicking existing building to upgrade!)
    const existing = this.buildings.find(
      (b) => b.ownerId === nation.id && b.type === slot && (b.x - x) ** 2 + (b.y - y) ** 2 < 10 * 10
    );
    if (existing) {
      return this.upgradeBuilding(existing, nation);
    }

    if (this.ownerGrid[idx] !== nation.id) return false;
    nation.gold -= cost;
    const placed: PlacedBuilding = {
      id: this.nextId++,
      type: slot,
      ownerId: nation.id,
      x,
      y,
      level: 1,
      cooldown: 0,
    };
    this.buildings.push(placed);
    this.buildingAtCell.set(idx, placed);
    nation.buildingCounts[slot] = (nation.buildingCounts[slot] || 0) + 1;
    this.recomputeNationRates(nation);
    if (slot === 'launchpad') {
      // Powerful nations react aggressively if a rival places a Launch Pad reaching their borders!
      this.alertThreatenedPowersOfPad(nation, placed);
    }
    if (nation.isPlayer) {
      soundEngine.playBuild();
      this.checkMissions();
    }
    this.uiNotify?.();
    return true;
  }

  public upgradeBuilding(b: PlacedBuilding, nation: Nation): boolean {
    const maxLv = this.getBuildingMaxLevel(b.type);
    if (b.level >= maxLv) return false;
    if (b.type === 'launchpad' && b.level === 3 && !nation.isSuperpower) {
      if (nation.isPlayer) {
        this.showBanner('Superpower required', 'ICBM (Lv 4) Launch Pads are restricted to Superpowers!', 'purple', 3.0);
      }
      return false;
    }
    const cost = this.getUpgradeCost(b, nation);
    if (nation.gold < cost) return false;
    nation.gold -= cost;
    b.level++;
    this.recomputeNationRates(nation);
    if (b.type === 'launchpad') {
      const tier = this.getLaunchPadTierName(b.level);
      this.addNews(`${nation.name} upgraded a Launch Pad to ${tier}!`, 'gold', b.x, b.y);
      this.alertThreatenedPowersOfPad(nation, b);
    } else if (nation.isPlayer) {
      this.addNews(`Upgraded ${b.type} to Lv ${b.level}!`, 'success', b.x, b.y);
    }
    if (nation.isPlayer) soundEngine.playBuild();
    this.uiNotify?.();
    return true;
  }

  private alertThreatenedPowersOfPad(owner: Nation, pad: PlacedBuilding): void {
    const range = this.getLaunchPadRange(pad.level);
    for (const r of this.nations) {
      if (!r || !r.alive || r.id === owner.id || r.allies.includes(owner.id)) continue;
      const dist = Math.hypot(r.x - pad.x, r.y - pad.y);
      if (dist <= range + 25) {
        const rel = this.diplomacy.getRelation(r.id, owner.id);
        if (rel) {
          rel.hostility = Math.min(100, rel.hostility + (pad.level >= 3 ? 28 : 16));
          rel.fear = Math.min(100, rel.fear + (pad.level >= 3 ? 22 : 10));
        }
        if (r.isPlayer) {
          this.showBanner('Missile Threat!', `${owner.name}'s ${this.getLaunchPadTierName(pad.level)} pad can reach your borders!`, 'purple', 3.6);
        }
      }
    }
  }

  public tryUpgradeBuildingAt(tx: number, ty: number): boolean {
    const player = this.getPlayer();
    for (const b of this.buildings) {
      if (b.ownerId !== player.id) continue;
      if ((b.x - tx) ** 2 + (b.y - ty) ** 2 < 10 * 10) {
        return this.upgradeBuilding(b, player);
      }
    }
    return false;
  }

  public clickMap(tx: number, ty: number): void {
    const { width, height, terrain } = this.map;
    const x = Math.max(0, Math.min(width - 1, Math.floor(tx)));
    const y = Math.max(0, Math.min(height - 1, Math.floor(ty)));
    const idx = y * width + x;

    if (this.stage === 'CHOOSING_START') {
      this.movePlayerStart(x, y);
      return;
    }
    if (this.stage !== 'PLAYING') return;

    const player = this.getPlayer();
    if (!player || !player.alive) return;

    // 1. Placement mode active?
    if (this.activeBuildSlot) {
      const ok = this.placeBuildingOrWeapon(player, this.activeBuildSlot, x, y);
      if (ok && !this.severalBuildMode) this.activeBuildSlot = null;
      return;
    }

    const clickedOwner = this.ownerGrid[idx];

    // 2. Clicked own land -> check building upgrade first
    if (clickedOwner === player.id) {
      if (this.tryUpgradeBuildingAt(x, y)) return;
      return;
    }

    // 3. Clicked water -> ignore
    if (terrain[idx] === 0) return;

    // 4. Unified harm check (protection, alliances, active truce)
    if (clickedOwner >= 0) {
      const harm = this.canHarm(player.id, clickedOwner);
      if (!harm.ok) {
        if (this.protectionRemaining > 0) {
          this.showBanner('Protection active', 'Nations cannot attack each other yet. Expand onto free land & tribes!', 'gold', 2.4);
        } else if (this.isSameOrAllied(player.id, clickedOwner)) {
          this.showBanner('Allied nation', 'Right-click to break the alliance first.', 'purple', 2.0);
        } else {
          this.showBanner('Cannot attack', harm.reason || 'Peace treaty active.', 'purple', 2.2);
        }
        return;
      }
    }

    // 6. Launch organic frontier expansion OR naval boat crossing if not touching border!
    const started = this.launchExpansionAt(player, x, y, this.sendPercent);
    if (!started) {
      this.launchBoatToward(player, x, y, this.sendPercent);
    }
  }

  public launchExpansionAt(nation: Nation, tx: number, ty: number, percent: number): boolean {
    const { width, height } = this.map;
    const ix = Math.max(0, Math.min(width - 1, Math.floor(tx)));
    const iy = Math.max(0, Math.min(height - 1, Math.floor(ty)));
    const clickIdx = iy * width + ix;
    const targetOwner = this.ownerGrid[clickIdx];
    const clickBlk = (iy >> 5) * this.blkW + (ix >> 5);
    if (
      !this.blockHasOwner(clickBlk, targetOwner) ||
      (ix > 0 && !this.blockHasOwner((iy >> 5) * this.blkW + ((ix - 1) >> 5), this.ownerGrid[clickIdx - 1])) ||
      (ix < width - 1 && !this.blockHasOwner((iy >> 5) * this.blkW + ((ix + 1) >> 5), this.ownerGrid[clickIdx + 1]))
    ) {
      this.rebuildBlockMasks();
    }
    if (!this.canHarm(nation.id, targetOwner).ok) return false;
    if (nation.troops < 150) return false;

    const existing = this.waves.find((w) => w.ownerId === nation.id && w.targetId === targetOwner && w.active);
    if (!nation.isPlayer) {
      // Prevent AI from stacking 50% dumps onto the same front every 0.1s tick!
      const isUnderAtk = this.isNationUnderAttack(nation.id);
      if (existing) {
        const lastRe = this.waveLastReinforceTime.get(existing.id) ?? -999;
        const throttle = isUnderAtk ? 0.85 : 1.35;
        if (this.elapsedSeconds - lastRe < throttle && existing.troops >= Math.max(250, nation.troops * 0.22)) {
          return false;
        }
      }
      // Cap total active wave deployment so AI keeps real homeland garrison instead of dumping 100% of troops
      let deployed = 0;
      for (let wi = 0; wi < this.waves.length; wi++) {
        const w = this.waves[wi];
        if (w.active && w.ownerId === nation.id) deployed += w.troops;
      }
      const totalForce = nation.troops + deployed;
      if (deployed > totalForce * (isUnderAtk ? 0.78 : 0.72) && existing) {
        return false;
      }
    }

    // Gather the FULL shared border across targetOwner (spatial 32x32 block pruning preserving exact row-major frontier order!)
    const frontier: number[] = [];
    const seen = new Set<number>();
    const targetNation = targetOwner >= 0 ? this.nations[targetOwner] : undefined;
    const targetTribe = targetOwner <= -10 ? this.tribes[decodeTribeId(targetOwner)] : undefined;
    const maxScanCap = Math.max(360, Math.round(width * 0.18));
    const scanBase = targetNation && targetNation.pixels <= 3600
      ? Math.max(120, Math.floor(Math.sqrt(Math.max(25, targetNation.pixels)) * 4.2))
      : Math.max(90, Math.floor(Math.sqrt(Math.max(25, nation.pixels)) * 2.8));
    const scanR = Math.min(maxScanCap, scanBase);
    let x0 = Math.max(1, ix - scanR);
    let y0 = Math.max(1, iy - scanR);
    let x1 = Math.min(width - 2, ix + scanR);
    let y1 = Math.min(height - 2, iy + scanR);
    if (targetTribe && targetTribe.alive) {
      const tr = targetTribe.radius + 4;
      x0 = Math.max(x0, Math.floor(targetTribe.x - tr));
      y0 = Math.max(y0, Math.floor(targetTribe.y - tr));
      x1 = Math.min(x1, Math.ceil(targetTribe.x + tr));
      y1 = Math.min(y1, Math.ceil(targetTribe.y + tr));
    }

    const scanBorderWindow = (wx0: number, wy0: number, wx1: number, wy1: number) => {
      if (wx0 > wx1 || wy0 > wy1) return;
      const by0 = wy0 >> 5;
      const by1 = wy1 >> 5;
      const bx0 = wx0 >> 5;
      const bx1 = wx1 >> 5;
      for (let by = by0; by <= by1; by++) {
        const yStart = Math.max(wy0, by << 5);
        const yEnd = Math.min(wy1, (by << 5) + 31);
        const bRow = by * this.blkW;
        for (let y = yStart; y <= yEnd; y++) {
          const row = y * width;
          for (let bx = bx0; bx <= bx1; bx++) {
            const bIdx = bRow + bx;
            if (!this.blockHasOwner(bIdx, targetOwner)) continue;
            if (!this.blockOrNbrHasOwner(bx, by, nation.id)) continue;
            const xStart = Math.max(wx0, bx << 5);
            const xEnd = Math.min(wx1, (bx << 5) + 31);
            for (let x = xStart; x <= xEnd; x++) {
              const i = row + x;
              if (this.ownerGrid[i] !== targetOwner) continue;
              if (
                this.ownerGrid[i - 1] === nation.id ||
                this.ownerGrid[i + 1] === nation.id ||
                this.ownerGrid[i - width] === nation.id ||
                this.ownerGrid[i + width] === nation.id ||
                this.ownerGrid[i - width - 1] === nation.id ||
                this.ownerGrid[i - width + 1] === nation.id ||
                this.ownerGrid[i + width - 1] === nation.id ||
                this.ownerGrid[i + width + 1] === nation.id
              ) {
                if (!seen.has(i)) {
                  seen.add(i);
                  frontier.push(i);
                }
              }
            }
          }
        }
      }
    };

    scanBorderWindow(x0, y0, x1, y1);

    // Fallback: bounded scan around the attacker's territory (avoids 2-5M full-map stalls!)
    if (frontier.length === 0) {
      const atkSpan = Math.max(120, Math.min(Math.max(380, Math.round(width * 0.20)), Math.ceil(Math.sqrt(Math.max(25, nation.pixels)) * 3.0)));
      const ax0 = Math.max(1, Math.floor(nation.x - atkSpan));
      const ay0 = Math.max(1, Math.floor(nation.y - atkSpan));
      const ax1 = Math.min(width - 2, Math.ceil(nation.x + atkSpan));
      const ay1 = Math.min(height - 2, Math.ceil(nation.y + atkSpan));
      scanBorderWindow(ax0, ay0, ax1, ay1);
    }

    if (frontier.length === 0) return false;

    const rawSend = Math.max(100, Math.floor(nation.troops * percent));
    // AI nations strictly preserve homeland reserve so they never hit 0% -> instant 100% oscillation;
    // player can still commit up to 90% when explicitly selecting 100%.
    const aiUnderAtk = !nation.isPlayer && this.isNationUnderAttack(nation.id);
    const minReserveKeep = nation.isPlayer
      ? Math.floor(nation.troops * 0.10)
      : Math.max(
          Math.floor(nation.troops * (aiUnderAtk ? 0.22 : 0.28)),
          Math.min(Math.floor(nation.troops * 0.55), Math.floor(nation.troopCap * 0.16))
        );
    const maxAllowed = Math.max(0, Math.floor(nation.troops - minReserveKeep));
    const sendTroops = Math.min(rawSend, maxAllowed);
    if (sendTroops < 100) return false;
    nation.troops = Math.max(0, nation.troops - sendTroops);
    nation.lastExpansionTime = this.elapsedSeconds;

    // Record war & check treaty violations/betrayals if attacking another nation!
    let attackedDefender: Nation | null = null;
    if (targetOwner >= 0 && this.nations[targetOwner]) {
      const def = this.nations[targetOwner];
      attackedDefender = def;
      const alreadyAtWar = this.getActiveWarsWith(nation.id).includes(def.id);
      this.directionalWars.set(this.dirWarKey(nation.id, def.id), this.elapsedSeconds);
      if (nation.isPlayer) {
        this.markPlayerAttackedNation(def.id);
      }
      // Wake up defender AI instantaneously (P1 survival event + retaliation memory!)
      if (!def.isPlayer) {
        def.aiTimer = 0;
        this.lightweightAI.recordAggression(
          def.id,
          nation.id,
          Math.max(12, Math.round(sendTroops / 250)),
          this.elapsedSeconds
        );
        this.aiScheduler.enqueue(
          def.id,
          AIPriority.CRITICAL_SURVIVAL,
          'attack_started',
          this.elapsedSeconds,
          0,
          true
        );
      }
      if (!alreadyAtWar) {
        this.diplomacy.recordAttack(nation, def, this.nations, this.elapsedSeconds);
      }
    }

    // Compute initial front centroid for the front troop badge
    let fxSum = 0;
    let fySum = 0;
    for (let i = 0; i < frontier.length; i++) {
      const fi = frontier[i];
      fxSum += fi % width;
      fySum += (fi / width) | 0;
    }
    const initFrontX = fxSum / frontier.length;
    const initFrontY = fySum / frontier.length;

    // Limit concurrent waves per nation; reinforcing adds to the same pool so the front visibly speeds up!
    if (existing) {
      existing.troops += sendTroops;
      existing.targetX = existing.targetX !== undefined ? existing.targetX * 0.65 + ix * 0.35 : ix;
      existing.targetY = existing.targetY !== undefined ? existing.targetY * 0.65 + iy * 0.35 : iy;
      this.waveLastReinforceTime.set(existing.id, this.elapsedSeconds);
      const q = this.ensureWaveQueue(existing);
      const isFree = targetOwner === OWNER_FREE || targetOwner === OWNER_SCORCHED;
      for (let i = 0; i < frontier.length; i++) {
        const fi = frontier[i];
        const fx = fi % width;
        const fy = (fi / width) | 0;
        const distBias = isFree ? Math.hypot(fx - ix, fy - iy) * 0.08 : 0;
        this.pushCellToWave(q, existing, fi, 0, distBias);
      }
      existing.targetRate = this.computeFrontDepthRate(
        existing.troops,
        targetOwner,
        nation.id,
        frontier[0],
        q.heap.size,
        frontier.length
      );
    } else {
      const waveId = this.nextId++;
      const initRate = this.computeFrontDepthRate(
        sendTroops,
        targetOwner,
        nation.id,
        frontier[0],
        frontier.length,
        frontier.length
      );
      const wave: ExpansionWave = {
        id: waveId,
        ownerId: nation.id,
        targetId: targetOwner,
        troops: sendTroops,
        frontier,
        queued: null,
        speedBudget: 0,
        smoothedRate: initRate,
        targetRate: initRate,
        frontX: initFrontX,
        frontY: initFrontY,
        originX: nation.x,
        originY: nation.y,
        targetX: ix,
        targetY: iy,
        color: nation.color,
        active: true,
      };
      const q = { heap: new AttackMinHeap(Math.max(256, frontier.length * 2)), seen: new Set<number>() };
      this.waveQueues.set(waveId, q);
      const isFree = targetOwner === OWNER_FREE || targetOwner === OWNER_SCORCHED;
      for (let i = 0; i < frontier.length; i++) {
        const fi = frontier[i];
        const fx = fi % width;
        const fy = (fi / width) | 0;
        const distBias = isFree ? Math.hypot(fx - ix, fy - iy) * 0.08 : 0;
        this.pushCellToWave(q, wave, fi, 0, distBias);
      }
      this.waves.push(wave);
      this.waveLastReinforceTime.set(waveId, this.elapsedSeconds);
      if (nation.isPlayer) soundEngine.playDeploy();
    }

    // Trigger instant same-frame counter-reaction + urgent ally SOS call for attacked nations!
    if (attackedDefender && attackedDefender.alive && this.protectionRemaining <= 0) {
      this.diplomacy.triggerUrgentAllyCall(attackedDefender, nation, this.nations, this.elapsedSeconds);
      if (!attackedDefender.isPlayer && !this.inInstantReact) {
        this.inInstantReact = true;
        try {
          this.dispatchNationAI(attackedDefender, this.getAIDiffMult());
        } finally {
          this.inInstantReact = false;
        }
      }
    }
    return true;
  }

  private ensureWaveQueue(w: ExpansionWave): { heap: AttackMinHeap; seen: Set<number>; pocketSeeds?: number[] } {
    let q = this.waveQueues.get(w.id);
    if (!q) {
      q = { heap: new AttackMinHeap(Math.max(128, w.frontier.length * 2)), seen: new Set<number>() };
      this.waveQueues.set(w.id, q);
      for (let i = 0; i < w.frontier.length; i++) {
        this.pushCellToWave(q, w, w.frontier[i], 0, 0);
      }
    }
    return q;
  }

  /**
   * OpenFront / Blitz priority function for organic square-pixel concentric expansion:
   * - Pinched cells (>= 3 cardinal attacker neighbors) seal immediately (still pay troop cost).
   * - Higher attacker-neighbor count fills concave edges first for cohesive rounded fronts.
   * - Terrain defenseModifier bends fronts naturally around hills and mountains.
   * - Wave depth advances the border cleanly one concentric ring at a time.
   * - Deterministic micro-noise gives crisp organic pixel wobble without jagged spikes.
   */
  private pushCellToWave(
    q: { heap: AttackMinHeap; seen: Set<number> },
    w: ExpansionWave,
    cellIdx: number,
    depth: number,
    distBias: number,
    allowRepush = false
  ): void {
    const { width, height, terrain, defenseModifier } = this.map;
    if (!allowRepush && q.seen.has(cellIdx)) return;
    const owner = this.ownerGrid[cellIdx];
    if (owner === w.ownerId || owner === OWNER_OCEAN || terrain[cellIdx] === 0) return;
    const validTarget =
      w.targetId === OWNER_FREE || w.targetId === OWNER_SCORCHED
        ? owner === OWNER_FREE || owner === OWNER_SCORCHED
        : owner === w.targetId || owner === OWNER_SCORCHED;
    if (!validTarget) return;

    const x = cellIdx % width;
    const y = (cellIdx / width) | 0;
    const lOwn = x > 0 && this.ownerGrid[cellIdx - 1] === w.ownerId;
    const rOwn = x < width - 1 && this.ownerGrid[cellIdx + 1] === w.ownerId;
    const uOwn = y > 0 && this.ownerGrid[cellIdx - width] === w.ownerId;
    const dOwn = y < height - 1 && this.ownerGrid[cellIdx + width] === w.ownerId;
    const cardinalOwn = (lOwn ? 1 : 0) + (rOwn ? 1 : 0) + (uOwn ? 1 : 0) + (dOwn ? 1 : 0);

    let diagOwn = 0;
    if (x > 0 && y > 0 && this.ownerGrid[cellIdx - width - 1] === w.ownerId) diagOwn++;
    if (x < width - 1 && y > 0 && this.ownerGrid[cellIdx - width + 1] === w.ownerId) diagOwn++;
    if (x > 0 && y < height - 1 && this.ownerGrid[cellIdx + width - 1] === w.ownerId) diagOwn++;
    if (x < width - 1 && y < height - 1 && this.ownerGrid[cellIdx + width + 1] === w.ownerId) diagOwn++;

    const terrPenalty = ((defenseModifier[cellIdx] || 1.0) - 1.0) * 3.0;
    const noise = waveCellNoise(x, y, w.id) * 0.72;

    const isPinchedStrip = (lOwn && rOwn) || (uOwn && dOwn);
    if (cardinalOwn >= 3 || isPinchedStrip || (cardinalOwn === 2 && diagOwn >= 3)) {
      const urgency = cardinalOwn >= 4 ? -180 : cardinalOwn >= 3 ? -140 : -110;
      q.seen.add(cellIdx);
      q.heap.push(cellIdx, urgency + depth * 0.02 + noise * 0.1, depth);
      return;
    }

    // Spatial geometry shaping across all 12 Expansion Designs + Multi-Direction Spread Bias dial
    const ox = w.originX ?? w.frontX;
    const oy = w.originY ?? w.frontY;
    const tx = w.targetX ?? w.frontX;
    const ty = w.targetY ?? w.frontY;
    const adx = tx - ox;
    const ady = ty - oy;
    const aLen = Math.hypot(adx, ady);
    const ux = aLen > 1e-3 ? adx / aLen : 1;
    const uy = aLen > 1e-3 ? ady / aLen : 0;

    const rx = x - ox;
    const ry = y - oy;
    const fwd = rx * ux + ry * uy;
    const sPerp = -rx * uy + ry * ux;
    const perp = Math.abs(sPerp);
    const rad = Math.hypot(rx, ry);
    const ang = Math.atan2(ry, rx);

    const multiBias = this.expansionControls.multiDirectionBias;
    const design = this.expansionDesign;
    let designBias = 0;

    switch (design) {
      case 'blitz_spearhead': {
        const focusWeight = Math.max(0.05, 0.24 - multiBias * 0.08);
        designBias = perp * focusWeight - fwd * 0.065;
        break;
      }
      case 'concentric_shockwave': {
        designBias = rad * 0.36 - depth * 0.32 + Math.sin(rad * 0.32) * 0.35;
        break;
      }
      case 'pincer_envelopment': {
        const prongOffset = 22 + multiBias * 6;
        const armBonus = Math.max(0, 3.8 - Math.abs(perp - prongOffset) * 0.18);
        const centerPenalty = perp < 9 ? (9 - perp) * 0.42 : 0;
        designBias = centerPenalty - armBonus * (0.7 + multiBias * 0.35) - fwd * 0.025;
        break;
      }
      case 'coastal_ribbon': {
        const near1 =
          (x > 0 && terrain[cellIdx - 1] === 0) ||
          (x < width - 1 && terrain[cellIdx + 1] === 0) ||
          (y > 0 && terrain[cellIdx - width] === 0) ||
          (y < height - 1 && terrain[cellIdx + width] === 0);
        const near4 =
          !near1 &&
          ((x > 3 && terrain[cellIdx - 4] === 0) ||
            (x < width - 4 && terrain[cellIdx + 4] === 0) ||
            (y > 3 && terrain[cellIdx - width * 4] === 0) ||
            (y < height - 4 && terrain[cellIdx + width * 4] === 0));
        designBias = near1 ? -4.8 : near4 ? -2.3 : 1.4;
        break;
      }
      case 'diamond_phalanx': {
        const manhattan = Math.abs(rx) + Math.abs(ry);
        designBias = manhattan * 0.26 - depth * 0.3;
        break;
      }
      case 'crossfire_axes': {
        const axisDist = Math.min(Math.abs(rx), Math.abs(ry));
        const diagDist = Math.max(Math.abs(rx), Math.abs(ry));
        designBias = axisDist * (0.14 + (1.4 - multiBias * 0.4) * 0.06) - diagDist * 0.035;
        break;
      }
      case 'spiral_vortex': {
        designBias = -Math.cos(ang * 3 - rad * 0.12) * (2.6 * (0.6 + 0.4 * multiBias)) + rad * 0.05;
        break;
      }
      case 'tendril_fingers': {
        designBias = -Math.cos(ang * 5 + (w.id % 7) * 0.85) * (3.1 * (0.6 + 0.4 * multiBias)) - depth * 0.04;
        break;
      }
      case 'hexagonal_lattice': {
        const hexDist = Math.max(Math.abs(ry), Math.abs(rx) * 0.866025 + Math.abs(ry) * 0.5);
        designBias = hexDist * 0.28 - depth * 0.28;
        break;
      }
      case 'serrated_sawtooth': {
        const toothWave = Math.abs((((sPerp % 20) + 20) % 20) - 10);
        designBias = -toothWave * 0.34 - fwd * 0.035;
        break;
      }
      case 'starburst_surge': {
        designBias = -Math.cos(ang * 8) * (3.0 * (0.6 + 0.4 * multiBias)) + rad * 0.04;
        break;
      }
      case 'balanced_tide':
      default: {
        // Low multiDirectionBias pulls subtly toward click axis; high fans wider across flanks
        designBias = perp * (1.0 - multiBias) * 0.06;
        break;
      }
    }

    // Global Multi-Direction Spread Bias modulation across all patterns
    if (design !== 'balanced_tide' && design !== 'blitz_spearhead') {
      designBias += perp * (1.0 - multiBias) * 0.038;
    }

    const priority =
      depth * 0.6 + terrPenalty - cardinalOwn * 1.25 - diagOwn * 0.35 + noise + distBias + designBias;

    q.seen.add(cellIdx);
    q.heap.push(cellIdx, priority, depth);
  }

  public getIncomingPlayerAttacks(): {
    waveId: number;
    attackerId: number;
    attackerName: string;
    attackerColor: string;
    troops: number;
    x: number;
    y: number;
  }[] {
    const out: {
      waveId: number;
      attackerId: number;
      attackerName: string;
      attackerColor: string;
      troops: number;
      x: number;
      y: number;
    }[] = [];
    for (const w of this.waves) {
      if (!w.active || w.targetId !== this.playerId || w.troops <= BLITZ_COMBAT_CONFIG.minActiveWaveTroops) continue;
      const atk = this.nations[w.ownerId];
      if (!atk || !atk.alive) continue;
      out.push({
        waveId: w.id,
        attackerId: atk.id,
        attackerName: atk.name,
        attackerColor: atk.color,
        troops: Math.round(w.troops),
        x: w.frontX,
        y: w.frontY,
      });
    }
    return out;
  }

  public getPendingPlayerAttackWarnings(): {
    attackerId: number;
    attackerName: string;
    attackerColor: string;
    kind: 'land' | 'naval';
    remainingSec: number;
    x: number;
    y: number;
  }[] {
    if (this.pendingAttackWarnings.length === 0) return [];
    const out = this.pendingAttackWarnings
      .filter((w) => {
        const atk = this.nations[w.attackerId];
        return atk && atk.alive && atk.pixels > 0;
      })
      .map((w) => ({
        attackerId: w.attackerId,
        attackerName: w.attackerName,
        attackerColor: w.attackerColor,
        kind: w.kind,
        remainingSec: Math.max(0, Math.ceil(w.launchAt - this.elapsedSeconds)),
        x: w.tx,
        y: w.ty,
      }));
    out.sort((a, b) => a.remainingSec - b.remainingSec);
    return out;
  }

  private markPlayerAttackedNation(targetId: number): void {
    if (targetId < 0 || targetId === this.playerId) return;
    this.playerAttackedNations.add(targetId);
    // Cancel any active warning countdown so the attacked nation can immediately retaliate
    this.pendingAttackWarnings = this.pendingAttackWarnings.filter((w) => w.attackerId !== targetId);
  }

  private hasPlayerAttackedNation(nationId: number): boolean {
    if (this.playerAttackedNations.has(nationId)) return true;
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      if (w.active && w.ownerId === this.playerId && w.targetId === nationId) return true;
    }
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      if (!b.isTrade && !b.isWarship && !b.returningHome && b.ownerId === this.playerId && b.targetOwnerId === nationId) {
        return true;
      }
    }
    return false;
  }

  private hasActiveOffenseAgainstPlayer(attackerId: number): boolean {
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      if (w.active && w.ownerId === attackerId && w.targetId === this.playerId && w.troops > BLITZ_COMBAT_CONFIG.minActiveWaveTroops) {
        return true;
      }
    }
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      if (!b.isTrade && !b.isWarship && !b.returningHome && b.ownerId === attackerId && b.targetOwnerId === this.playerId) {
        return true;
      }
    }
    return false;
  }

  /**
   * Routes AI attacks so any fresh attack against the player gives a full 10-second advance warning,
   * ONLY if the player has not attacked that nation themselves.
   * Returns true if the attack was executed immediately, false if delayed by a warning countdown or invalid.
   */
  private tryAIAttack(
    nation: Nation,
    tx: number,
    ty: number,
    percent: number,
    kind: 'land' | 'naval'
  ): boolean {
    if (!nation.alive || nation.pixels <= 0 || this.pendingDeaths.has(nation.id)) return false;
    if (nation.isPlayer) {
      return kind === 'naval'
        ? this.launchBoatToward(nation, tx, ty, percent)
        : this.launchExpansionAt(nation, tx, ty, percent);
    }

    const { width, height } = this.map;
    const ix = Math.max(0, Math.min(width - 1, Math.floor(tx)));
    const iy = Math.max(0, Math.min(height - 1, Math.floor(ty)));
    const targetOwner = this.ownerGrid[iy * width + ix];

    if (targetOwner === this.playerId && this.protectionRemaining <= 0) {
      if (!this.canHarm(nation.id, targetOwner).ok) return false;
      const lastLaunch = this.lastWarnedAttackLaunch.get(nation.id) ?? -999;
      const playerAttackedThem = this.hasPlayerAttackedNation(nation.id);
      const alreadyFightingPlayer =
        playerAttackedThem ||
        this.hasActiveOffenseAgainstPlayer(nation.id) ||
        this.elapsedSeconds - lastLaunch < 22;

      if (!alreadyFightingPlayer) {
        const existingWarn = this.pendingAttackWarnings.find((w) => w.attackerId === nation.id);
        if (existingWarn) {
          // Keep the original countdown ticking — update target coords to latest valid point
          existingWarn.tx = tx;
          existingWarn.ty = ty;
          existingWarn.percent = percent;
          existingWarn.kind = kind;
          return false;
        }
        this.pendingAttackWarnings.push({
          attackerId: nation.id,
          attackerName: nation.name,
          attackerColor: nation.color,
          tx,
          ty,
          percent,
          kind,
          launchAt: this.elapsedSeconds + this.attackWarningLeadSec,
          warnedAt: this.elapsedSeconds,
        });
        const modeLabel = kind === 'naval' ? 'naval' : 'land';
        this.addNews(
          `Warning: ${nation.name} will launch a ${modeLabel} attack against you in ${this.attackWarningLeadSec}s!`,
          'danger',
          tx,
          ty
        );
        this.showBanner(
          'Incoming Attack Warning',
          `${nation.name} is preparing a ${modeLabel} attack in ${this.attackWarningLeadSec}s!`,
          'purple',
          4.5
        );
        soundEngine.playWarHorn();
        this.uiNotify?.();
        return false;
      }
    }

    const ok =
      kind === 'naval'
        ? this.launchBoatToward(nation, tx, ty, percent)
        : this.launchExpansionAt(nation, tx, ty, percent);
    if (ok && targetOwner === this.playerId) {
      this.lastWarnedAttackLaunch.set(nation.id, this.elapsedSeconds);
    }
    return ok;
  }

  private stepPendingAttackWarnings(): void {
    if (this.pendingAttackWarnings.length === 0) return;
    const player = this.nations[this.playerId];
    for (let i = this.pendingAttackWarnings.length - 1; i >= 0; i--) {
      const w = this.pendingAttackWarnings[i];
      const atk = this.nations[w.attackerId];
      if (
        !atk ||
        !atk.alive ||
        atk.pixels <= 0 ||
        this.pendingDeaths.has(atk.id) ||
        !player ||
        !player.alive ||
        !this.canHarm(atk.id, this.playerId).ok
      ) {
        this.pendingAttackWarnings.splice(i, 1);
        continue;
      }
      if (this.elapsedSeconds >= w.launchAt) {
        this.pendingAttackWarnings.splice(i, 1);
        const launched =
          w.kind === 'naval'
            ? this.launchBoatToward(atk, w.tx, w.ty, w.percent)
            : this.launchExpansionAt(atk, w.tx, w.ty, w.percent);
        if (launched) {
          this.lastWarnedAttackLaunch.set(atk.id, this.elapsedSeconds);
          this.addNews(
            `${atk.name} has launched its ${w.kind === 'naval' ? 'naval' : 'land'} attack against you!`,
            'danger',
            w.tx,
            w.ty
          );
          this.uiNotify?.();
        }
      }
    }
  }

  public launchSampleAttack(): { launched: boolean; targetName?: string; focusX?: number; focusY?: number } {
    const player = this.getPlayer();
    if (!player || !player.alive) return { launched: false };
    if (this.stage === 'CHOOSING_START') {
      this.startNow();
    }
    if (this.stage !== 'PLAYING') return { launched: false };

    const { width, height } = this.map;
    // Find nearest bordering rival nation first (lift protection so debug attack runs live!), then tribe, then free land
    const scanSpan = Math.max(60, Math.min(260, Math.ceil(Math.sqrt(Math.max(25, player.pixels)) * 3.0)));
    const x0 = Math.max(1, Math.floor(player.x - scanSpan));
    const y0 = Math.max(1, Math.floor(player.y - scanSpan));
    const x1 = Math.min(width - 2, Math.ceil(player.x + scanSpan));
    const y1 = Math.min(height - 2, Math.ceil(player.y + scanSpan));

    let bestRival: [number, number, number] | null = null;
    let bestTribe: [number, number, number] | null = null;
    let bestFree: [number, number] | null = null;

    for (let y = y0; y <= y1; y += 2) {
      const row = y * width;
      for (let x = x0; x <= x1; x += 2) {
        const i = row + x;
        if (this.ownerGrid[i] !== player.id) continue;
        const adj = [i - 1, i + 1, i - width, i + width];
        for (let k = 0; k < 4; k++) {
          const o = this.ownerGrid[adj[k]];
          if (o === player.id || o === OWNER_OCEAN) continue;
          const ax = adj[k] % width;
          const ay = (adj[k] / width) | 0;
          if (o >= 0 && !player.allies.includes(o) && !bestRival) {
            bestRival = [o, ax, ay];
          } else if (o <= -10 && !bestTribe) {
            bestTribe = [o, ax, ay];
          } else if ((o === OWNER_FREE || o === OWNER_SCORCHED) && !bestFree) {
            bestFree = [ax, ay];
          }
        }
      }
    }

    if (player.troops < 4000) {
      player.troops = Math.min(player.troopCap, player.troops + 10_000);
    }

    const sendPct = Math.max(0.35, this.sendPercent);
    if (bestRival) {
      if (this.protectionRemaining > 0) {
        this.protectionRemaining = 0;
        this.addNews('Protection ended for sample attack.', 'gold');
      }
      const ok = this.launchExpansionAt(player, bestRival[1], bestRival[2], sendPct);
      const target = this.nations[bestRival[0]];
      if (ok && target) {
        this.addNews(`Sample attack launched against ${target.name}!`, 'danger', bestRival[1], bestRival[2]);
        this.uiNotify?.();
        return { launched: true, targetName: target.name, focusX: bestRival[1], focusY: bestRival[2] };
      }
    }
    if (bestTribe) {
      const ok = this.launchExpansionAt(player, bestTribe[1], bestTribe[2], sendPct);
      const t = this.tribes[decodeTribeId(bestTribe[0])];
      if (ok) {
        this.addNews(`Sample attack launched against ${t?.name || 'Tribe'}!`, 'gold', bestTribe[1], bestTribe[2]);
        this.uiNotify?.();
        return { launched: true, targetName: t?.name || 'Tribe', focusX: bestTribe[1], focusY: bestTribe[2] };
      }
    }
    if (bestFree) {
      const ok = this.launchExpansionAt(player, bestFree[0], bestFree[1], sendPct);
      if (ok) {
        this.addNews('Sample expansion launched onto free land!', 'info', bestFree[0], bestFree[1]);
        this.uiNotify?.();
        return { launched: true, targetName: 'Free land', focusX: bestFree[0], focusY: bestFree[1] };
      }
    }
    return { launched: false };
  }

  public launchBoatToward(nation: Nation, tx: number, ty: number, percent: number): boolean {
    const { width, height, terrain } = this.map;
    const ix = Math.max(0, Math.min(width - 1, Math.floor(tx)));
    const iy = Math.max(0, Math.min(height - 1, Math.floor(ty)));
    const targetOwner = this.ownerGrid[iy * width + ix];
    const harm = this.canHarm(nation.id, targetOwner);
    if (!harm.ok) {
      if (nation.isPlayer && harm.reason) this.showBanner('Cannot launch landing', harm.reason, 'purple', 2.2);
      return false;
    }

    const activeBoats = this.boats.filter((b) => b.ownerId === nation.id && !b.isTrade && !b.isWarship).length;
    if (activeBoats >= 3) return false;
    if (nation.troops < 300) return false;

    // Find closest coastal pixel belonging to nation using O(|coast|) WorldModel index (no full-map scan!)
    const coastHit = this.worldModel?.findClosestCoastCell(nation.id, tx, ty);
    let bestX = coastHit ? coastHit[0] : nation.x;
    let bestY = coastHit ? coastHit[1] : nation.y;
    if (!coastHit) {
      let bestD = Infinity;
      const ownerGrid = this.ownerGrid;
      for (let by = 0; by < this.blkH; by++) {
        const y0 = Math.max(1, by << 5);
        const yStart = (y0 & 1) === 1 ? y0 : y0 + 1;
        const yEnd = Math.min(height - 2, (by << 5) + 31);
        const bRow = by * this.blkW;
        for (let bx = 0; bx < this.blkW; bx++) {
          if (!this.blockHasOwner(bRow + bx, nation.id)) continue;
          const x0 = Math.max(1, bx << 5);
          const xStart = (x0 & 1) === 1 ? x0 : x0 + 1;
          const xEnd = Math.min(width - 2, (bx << 5) + 31);
          for (let y = yStart; y <= yEnd; y += 2) {
            const row = y * width;
            for (let x = xStart; x <= xEnd; x += 2) {
              const i = row + x;
              if (ownerGrid[i] !== nation.id) continue;
              if (terrain[i - 1] === 0 || terrain[i + 1] === 0 || terrain[i - width] === 0 || terrain[i + width] === 0) {
                const d = (x - tx) ** 2 + (y - ty) ** 2;
                if (d < bestD) {
                  bestD = d;
                  bestX = x;
                  bestY = y;
                }
              }
            }
          }
        }
      }
    }

    // Launch strictly along a valid Ocean A* sea route (NEVER flies overland!)
    const launchW = this.findNearestWater(bestX, bestY, 18);
    const landW = this.findNearestWater(tx, ty, 20);
    if (!launchW || !landW) return false;
    const route = this.seaRouter.findRoute(launchW[0], launchW[1], landW[0], landW[1]);
    if (!route || route.length < 2) {
      if (nation.isPlayer) this.showBanner('No sea route', 'Choose a shore reachable by ocean.', 'purple', 2.0);
      return false;
    }
    route[route.length - 1] = [tx, ty]; // final beaching step onto target coast

    const sendTroops = Math.max(200, Math.floor(nation.troops * percent));
    nation.troops = Math.max(0, nation.troops - sendTroops);
    const eraSpeed = BLITZ_ERAS[this.config.startingEra].boatSpeed;
    const worldSpeed = Math.max(24, eraSpeed * 42 * (this.map.width / 1280));
    const wp1 = route[1];
    this.boats.push({
      id: this.nextId++,
      ownerId: nation.id,
      isTrade: false,
      isWarship: false,
      x: launchW[0],
      y: launchW[1],
      startX: launchW[0],
      startY: launchW[1],
      targetX: tx,
      targetY: ty,
      progress: 0,
      speed: worldSpeed,
      troops: sendTroops,
      goldValue: 0,
      color: nation.color,
      waypoints: route,
      waypointIdx: 1,
      heading: Math.atan2(wp1[1] - launchW[1], wp1[0] - launchW[0]),
      targetOwnerId: targetOwner >= 0 ? targetOwner : undefined,
      returningHome: false,
    });
    if (nation.isPlayer && targetOwner >= 0 && targetOwner !== nation.id) {
      this.markPlayerAttackedNation(targetOwner);
    }
    if (nation.isPlayer) soundEngine.playDeploy();
    return true;
  }

  public findAutoExpandTarget(nation: Nation): [number, number] | null {
    const { width, height } = this.map;
    let bestFreePx = 0;
    let bestFreePos: [number, number] | null = null;
    let bestTribeRatio = -1;
    let bestTribePos: [number, number] | null = null;

    const considerNeighbor = (ni: number) => {
      const o = this.ownerGrid[ni];
      if (o === nation.id || o === OWNER_OCEAN || o >= 0) return; // Never auto-attack nations
      const ax = ni % width;
      const ay = (ni / width) | 0;
      if (o === OWNER_FREE || o === OWNER_SCORCHED) {
        const size = Math.max(1, this.getFreeLandSizeAt(ax, ay));
        if (!bestFreePos || size > bestFreePx) {
          bestFreePx = size;
          bestFreePos = [ax, ay];
        }
      } else if (o <= -10) {
        const tribe = this.tribes[decodeTribeId(o)];
        if (tribe && tribe.alive) {
          const ratio = nation.troops / Math.max(1, tribe.troops);
          if (!bestTribePos || ratio > bestTribeRatio) {
            bestTribeRatio = ratio;
            bestTribePos = [ax, ay];
          }
        }
      }
    };

    const span = Math.max(72, Math.min(Math.max(390, Math.round(width * 0.18)), Math.ceil(Math.sqrt(Math.max(25, nation.pixels)) * 3.0)));
    const x0 = Math.max(1, Math.floor(nation.x - span));
    const y0 = Math.max(1, Math.floor(nation.y - span));
    const x1 = Math.min(width - 2, Math.ceil(nation.x + span));
    const y1 = Math.min(height - 2, Math.ceil(nation.y + span));

    for (let y = y0; y <= y1; y += 2) {
      const row = y * width;
      const bRow = (y >> 5) * this.blkW;
      for (let x = x0; x <= x1; ) {
        if (!this.blockHasOwner(bRow + (x >> 5), nation.id)) {
          x = ((x >> 5) + 1) << 5;
          if ((x & 1) !== (x0 & 1)) x++;
          continue;
        }
        const i = row + x;
        if (this.ownerGrid[i] === nation.id) {
          considerNeighbor(i - 1);
          considerNeighbor(i + 1);
          considerNeighbor(i - width);
          considerNeighbor(i + width);
          considerNeighbor(i - width - 1);
          considerNeighbor(i - width + 1);
          considerNeighbor(i + width - 1);
          considerNeighbor(i + width + 1);
        }
        x += 2;
      }
    }

    if (!bestFreePos && !bestTribePos) {
      const fullStep = Math.max(2, Math.floor(width / 220));
      for (let y = 1; y < height - 1; y += fullStep) {
        const row = y * width;
        const bRow = (y >> 5) * this.blkW;
        for (let x = 1; x < width - 1; x += fullStep) {
          if (!this.blockHasOwner(bRow + (x >> 5), nation.id)) continue;
          const i = row + x;
          if (this.ownerGrid[i] !== nation.id) continue;
          considerNeighbor(i - 1);
          considerNeighbor(i + 1);
          considerNeighbor(i - width);
          considerNeighbor(i + width);
        }
      }
    }

    return bestFreePos ?? bestTribePos ?? null;
  }

  public step(dt: number): void {
    // Decay news, banners, explosions, 5s quick-action offer toasts & special aid toasts
    if (this.banner) {
      this.banner.timer -= dt;
      if (this.banner.timer <= 0) this.banner = null;
    }
    for (let i = this.aidToasts.length - 1; i >= 0; i--) {
      this.aidToasts[i].timer -= dt;
      if (this.aidToasts[i].timer <= 0) this.aidToasts.splice(i, 1);
    }
    for (let i = 0; i < this.diplomacy.proposals.length; i++) {
      const p = this.diplomacy.proposals[i];
      if (p.toId === this.playerId && p.status === 'pending' && !p.filedInInbox && p.toastRemaining !== undefined) {
        p.toastRemaining -= dt;
        if (p.toastRemaining <= 0) {
          p.toastRemaining = 0;
          p.filedInInbox = true;
        }
      }
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      this.explosions[i].age += dt;
      if (this.explosions[i].age >= this.explosions[i].duration) this.explosions.splice(i, 1);
    }
    for (let i = this.captureTrails.length - 1; i >= 0; i--) {
      this.captureTrails[i].age += dt;
      if (this.captureTrails[i].age >= this.captureTrails[i].duration) this.captureTrails.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].age += dt;
      if (this.shockwaves[i].age >= this.shockwaves[i].duration) this.shockwaves.splice(i, 1);
    }

    // Pre-match countdown ("The match starts in 5 s")
    if (this.stage === 'CHOOSING_START') {
      this.preMatchCountdown -= dt;
      if (this.preMatchCountdown <= 0) {
        this.stage = 'PLAYING';
        this.preMatchCountdown = 0;
        soundEngine.playDeploy();
        this.addNews('Match started! Expand across free land & tribes.', 'gold');
        this.uiNotify?.();
      }
      return;
    }

    if (this.stage !== 'PLAYING' || this.winnerId !== null) return;

    this.elapsedSeconds += dt;
    if (this.emergencyTroopsCooldownRemaining > 0) {
      this.emergencyTroopsCooldownRemaining = Math.max(0, this.emergencyTroopsCooldownRemaining - dt);
    }
    if (this.protectionRemaining > 0) {
      this.protectionRemaining = Math.max(0, this.protectionRemaining - dt);
      if (this.protectionRemaining === 0) {
        this.addNews('Protection ended! War is now open.', 'danger');
        this.showBanner('Protection Ended', 'Nations can now attack each other!', 'purple', 3.4);
        soundEngine.playWarHorn();
        // Smoothly stagger peacetime AI evaluations across ~0.65s via Tier 3 Priority Scheduler (zero protection-end CPU burst!)
        for (let ni = 0; ni < this.nations.length; ni++) {
          const nat = this.nations[ni];
          if (nat && nat.alive && !nat.isPlayer) {
            const hasBorder = (this.borderContacts.get(nat.id)?.size ?? 0) > 0;
            const stagger = (nat.id % 18) * 0.035 * (hasBorder ? 0.5 : 1.0);
            nat.aiTimer = 0.25 + (nat.id % 12) * 0.05;
            this.aiScheduler.enqueue(
              nat.id,
              AIPriority.STRATEGIC_CHANGE,
              'protection_ended',
              this.elapsedSeconds,
              stagger,
              true
            );
          }
        }
      }
    }

    // Process 10-second advance attack warnings before stepping waves
    this.stepPendingAttackWarnings();
    // Step fluid expansion waves and smooth surviving-troop demobilization
    this.stepWaves(dt);
    this.processPendingDeaths();
    this.stepReturningTroops(dt);
    // Step boats, planes, missiles, supply drops, dark-horse underdogs & superpower trade control
    this.stepBoats(dt);
    this.processPendingDeaths();
    this.stepPlanes(dt);
    this.processPendingDeaths();
    this.stepMissiles(dt);
    this.processPendingDeaths();
    this.stepScorchedCells(dt);
    this.stepSupplyDrops(dt);
    this.stepWorldEvents(dt);
    this.stepDarkHorseSurge(dt);
    if (this.fantasy) {
      this.fantasy.step(dt);
    }
    if (this.worldModel) {
      this.worldModel.syncElapsedSeconds(this.elapsedSeconds);
      this.worldModelTimer += dt;
      const runDeepWorldModel = this.gameplayMode === 'advanced' && this.tier2ActiveNations.size > 0;
      const worldModelInterval = runDeepWorldModel ? 0.25 : 1.5;
      if (this.worldModelTimer >= worldModelInterval) {
        this.worldModelTimer = 0;
        this.worldModel.tick(runDeepWorldModel ? 0.55 : 0.25, false, runDeepWorldModel);
      }
    }
    this.freeCompTimer -= dt;
    if (this.freeCompTimer <= 0) {
      this.freeCompTimer = this.protectionRemaining > 0 ? 1.2 : 3.0;
      this.recomputeFreeLandComponents();
    }
    this.superpowerTradeTimer -= dt;
    if (this.superpowerTradeTimer <= 0) {
      this.superpowerTradeTimer = 7.5;
      this.stepSuperpowerTrade();
    }

    // Auto-expand for player (picks largest adjacent free land first, then tribes; never nations)
    if (this.autoExpand) {
      this.autoExpandTimer += dt;
      if (this.autoExpandTimer >= 1.15) {
        this.autoExpandTimer = 0;
        const p = this.getPlayer();
        if (p && p.alive && p.troops > p.troopCap * 0.35) {
          const target = this.findAutoExpandTarget(p);
          if (target) {
            this.launchExpansionAt(p, target[0], target[1], Math.min(0.28, this.sendPercent));
          }
        }
      }
    }

    // Smooth economy & troop-growth tick (every 0.25s so rate accelerates/decelerates visibly across the 42.2% peak)
    this.econTimer += dt;
    if (this.econTimer >= 0.25) {
      const tick = this.econTimer;
      this.econTimer = 0;
      this.stepEconomy(tick);
      this.checkLandmarks();
      this.checkMissions();
      this.checkVictory();
      this.uiNotify?.();
    }

    // Diplomacy background tick (every 0.5s) — decoupled from ultra-fast 10Hz AI reaction loop
    this.diploTickTimer += dt;
    if (this.diploTickTimer >= 0.5) {
      this.diploTickTimer = 0;
      this.diplomacy.step(this.nations, this.elapsedSeconds);
    }

    // Responsive Strategic AI evaluation distributed per-frame (de-clumped instead of 0.1s bursts)
    this.stepAI(dt);
  }

  /**
   * OpenFront / Blitz troop-proportional expansion rate (pixels/second).
   * - Free land: burns ~72% of active wave troops/sec (+ floor) divided by avg tile cost,
   *   so larger troop commitments sweep across the map proportionally faster.
   * - Enemy nations/tribes: burns ~48% of active wave troops/sec scaled by sqrt(pool / defender),
   *   divided by avg war tile cost (which rises with defender density and terrain).
   */
  private computeFrontDepthRate(
    pool: number,
    targetId: number,
    attackerId?: number,
    frontCellIdx?: number,
    activeQueueSize?: number,
    frontierLen?: number
  ): number {
    const resScale = BLITZ_COMBAT_CONFIG.resScaleBySize[this.config.worldSize] ?? 0.049;
    const troops = Math.max(0, pool);
    const dials = this.expansionControls;

    // Dial 4: Troop Strength Scaling blends flat baseline with troop-proportional scaling
    const scaledTroops =
      troops * dials.troopStrengthScale + 900 * Math.max(0, 1 - dials.troopStrengthScale);

    // Dial 3: Landmass Finish Acceleration (kicks in smoothly past 55% completion of active landmass)
    let landmassMult = 1.0;
    if (attackerId !== undefined && frontCellIdx !== undefined && dials.landmassFinishAccel > 1.0) {
      const comp = this.getLandmassCompletionRatio(attackerId, frontCellIdx);
      if (comp > 0.55) {
        const ramp = Math.min(1, (comp - 0.55) / 0.42);
        landmassMult = 1.0 + (dials.landmassFinishAccel - 1.0) * ramp;
      }
    }

    // Dial 5 & 6: Frontier shape breadth & narrow-space bottleneck compression (tuned for 1.5x grid density)
    const qSize = activeQueueSize ?? 64;
    const fLen = frontierLen ?? qSize;
    let narrowMult = 1.0;
    if (fLen <= 70 || qSize <= 150) {
      const tightness = Math.max(0, Math.min(1, 1 - Math.min(fLen, qSize) / 150));
      narrowMult = 1.0 + (dials.narrowSpaceCompression - 1.0) * tightness;
    }
    const spreadMult =
      qSize > 160
        ? Math.max(0.72, 1.0 + (dials.multiDirectionBias - 1.0) * 0.14)
        : Math.max(0.78, 1.0 + (1.0 - dials.multiDirectionBias) * 0.09);

    const fantasyPace = this.fantasy
      ? Math.max(0.15, Math.min(2.0, this.fantasy.config.fantasyExpansionPace ?? 0.45))
      : 1.0;

    if (targetId === OWNER_FREE || targetId === OWNER_SCORCHED) {
      const atkBonus = attackerId !== undefined && this.nations[attackerId] ? this.nations[attackerId].attackBonus : 1.0;
      const avgFreeCost = Math.max(0.45, (BLITZ_COMBAT_CONFIG.freeTileBaseCost * resScale) / atkBonus);
      const troopBurnPerSec = BLITZ_COMBAT_CONFIG.freeLandFloorTroopsPerSec + scaledTroops * BLITZ_COMBAT_CONFIG.freeLandBurnFrac;
      const raw = troopBurnPerSec / avgFreeCost;
      const baseMaxCap = BLITZ_COMBAT_CONFIG.freeMaxRateBySize[this.config.worldSize] ?? 2835;
      const dynamicCap =
        baseMaxCap * Math.max(0.4, dials.baseSpeed * landmassMult * narrowMult * spreadMult * Math.max(0.75, 0.75 + dials.troopStrengthScale * 0.35));
      const curved = dynamicCap * (1 - Math.exp(-(raw * dials.baseSpeed * landmassMult * narrowMult * spreadMult) / (dynamicCap * 1.28)));
      return Math.max(36 * dials.baseSpeed, curved) * fantasyPace;
    }

    let defenderTroops = 800;
    let avgWarCost = BLITZ_COMBAT_CONFIG.warTileBaseCost * resScale;
    const atkBonus = attackerId !== undefined && this.nations[attackerId] ? this.nations[attackerId].attackBonus : 1.0;
    let collapseMult = 1.0;

    if (targetId >= 0 && this.nations[targetId]) {
      const def = this.nations[targetId];
      defenderTroops = Math.max(1, def.troops);
      const defDensity = Math.max(0.5, def.troops / Math.max(1, def.pixels));
      const atkTotal = (attackerId !== undefined && this.nations[attackerId] ? this.nations[attackerId].troops : 0) + troops;
      const defVsAtkRatio = Math.max(
        BLITZ_COMBAT_CONFIG.minTroopRatio,
        Math.min(BLITZ_COMBAT_CONFIG.maxTroopRatio, defenderTroops / Math.max(1, atkTotal))
      );
      const baseCost = BLITZ_COMBAT_CONFIG.warTileBaseCost * resScale + defDensity * BLITZ_COMBAT_CONFIG.defenderDensityWeight;
      avgWarCost = Math.max(0.75, (baseCost * def.defenseBonus * defVsAtkRatio) / atkBonus);

      // Dial 2: Defeat Collapse Surge accelerates sweeps against collapsing/depleted rivals
      const peak = Math.max(1, def.peakPixels || def.pixels);
      const collapseFrac = 1 - Math.min(1, def.pixels / peak);
      const overmatch = troops > defenderTroops * 1.75 ? Math.min(1, (troops / Math.max(1, defenderTroops) - 1.5) * 0.35) : 0;
      const smallRemnant = def.pixels <= 220 ? 0.8 : 0;
      const collapseSignal = Math.max(smallRemnant, collapseFrac * 0.75 + overmatch * 0.45);
      if (collapseSignal > 0.15 && dials.defeatCollapseSurge > 1.0) {
        collapseMult = 1.0 + (dials.defeatCollapseSurge - 1.0) * Math.min(1, collapseSignal);
      }
      if (def.pixels <= 340 && dials.narrowSpaceCompression !== 1.0) {
        narrowMult = Math.max(narrowMult, 1.0 + (dials.narrowSpaceCompression - 1.0) * 0.7);
      }
    } else if (targetId <= -10) {
      const tribe = this.tribes[decodeTribeId(targetId)];
      defenderTroops = Math.max(1, tribe ? tribe.troops : 800);
      avgWarCost = Math.max(0.75, (BLITZ_COMBAT_CONFIG.warTileBaseCost * resScale * 1.15) / atkBonus);
    }

    // Dial 7: Combat Pressure Response tunes ratio sensitivity & ceiling momentum in active combat
    const rawRatioAdv = Math.sqrt(Math.max(100, scaledTroops) / Math.max(100, defenderTroops));
    const ratioAdv = Math.max(
      0.38,
      Math.min(3.2, Math.pow(rawRatioAdv, 0.5 + 0.5 * dials.combatPressureResponse))
    );
    const pressureSignal = rawRatioAdv >= 1 ? Math.min(0.45, (rawRatioAdv - 1) * 0.32) : Math.max(-0.35, (rawRatioAdv - 1) * 0.45);
    const pressureMult = Math.max(0.55, 1.0 + (dials.combatPressureResponse - 1.0) * pressureSignal);

    const troopBurnPerSec = (BLITZ_COMBAT_CONFIG.warFloorTroopsPerSec + scaledTroops * BLITZ_COMBAT_CONFIG.warBurnFrac) * ratioAdv;
    const raw = troopBurnPerSec / avgWarCost;
    const baseMaxCap = BLITZ_COMBAT_CONFIG.warMaxRateBySize[this.config.worldSize] ?? 2070;
    const totalMult = dials.baseSpeed * collapseMult * landmassMult * narrowMult * spreadMult * pressureMult;
    const dynamicCap =
      baseMaxCap * Math.max(0.4, totalMult * Math.max(0.75, 0.75 + dials.troopStrengthScale * 0.35));
    const curved = dynamicCap * (1 - Math.exp(-(raw * totalMult) / (dynamicCap * 1.25)));
    const combatTime = Math.max(0.5, Math.min(20.0, dials.combatExpansionTime ?? 2.0));
    const combatTimeMult = targetId >= 0 ? 1 / combatTime : 1.0;
    return Math.max(12 * dials.baseSpeed, curved) * combatTimeMult * fantasyPace;
  }

  /**
   * Progressive 1-for-1 opposing wave tug-of-war struggle:
   * When nation A attacks nation B while nation B has an active wave attacking A,
   * both waves visibly grind down 1-for-1 with clash sparks AND continue struggling for territory!
   * Whichever side currently has more deployed wave troops surges forward faster into rival land,
   * while even an equal clash produces visible back-and-forth border pushes instead of freezing solid.
   */
  private resolveOpposingWaves(dt: number): Map<number, number> {
    const clashMultipliers = new Map<number, number>();
    this.clashFxTimer -= dt;
    const emitFx = this.clashFxTimer <= 0;
    if (emitFx) this.clashFxTimer = 0.24;

    const activePairKeys = new Set<string>();
    for (let i = 0; i < this.waves.length; i++) {
      const a = this.waves[i];
      if (!a.active || a.troops <= 0 || a.targetId < 0) continue;
      for (let j = i + 1; j < this.waves.length; j++) {
        const b = this.waves[j];
        if (!b.active || b.troops <= 0) continue;
        if (a.ownerId === b.targetId && b.ownerId === a.targetId) {
          const minPool = Math.min(a.troops, b.troops);
          const combatTime = Math.max(0.5, Math.min(20.0, this.expansionControls.combatExpansionTime ?? 2.0));
          const clashPace = 1 / Math.sqrt(Math.max(1, combatTime));
          const clashRate =
            Math.max(
              BLITZ_COMBAT_CONFIG.opposingClashFloorPerSec,
              minPool * BLITZ_COMBAT_CONFIG.opposingClashFracPerSec
            ) * clashPace;
          const clash = Math.min(a.troops, b.troops, clashRate * dt);
          if (clash > 0) {
            const mx = (a.frontX + b.frontX) * 0.5;
            const my = (a.frontY + b.frontY) * 0.5;
            // Exact 1-for-1 opposing troop cancellation!
            a.troops -= clash;
            b.troops -= clash;

            const pKey = this.warPairKey(a.ownerId, b.ownerId);
            activePairKeys.add(pKey);
            const accum = (this.clashBurstAccum.get(pKey) || 0) + clash;
            this.clashBurstAccum.set(pKey, accum);

            if (emitFx && accum >= 110) {
              const labelAmt =
                accum >= 1_000_000
                  ? `-${(accum / 1_000_000).toFixed(2)}M`
                  : accum >= 1000
                  ? `-${(accum / 1000).toFixed(accum >= 10_000 ? 0 : 1)}K`
                  : `-${Math.round(accum)}`;
              const isPlayerClash =
                a.ownerId === this.playerId || b.ownerId === this.playerId;
              this.explosions.push({
                id: this.nextId++,
                x: mx,
                y: my,
                radius: Math.min(18, 7 + Math.sqrt(accum) * 0.12),
                age: 0,
                duration: 0.58,
                color: '#FCA5A5',
                text: isPlayerClash ? labelAmt : undefined,
              });
              this.clashBurstAccum.set(pKey, 0);
            }
          }

          if (a.troops <= BLITZ_COMBAT_CONFIG.minActiveWaveTroops) {
            if (a.troops > 0 && this.nations[a.ownerId]?.alive) {
              this.queueReturningTroops(a.ownerId, a.troops);
            }
            a.troops = 0;
            a.active = false;
            this.waveQueues.delete(a.id);
            this.waveLastReinforceTime.delete(a.id);
          }
          if (b.troops <= BLITZ_COMBAT_CONFIG.minActiveWaveTroops) {
            if (b.troops > 0 && this.nations[b.ownerId]?.alive) {
              this.queueReturningTroops(b.ownerId, b.troops);
            }
            b.troops = 0;
            b.active = false;
            this.waveQueues.delete(b.id);
            this.waveLastReinforceTime.delete(b.id);
          }

          // Compute living tug-of-war struggle multipliers if both still clash:
          // - Bigger committed surge pushes significantly faster & takes ground!
          // - Even weak surges push back momentarily whenever they outnumber the foe's current wave!
          if (a.active && b.active) {
            const cpr = this.expansionControls.combatPressureResponse;
            const aAdv = Math.pow(a.troops / Math.max(1, b.troops), 0.55 + 0.45 * cpr);
            const bAdv = Math.pow(b.troops / Math.max(1, a.troops), 0.55 + 0.45 * cpr);
            const pulseA = 0.08 * Math.sin(this.elapsedSeconds * 4.2 + a.id);
            const pulseB = -pulseA;
            const multA =
              aAdv >= 1.12
                ? Math.min(1.15, 0.38 + (aAdv - 1.0) * 0.44)
                : aAdv <= 0.89
                ? Math.max(0.12, aAdv * 0.28)
                : Math.max(0.16, 0.28 + pulseA);
            const multB =
              bAdv >= 1.12
                ? Math.min(1.15, 0.38 + (bAdv - 1.0) * 0.44)
                : bAdv <= 0.89
                ? Math.max(0.12, bAdv * 0.28)
                : Math.max(0.16, 0.28 + pulseB);
            clashMultipliers.set(a.id, Math.min(clashMultipliers.get(a.id) ?? 1.0, multA));
            clashMultipliers.set(b.id, Math.min(clashMultipliers.get(b.id) ?? 1.0, multB));
            const aFrontIdx = Math.max(0, Math.min(this.map.width * this.map.height - 1, Math.round(a.frontY) * this.map.width + Math.round(a.frontX)));
            const bFrontIdx = Math.max(0, Math.min(this.map.width * this.map.height - 1, Math.round(b.frontY) * this.map.width + Math.round(b.frontX)));
            a.targetRate = this.computeFrontDepthRate(a.troops, a.targetId, a.ownerId, aFrontIdx);
            b.targetRate = this.computeFrontDepthRate(b.troops, b.targetId, b.ownerId, bFrontIdx);
          }
        }
      }
    }
    if (this.clashBurstAccum.size > activePairKeys.size) {
      for (const k of this.clashBurstAccum.keys()) {
        if (!activePairKeys.has(k)) this.clashBurstAccum.delete(k);
      }
    }
    return clashMultipliers;
  }

  private stepWaves(dt: number): void {
    const { width, height, terrain, defenseModifier } = this.map;
    this.holePassTick++;
    const pocketSweepMod = Math.max(1, Math.round(6 / Math.max(1, dt * 60)));

    // 1. Progressive 1-for-1 opposing clash + live tug-of-war struggle speeds (never freezes!)
    const clashMultipliers = this.resolveOpposingWaves(dt);

    const resScale = BLITZ_COMBAT_CONFIG.resScaleBySize[this.config.worldSize] ?? 0.11;
    const warFeverMult = this.activeEvent?.def.id === 'war_fever' ? BLITZ_COMBAT_CONFIG.warFeverSpeedMult : 1.0;
    const easeAlpha = Math.min(1, dt / BLITZ_COMBAT_CONFIG.frontDepthEaseSec);
    const bunkerR = this.getSlotRadius('bunker');
    const bunkerR2 = bunkerR * bunkerR;

    // Pre-index defense buildings (bunkers/SAMs) once per tick instead of scanning all buildings per pixel!
    const bunkersByOwner = new Map<number, PlacedBuilding[]>();
    for (let bi = 0; bi < this.buildings.length; bi++) {
      const b = this.buildings[bi];
      if (b.type === 'bunker' || b.type === 'sam') {
        let list = bunkersByOwner.get(b.ownerId);
        if (!list) {
          list = [];
          bunkersByOwner.set(b.ownerId, list);
        }
        list.push(b);
      }
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      const nation = this.nations[w.ownerId];
      const illegalTarget = w.targetId >= 0 && !this.canHarm(w.ownerId, w.targetId).ok;
      if (!w.active || !nation || !nation.alive || this.pendingDeaths.has(w.ownerId) || illegalTarget) {
        if (nation && nation.alive && !this.pendingDeaths.has(w.ownerId) && w.troops > 0) {
          this.queueReturningTroops(nation.id, w.troops);
        }
        this.waveQueues.delete(w.id);
        this.waveLastReinforceTime.delete(w.id);
        this.waves.splice(i, 1);
        continue;
      }

      const clashMult = clashMultipliers.get(w.id) ?? 1.0;

      const q = this.ensureWaveQueue(w);
      if (w.troops <= BLITZ_COMBAT_CONFIG.minActiveWaveTroops || q.heap.size === 0) {
        if (q.heap.size === 0 && w.troops > 24 && w.targetId >= 0) {
          const defNation = this.nations[w.targetId];
          if (defNation && defNation.alive && !this.pendingDeaths.has(defNation.id) && defNation.pixels > 0) {
            if (this.mopUpOrBridgeEnemyChunks(w, nation, defNation, q)) {
              if (q.heap.size > 0 && defNation.alive) {
                continue; // seamlessly continue into bridged pockets!
              }
            }
          }
        }
        const targetDefeatedPre =
          w.targetId >= 0 && (!this.nations[w.targetId]?.alive || this.pendingDeaths.has(w.targetId));
        if (!targetDefeatedPre && q.pocketSeeds && q.pocketSeeds.length > 0) {
          this.sealCapturedTerritoryHoles(w, [], q, true);
        }
        if (w.troops > 0) {
          this.queueReturningTroops(nation.id, w.troops);
        }
        this.waveQueues.delete(w.id);
        this.waveLastReinforceTime.delete(w.id);
        this.waves.splice(i, 1);
        continue;
      }

      // 2. Recalculate troop-proportional pixel rate (px/s) scaled by tug-of-war clash momentum & 7 expansion dials
      const fxClamped = Math.max(0, Math.min(width - 1, Math.round(w.frontX)));
      const fyClamped = Math.max(0, Math.min(height - 1, Math.round(w.frontY)));
      const approxFrontIdx = fyClamped * width + fxClamped;
      w.targetRate =
        this.computeFrontDepthRate(w.troops, w.targetId, w.ownerId, approxFrontIdx, q.heap.size, w.frontier.length) *
        clashMult;
      w.smoothedRate += (w.targetRate - w.smoothedRate) * easeAlpha;
      const effectiveCellsPerSec = w.smoothedRate * warFeverMult;
      w.speedBudget += effectiveCellsPerSec * dt;

      const stepTickRatio = Math.max(1, dt * 60);
      const dynamicMaxOps = Math.ceil(
        BLITZ_COMBAT_CONFIG.maxOpsPerWaveTick *
          stepTickRatio *
          Math.max(1, this.expansionControls.baseSpeed * Math.max(1, this.expansionControls.defeatCollapseSurge * 0.7))
      );
      let ops = Math.min(dynamicMaxOps, Math.floor(w.speedBudget));
      w.speedBudget -= ops;

      let capSumX = 0;
      let capSumY = 0;
      let capCount = 0;
      const capturedThisTick = this.capturedThisTick;
      capturedThisTick.length = 0;
      const out = this.heapPopOut;
      let staleSkips = 0;
      const maxStaleSkips = ops * 4 + 64;

      while (ops > 0 && q.heap.size > 0 && w.troops > BLITZ_COMBAT_CONFIG.minActiveWaveTroops) {
        q.heap.popInto(out);
        const pIdx = out.cell;
        const depth = out.depth;

        const cur = this.ownerGrid[pIdx];
        const validTarget =
          w.targetId === OWNER_FREE || w.targetId === OWNER_SCORCHED
            ? cur === OWNER_FREE || cur === OWNER_SCORCHED
            : cur === w.targetId || cur === OWNER_SCORCHED;
        if (cur === w.ownerId || cur === OWNER_OCEAN || terrain[pIdx] === 0 || !validTarget) {
          staleSkips++;
          if (staleSkips > maxStaleSkips) break;
          continue;
        }

        const ppx = pIdx % width;
        const ppy = (pIdx / width) | 0;
        const hasCardOwn =
          (ppx > 0 && this.ownerGrid[pIdx - 1] === w.ownerId) ||
          (ppx < width - 1 && this.ownerGrid[pIdx + 1] === w.ownerId) ||
          (ppy > 0 && this.ownerGrid[pIdx - width] === w.ownerId) ||
          (ppy < height - 1 && this.ownerGrid[pIdx + width] === w.ownerId);
        if (!hasCardOwn) {
          // Never allow stale frontier cells behind an advancing enemy front to teleport detached dots/chunks!
          const allowDiagCorner =
            depth <= 0.01 &&
            capCount === 0 &&
            q.heap.size < 16 &&
            ((ppx > 0 && ppy > 0 && this.ownerGrid[pIdx - width - 1] === w.ownerId) ||
              (ppx < width - 1 && ppy > 0 && this.ownerGrid[pIdx - width + 1] === w.ownerId) ||
              (ppx > 0 && ppy < height - 1 && this.ownerGrid[pIdx + width - 1] === w.ownerId) ||
              (ppx < width - 1 && ppy < height - 1 && this.ownerGrid[pIdx + width + 1] === w.ownerId));
          if (!allowDiagCorner) {
            staleSkips++;
            if (staleSkips > maxStaleSkips) break;
            continue;
          }
        }

        const terrMod = defenseModifier[pIdx] || 1.0;
        ops -= Math.min(3, Math.max(1, terrMod));
        const outCost = this.tileCostScratch;

        if (cur >= 0) {
          const defNation = this.nations[cur];
          if (defNation) {
            const x = pIdx % width;
            const y = (pIdx / width) | 0;
            const defBunkers = bunkersByOwner.get(cur);
            let hasBunker = false;
            if (defBunkers) {
              for (let bi = 0; bi < defBunkers.length; bi++) {
                const b = defBunkers[bi];
                const dx = b.x - x;
                const dy = b.y - y;
                if (dx * dx + dy * dy < bunkerR2) {
                  hasBunker = true;
                  break;
                }
              }
            }
            tileCost(
              nation,
              defNation,
              w.troops,
              { isFreeOrScorched: false, isTribe: false, terrainMod: terrMod, hasBunker, resScale },
              outCost
            );
            if (this.fantasy) {
              const fMod = this.fantasy.getCombatCellMultiplier(x, y, w.ownerId, cur);
              const ratio = Math.max(0.4, fMod.defMult) / Math.max(0.45, fMod.atkMult);
              outCost.troopCost *= ratio;
              outCost.defenderLoss *= 1 / ratio;
              if (fMod.blockedBySiege) {
                w.troops = Math.max(0, w.troops - Math.max(1, outCost.troopCost * 0.4));
                continue;
              }
            }
            if (w.troops < outCost.troopCost) {
              if (w.targetId >= 0 && this.nations[w.targetId]?.alive) {
                this.diplomacy.recordFailedAttack(
                  w.targetId,
                  w.ownerId,
                  Math.max(nation.troops + w.troops, nation.troopCap * 0.4),
                  this.elapsedSeconds
                );
              }
              w.troops = 0;
              break;
            }
            // Defenders retain all unspent troops & resources when land is being captured.
          } else {
            tileCost(
              nation,
              null,
              w.troops,
              { isFreeOrScorched: true, isTribe: false, terrainMod: terrMod, hasBunker: false, resScale },
              outCost
            );
          }
        } else if (cur <= -10) {
          const tid = decodeTribeId(cur);
          const tribe = this.tribes[tid];
          tileCost(
            nation,
            tribe ? { troops: tribe.troops, pixels: 1, defenseBonus: 1 } : null,
            w.troops,
            { isFreeOrScorched: false, isTribe: true, terrainMod: terrMod, hasBunker: false, resScale },
            outCost
          );
          if (tribe) {
            if (w.troops < outCost.troopCost) {
              w.troops = 0;
              break;
            }
            tribe.troops -= outCost.defenderLoss;
            if (tribe.troops <= 0 && tribe.alive) {
              tribe.alive = false;
              nation.tribesConquered++;
              nation.gold += 32_000;
              if (this.fantasy) {
                this.fantasy.adjustPrestige(nation.id, 18);
              }
              this.diplomacy.recordConquest(nation.id, this.elapsedSeconds);
              this.paintBlob(tribe.x, tribe.y, tribe.radius + 1, w.ownerId, nation, 'tribe_or_free', cur, w.ownerId);
              if (nation.isPlayer) soundEngine.playCapture(true);
            }
          }
        } else {
          tileCost(
            nation,
            null,
            w.troops,
            { isFreeOrScorched: true, isTribe: false, terrainMod: terrMod, hasBunker: false, resScale },
            outCost
          );
        }

        if (w.troops < outCost.troopCost) {
          w.troops = 0;
          break;
        }
        w.troops -= outCost.troopCost;

        const px = pIdx % width;
        const py = (pIdx / width) | 0;
        this.setOwner(pIdx, w.ownerId, w.ownerId);
        capturedThisTick.push(pIdx);
        capSumX += px;
        capSumY += py;
        capCount++;

        const trailHash = (Math.imul(px, 73856093) ^ Math.imul(py, 19349663) ^ capCount) >>> 0;
        if ((capCount === 1 || trailHash % 23 === 0) && this.captureTrails.length < 220) {
          this.captureTrails.push({
            x: px,
            y: py,
            color: nation.color,
            age: 0,
            duration: 0.36,
            designId: this.expansionDesign,
          });
        }

        // Push 8-directional neighbors into the min-heap so waves never snag on 1px diagonal corners or leave pockets!
        const nextDepth = depth + 1;
        const diagDepth = depth + 1.45;
        if (px > 0) this.pushNeighborCheck(q, w, pIdx - 1, nextDepth);
        if (px < width - 1) this.pushNeighborCheck(q, w, pIdx + 1, nextDepth);
        if (py > 0) this.pushNeighborCheck(q, w, pIdx - width, nextDepth);
        if (py < height - 1) this.pushNeighborCheck(q, w, pIdx + width, nextDepth);
        if (px > 0 && py > 0) this.pushNeighborCheck(q, w, pIdx - width - 1, diagDepth);
        if (px < width - 1 && py > 0) this.pushNeighborCheck(q, w, pIdx - width + 1, diagDepth);
        if (px > 0 && py < height - 1) this.pushNeighborCheck(q, w, pIdx + width - 1, diagDepth);
        if (px < width - 1 && py < height - 1) this.pushNeighborCheck(q, w, pIdx + width + 1, diagDepth);
      }

      const willFlushPocket =
        q.heap.size === 0 ||
        w.troops <= BLITZ_COMBAT_CONFIG.minActiveWaveTroops ||
        ((w.id + this.holePassTick) % pocketSweepMod === 0);

      if (capCount > 0) {
        this.sealCapturedTerritoryHoles(w, capturedThisTick, q, willFlushPocket);
        this.labelsDirty = true;
        const avgX = capSumX / capCount;
        const avgY = capSumY / capCount;
        w.frontX += (avgX - w.frontX) * 0.35;
        w.frontY += (avgY - w.frontY) * 0.35;
      } else if (willFlushPocket && q.pocketSeeds && q.pocketSeeds.length > 0) {
        this.sealCapturedTerritoryHoles(w, [], q, true);
      }

      // If conquering a nation collapsed it to tiny stray chunks or stalled at a gap, sweep/bridge cleanly!
      // (Troop-independent collapse rule so defenders retaining unspent troops never leave zombie remnant chunks!)
      if (w.targetId >= 0 && w.troops > 24) {
        const defNation = this.nations[w.targetId];
        if (defNation && defNation.alive && !this.pendingDeaths.has(defNation.id) && defNation.pixels > 0) {
          const hadEmpire = (defNation.peakPixels || 0) >= 120;
          const collapsedToStrayChunks =
            defNation.pixels <= 40 ||
            (hadEmpire && defNation.pixels <= Math.max(120, Math.floor((defNation.peakPixels || 0) * 0.025)));
          if (q.heap.size === 0 || collapsedToStrayChunks) {
            this.mopUpOrBridgeEnemyChunks(w, nation, defNation, q);
          }
        }
      }

      // End attack & return survivors smoothly when target conquered, pool exhausted, or heap drained
      const targetDefeated =
        w.targetId >= 0 && (!this.nations[w.targetId]?.alive || this.pendingDeaths.has(w.targetId));
      if (q.heap.size === 0 || targetDefeated || w.troops <= BLITZ_COMBAT_CONFIG.minActiveWaveTroops) {
        if (!targetDefeated && q.pocketSeeds && q.pocketSeeds.length > 0) {
          this.sealCapturedTerritoryHoles(w, [], q, true);
        }
        if (w.troops > 0) {
          this.queueReturningTroops(nation.id, w.troops);
        }
        this.waveQueues.delete(w.id);
        this.waveLastReinforceTime.delete(w.id);
        this.waves.splice(i, 1);
      }
    }

    // If any alive nation lost the tile beneath its label anchor, snap all labels to their largest region immediately!
    if (this.labelsDirty) {
      for (let i = 0; i < this.nations.length; i++) {
        const n = this.nations[i];
        if (!n || !n.alive || n.pixels <= 0) continue;
        const ax = Math.max(0, Math.min(width - 1, Math.floor(n.x)));
        const ay = Math.max(0, Math.min(height - 1, Math.floor(n.y)));
        if (this.ownerGrid[ay * width + ax] !== n.id) {
          this.recomputeAllLabelAnchors();
          break;
        }
      }
    }
  }

  /**
   * Prevents leftover disconnected chunks when conquering smaller nations:
   * - If the target has collapsed to small pockets nearby, cleanly sweeps & annexes all remnant cells into the conqueror.
   * - If larger pockets remain separated by a thin river/inlet/gap, bridges the frontier directly into them!
   */
  private mopUpOrBridgeEnemyChunks(
    w: ExpansionWave,
    attacker: Nation,
    defender: Nation,
    q: { heap: AttackMinHeap; seen: Set<number> }
  ): boolean {
    const { width, height } = this.map;
    const hadEmpire = (defender.peakPixels || 0) >= 120;
    const isTinyRemnant =
      defender.pixels <= 40 ||
      (hadEmpire && defender.pixels <= Math.max(120, Math.floor((defender.peakPixels || 0) * 0.025))) ||
      (defender.pixels <= Math.max(160, Math.floor(attacker.pixels * 0.05)) && q.heap.size === 0);

    const searchSpan = Math.min(
      Math.max(width, height),
      Math.max(180, Math.ceil(Math.sqrt(Math.max(25, defender.pixels)) * 6.4))
    );
    const centers: Array<[number, number]> = [
      [w.frontX, w.frontY],
      [defender.x, defender.y],
    ];

    if (isTinyRemnant) {
      // Complete unconditional full-map sweep of collapsed remnant pockets via 32x32 block pruning so ZERO stray chunks are left behind!
      const costPerPx = Math.max(0.25, Math.min(2.2, (w.troops * 0.24) / Math.max(1, defender.pixels)));
      let swept = 0;

      for (let by = 0; by < this.blkH; by++) {
        const yStart = by << 5;
        const yEnd = Math.min(height - 1, yStart + 31);
        const bRow = by * this.blkW;
        for (let bx = 0; bx < this.blkW; bx++) {
          if (!this.blockHasOwner(bRow + bx, defender.id)) continue;
          const xStart = bx << 5;
          const xEnd = Math.min(width - 1, xStart + 31);
          for (let y = yStart; y <= yEnd; y++) {
            const row = y * width;
            for (let x = xStart; x <= xEnd; x++) {
              const idx = row + x;
              if (this.ownerGrid[idx] !== defender.id) continue;
              w.troops = Math.max(0, w.troops - costPerPx);
              this.setOwner(idx, w.ownerId, w.ownerId);
              swept++;
            }
          }
        }
      }
      if (swept > 0) {
        return true;
      }
      return false;
    }

    // Bridge across narrow 2-24px gaps (rivers, fjords, third-party borders, diagonal corners) into nearby enemy pockets!
    let bridged = 0;
    const bridgeBox = Math.max(150, Math.round(width * 0.075));
    const ownerGrid = this.ownerGrid;
    for (const [cx, cy] of centers) {
      const rx0 = Math.max(1, Math.floor(cx - bridgeBox));
      const ry0 = Math.max(1, Math.floor(cy - bridgeBox));
      const rx1 = Math.min(width - 2, Math.ceil(cx + bridgeBox));
      const ry1 = Math.min(height - 2, Math.ceil(cy + bridgeBox));
      const by0 = ry0 >> 5;
      const by1 = ry1 >> 5;
      const bx0 = rx0 >> 5;
      const bx1 = rx1 >> 5;
      for (let by = by0; by <= by1; by++) {
        const yStart = Math.max(ry0, by << 5);
        const yEnd = Math.min(ry1, (by << 5) + 31);
        const bRow = by * this.blkW;
        for (let bx = bx0; bx <= bx1; bx++) {
          if (!this.blockHasOwner(bRow + bx, defender.id) || !this.blockOrNbrHasOwner(bx, by, attacker.id)) {
            continue;
          }
          const xStart = Math.max(rx0, bx << 5);
          const xEnd = Math.min(rx1, (bx << 5) + 31);
          for (let y = yStart; y <= yEnd; y++) {
            const row = y * width;
            for (let x = xStart; x <= xEnd; x++) {
              const idx = row + x;
              if (ownerGrid[idx] !== defender.id) continue;
              let touchesOrNearAttacker = false;
              for (let dy = -22; dy <= 22 && !touchesOrNearAttacker; dy += 2) {
                const yy = y + dy;
                if (yy < 0 || yy >= height) continue;
                const rowY = yy * width;
                for (let dx = -22; dx <= 22; dx += 2) {
                  const xx = x + dx;
                  if (xx < 0 || xx >= width) continue;
                  if (ownerGrid[rowY + xx] === attacker.id) {
                    touchesOrNearAttacker = true;
                    break;
                  }
                }
              }
              if (touchesOrNearAttacker) {
                this.pushCellToWave(q, w, idx, 0, Math.hypot(x - w.frontX, y - w.frontY) * 0.04, true);
                bridged++;
                if (bridged >= 96) break;
              }
            }
            if (bridged >= 96) break;
          }
          if (bridged >= 96) break;
        }
        if (bridged >= 96) break;
      }
      if (bridged > 0) break;
    }
    return bridged > 0;
  }

  private pushNeighborCheck(
    q: { heap: AttackMinHeap; seen: Set<number> },
    w: ExpansionWave,
    ni: number,
    depth: number
  ): void {
    const nv = this.ownerGrid[ni];
    if (nv === w.ownerId || nv === OWNER_OCEAN || this.map.terrain[ni] === 0) return;
    const validTarget =
      w.targetId === OWNER_FREE || w.targetId === OWNER_SCORCHED
        ? nv === OWNER_FREE || nv === OWNER_SCORCHED
        : nv === w.targetId || nv === OWNER_SCORCHED;
    if (!validTarget) return;

    if (!q.seen.has(ni)) {
      this.pushCellToWave(q, w, ni, depth, 0, false);
      return;
    }
    // If already queued earlier and now pinched/surrounded, repush with urgent priority so no holes remain behind the front
    const { width, height } = this.map;
    const nx = ni % width;
    const ny = (ni / width) | 0;
    const lOwn = nx > 0 && this.ownerGrid[ni - 1] === w.ownerId;
    const rOwn = nx < width - 1 && this.ownerGrid[ni + 1] === w.ownerId;
    const uOwn = ny > 0 && this.ownerGrid[ni - width] === w.ownerId;
    const dOwn = ny < height - 1 && this.ownerGrid[ni + width] === w.ownerId;
    const card = (lOwn ? 1 : 0) + (rOwn ? 1 : 0) + (uOwn ? 1 : 0) + (dOwn ? 1 : 0);
    if (card >= 3 || (lOwn && rOwn) || (uOwn && dOwn)) {
      this.pushCellToWave(q, w, ni, depth, 0, true);
      return;
    }
    if (card === 2) {
      let diag = 0;
      if (nx > 0 && ny > 0 && this.ownerGrid[ni - width - 1] === w.ownerId) diag++;
      if (nx < width - 1 && ny > 0 && this.ownerGrid[ni - width + 1] === w.ownerId) diag++;
      if (nx > 0 && ny < height - 1 && this.ownerGrid[ni + width - 1] === w.ownerId) diag++;
      if (nx < width - 1 && ny < height - 1 && this.ownerGrid[ni + width + 1] === w.ownerId) diag++;
      if (diag >= 3) {
        this.pushCellToWave(q, w, ni, depth, 0, true);
      }
    }
  }

  private nextPocketStamp(): number {
    this.pocketStampToken++;
    if (this.pocketStampToken >= 0x7fffffff) {
      this.pocketStamp.fill(0);
      this.pocketStampToken = 1;
    }
    return this.pocketStampToken;
  }

  /**
   * Immediately collapses leftover 1px speckles, horizontal/vertical dotted strips,
   * and small enclosed enemy/free pockets completely surrounded by the conquering wave's
   * territory. Never touches ocean pixels and never drains defender unspent troops/gold.
   */
  private sealCapturedTerritoryHoles(
    w: ExpansionWave,
    capturedIndices: number[],
    q: { heap: AttackMinHeap; seen: Set<number>; pocketSeeds?: number[] },
    flushPocketPass = true
  ): void {
    const { width, height, terrain } = this.map;
    const ownerGrid = this.ownerGrid;
    const atkId = w.ownerId;
    const isValidTarget = (cellOwner: number): boolean =>
      w.targetId === OWNER_FREE || w.targetId === OWNER_SCORCHED
        ? cellOwner === OWNER_FREE || cellOwner === OWNER_SCORCHED
        : cellOwner === w.targetId || cellOwner === OWNER_SCORCHED;

    // Pass 1: Immediate cascading speckle / 1px-strip collapse around every newly captured pixel
    const sealQueue = this.holeSealQueue;
    const maxSealCap = sealQueue.length;
    let sealLen = 0;
    const seedStamp = this.nextPocketStamp();
    const stamp = this.pocketStamp;

    for (let i = 0; i < capturedIndices.length; i++) {
      const idx = capturedIndices[i];
      const px = idx % width;
      const py = (idx / width) | 0;
      if (px > 0) {
        const ni = idx - 1;
        if (stamp[ni] !== seedStamp && terrain[ni] > 0 && isValidTarget(ownerGrid[ni]) && sealLen < maxSealCap) {
          stamp[ni] = seedStamp;
          sealQueue[sealLen++] = ni;
        }
      }
      if (px < width - 1) {
        const ni = idx + 1;
        if (stamp[ni] !== seedStamp && terrain[ni] > 0 && isValidTarget(ownerGrid[ni]) && sealLen < maxSealCap) {
          stamp[ni] = seedStamp;
          sealQueue[sealLen++] = ni;
        }
      }
      if (py > 0) {
        const ni = idx - width;
        if (stamp[ni] !== seedStamp && terrain[ni] > 0 && isValidTarget(ownerGrid[ni]) && sealLen < maxSealCap) {
          stamp[ni] = seedStamp;
          sealQueue[sealLen++] = ni;
        }
      }
      if (py < height - 1) {
        const ni = idx + width;
        if (stamp[ni] !== seedStamp && terrain[ni] > 0 && isValidTarget(ownerGrid[ni]) && sealLen < maxSealCap) {
          stamp[ni] = seedStamp;
          sealQueue[sealLen++] = ni;
        }
      }
    }

    let head = 0;
    let sealedCount = 0;
    const MAX_SPECKLE_SEAL = 900;
    while (head < sealLen && sealedCount < MAX_SPECKLE_SEAL) {
      const ni = sealQueue[head++];
      if (terrain[ni] === 0) continue;
      const ov = ownerGrid[ni];
      if (!isValidTarget(ov)) continue;

      const nx = ni % width;
      const ny = (ni / width) | 0;
      const lOwn = nx > 0 && ownerGrid[ni - 1] === atkId;
      const rOwn = nx < width - 1 && ownerGrid[ni + 1] === atkId;
      const uOwn = ny > 0 && ownerGrid[ni - width] === atkId;
      const dOwn = ny < height - 1 && ownerGrid[ni + width] === atkId;
      const card = (lOwn ? 1 : 0) + (rOwn ? 1 : 0) + (uOwn ? 1 : 0) + (dOwn ? 1 : 0);
      const isPinch = (lOwn && rOwn) || (uOwn && dOwn);
      let shouldSeal = card >= 3 || isPinch;
      if (!shouldSeal && card === 2) {
        let diag = 0;
        if (nx > 0 && ny > 0 && ownerGrid[ni - width - 1] === atkId) diag++;
        if (nx < width - 1 && ny > 0 && ownerGrid[ni - width + 1] === atkId) diag++;
        if (nx > 0 && ny < height - 1 && ownerGrid[ni + width - 1] === atkId) diag++;
        if (nx < width - 1 && ny < height - 1 && ownerGrid[ni + width + 1] === atkId) diag++;
        if (diag >= 3) shouldSeal = true;
      }
      if (!shouldSeal) continue;

      this.setOwner(ni, atkId, atkId);
      sealedCount++;
      // Re-check newly exposed cardinal neighbors so thin 1px chains collapse completely in one pass
      if (nx > 0) {
        const adj = ni - 1;
        if (terrain[adj] > 0 && isValidTarget(ownerGrid[adj])) {
          if (sealLen < maxSealCap) sealQueue[sealLen++] = adj;
          this.pushNeighborCheck(q, w, adj, 1);
        }
      }
      if (nx < width - 1) {
        const adj = ni + 1;
        if (terrain[adj] > 0 && isValidTarget(ownerGrid[adj])) {
          if (sealLen < maxSealCap) sealQueue[sealLen++] = adj;
          this.pushNeighborCheck(q, w, adj, 1);
        }
      }
      if (ny > 0) {
        const adj = ni - width;
        if (terrain[adj] > 0 && isValidTarget(ownerGrid[adj])) {
          if (sealLen < maxSealCap) sealQueue[sealLen++] = adj;
          this.pushNeighborCheck(q, w, adj, 1);
        }
      }
      if (ny < height - 1) {
        const adj = ni + width;
        if (terrain[adj] > 0 && isValidTarget(ownerGrid[adj])) {
          if (sealLen < maxSealCap) sealQueue[sealLen++] = adj;
          this.pushNeighborCheck(q, w, adj, 1);
        }
      }
    }

    const pocketSeeds = q.pocketSeeds ?? (q.pocketSeeds = []);
    for (let i = 0; i < sealLen; i++) {
      const c = sealQueue[i];
      if (terrain[c] > 0 && isValidTarget(ownerGrid[c])) {
        pocketSeeds.push(c);
      }
    }

    if (!flushPocketPass || pocketSeeds.length === 0) return;

    // Pass 2: Batched bounded BFS every ~0.1s per wave with shared escaped memoization
    // (already-captured frontier seeds skip in O(1); open fronts share one escapedStamp!)
    const MAX_POCKET_CELLS = 450;
    const bfsQueue = this.pocketBfsQueue;
    const escapedStamp = this.nextPocketStamp();

    for (let i = 0; i < pocketSeeds.length; i++) {
      const start = pocketSeeds[i];
      if (stamp[start] === escapedStamp || terrain[start] === 0) continue;
      if (!isValidTarget(ownerGrid[start])) continue;

      const localStamp = this.nextPocketStamp();
      let bTail = 0;
      bfsQueue[bTail++] = start;
      stamp[start] = localStamp;
      let bHead = 0;
      let escaped = false;
      let oceanEdge = 0;
      let attackerEdge = 0;

      while (bHead < bTail) {
        const p = bfsQueue[bHead++];
        const px = p % width;
        const py = (p / width) | 0;

        if (px === 0 || px === width - 1 || py === 0 || py === height - 1) {
          oceanEdge++;
          if (bTail > 36) {
            escaped = true;
            break;
          }
        }

        const n0 = px > 0 ? p - 1 : -1;
        const n1 = px < width - 1 ? p + 1 : -1;
        const n2 = py > 0 ? p - width : -1;
        const n3 = py < height - 1 ? p + width : -1;

        for (let d = 0; d < 4; d++) {
          const ni = d === 0 ? n0 : d === 1 ? n1 : d === 2 ? n2 : n3;
          if (ni < 0) continue;
          const nov = ownerGrid[ni];
          if (nov === atkId) {
            attackerEdge++;
          } else if (nov === OWNER_OCEAN || terrain[ni] === 0) {
            oceanEdge++;
            if (bTail > 36) {
              escaped = true;
              break;
            }
          } else if (isValidTarget(nov)) {
            const ns = stamp[ni];
            if (ns === escapedStamp) {
              escaped = true;
              break;
            }
            if (ns !== localStamp) {
              if (bTail >= MAX_POCKET_CELLS || (oceanEdge > 0 && bTail >= 36)) {
                escaped = true;
                break;
              }
              stamp[ni] = localStamp;
              bfsQueue[bTail++] = ni;
            }
          } else {
            // Borders another nation or unclaimed free land — not enclosed by attacker!
            escaped = true;
            break;
          }
        }
        if (escaped) break;
      }

      const pocketSize = bTail;
      const isInlandEnclosed = !escaped && oceanEdge === 0;
      const isTinyCoastalSliver = !escaped && oceanEdge > 0 && pocketSize <= 36 && attackerEdge >= oceanEdge;
      if (!isInlandEnclosed && !isTinyCoastalSliver) {
        for (let k = 0; k < pocketSize; k++) {
          stamp[bfsQueue[k]] = escapedStamp;
        }
        continue;
      }

      for (let k = 0; k < pocketSize; k++) {
        const cell = bfsQueue[k];
        if (terrain[cell] > 0 && isValidTarget(ownerGrid[cell])) {
          this.setOwner(cell, atkId, atkId);
        }
      }
    }
    pocketSeeds.length = 0;
  }

  private stepBoats(dt: number): void {
    const stormMult = this.activeEvent?.def.id === 'storm' ? 0.55 : 1.0;
    for (let i = this.boats.length - 1; i >= 0; i--) {
      const b = this.boats[i];
      const boatOwner = this.nations[b.ownerId];
      if (!boatOwner || !boatOwner.alive || boatOwner.pixels <= 0 || this.pendingDeaths.has(b.ownerId)) {
        this.boats.splice(i, 1);
        continue;
      }

      const wps = b.waypoints;
      if (wps && wps.length >= 2) {
        let wi = b.waypointIdx ?? 1;
        let stepDist = b.speed * dt * stormMult;
        while (stepDist > 0 && wi < wps.length) {
          const tx = wps[wi][0];
          const ty = wps[wi][1];
          const dx = tx - b.x;
          const dy = ty - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.001) {
            const targetAngle = Math.atan2(dy, dx);
            const curH = b.heading ?? targetAngle;
            let diff = targetAngle - curH;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            b.heading = curH + diff * Math.min(1, dt * 8);
          }
          if (stepDist >= dist) {
            b.x = tx;
            b.y = ty;
            stepDist -= dist;
            wi++;
          } else {
            b.x += (dx / dist) * stepDist;
            b.y += (dy / dist) * stepDist;
            stepDist = 0;
          }
        }
        b.waypointIdx = wi;
        b.progress = wi / wps.length;
      } else {
        b.progress += b.speed * dt * stormMult;
        b.x = b.startX + (b.targetX - b.startX) * Math.min(1, b.progress);
        b.y = b.startY + (b.targetY - b.startY) * Math.min(1, b.progress);
      }

      if (b.isTrade) {
        const tollRadius = 44 * (this.map.width / 960);
        const tollR2 = tollRadius * tollRadius;
        for (const lm of this.landmarks) {
          if (!lm.isChokepoint && lm.kind !== 'canal') continue;
          if (b.passedChokepoints?.includes(lm.id)) continue;
          const dx = b.x - lm.x;
          const dy = b.y - lm.y;
          if (dx * dx + dy * dy <= tollR2) {
            if (!b.passedChokepoints) b.passedChokepoints = [];
            b.passedChokepoints.push(lm.id);
            lm.trafficCount = (lm.trafficCount || 0) + 1;
            const holder = lm.ownerId >= 0 ? this.nations[lm.ownerId] : undefined;
            if (holder && holder.alive) {
              const weight = lm.trafficWeight ?? 2.0;
              const toll = 3600 * weight * (b.reroutedBy === holder.id ? 1.35 : 1.0);
              holder.gold += toll * holder.tradeBonus;
            }
          }
        }
      }

      if (b.progress >= 1 || (wps && (b.waypointIdx ?? 1) >= wps.length)) {
        const owner = this.nations[b.ownerId];
        if (b.returningHome) {
          if (owner && owner.alive && b.troops > 0) {
            this.queueReturningTroops(owner.id, b.troops);
          }
          this.boats.splice(i, 1);
          continue;
        }
        if (b.isTrade && owner) {
          const rushMult = this.activeEvent?.def.id === 'gold_rush' ? 1.5 : 1.0;
          const rawPayout = b.goldValue * owner.tradeBonus * rushMult;
          const blockaderId = b.blockedBy ?? this.getBlockaderOf(owner.id);
          const blockader = blockaderId !== undefined ? this.nations[blockaderId] : undefined;
          if (blockader && blockader.alive && blockader.id !== owner.id && blockader.isSuperpower) {
            owner.gold += rawPayout * 0.25;
            blockader.gold += rawPayout * 0.4;
          } else {
            owner.gold += rawPayout;
          }
        } else if (!b.isWarship && owner && owner.alive && b.troops > 0) {
          const { width, height } = this.map;
          const tx = Math.max(0, Math.min(width - 1, Math.floor(b.targetX)));
          const ty = Math.max(0, Math.min(height - 1, Math.floor(b.targetY)));
          const preTarget = this.ownerGrid[ty * width + tx];
          const harm = preTarget >= 0 ? this.canHarm(owner.id, preTarget) : { ok: true };
          if (!harm.ok) {
            // Treaty/alliance/protection prevents hostile beachhead: return troops cleanly
            this.queueReturningTroops(owner.id, b.troops);
            this.boats.splice(i, 1);
            continue;
          }
          const targetId = preTarget === owner.id || preTarget === OWNER_OCEAN ? OWNER_FREE : preTarget;
          if (preTarget >= 0 && this.nations[preTarget] && this.nations[preTarget].alive) {
            const def = this.nations[preTarget];
            const alreadyAtWar = this.getActiveWarsWith(owner.id).includes(def.id);
            this.directionalWars.set(this.dirWarKey(owner.id, def.id), this.elapsedSeconds);
            if (!def.isPlayer) def.aiTimer = 0;
            if (!alreadyAtWar) {
              this.diplomacy.recordAttack(owner, def, this.nations, this.elapsedSeconds);
              this.diplomacy.triggerUrgentAllyCall(def, owner, this.nations, this.elapsedSeconds);
            }
          }
          this.paintBlob(tx, ty, 5, owner.id, owner, 'harmable_only', undefined, owner.id);
          // Only launch a continuing wave if target wasn't just eliminated by the beachhead itself
          const targetStillAlive =
            targetId < 0 || (this.nations[targetId]?.alive && !this.pendingDeaths.has(targetId));
          if (targetStillAlive) {
            const seedFrontier: number[] = [];
            const x0 = Math.max(1, tx - 7);
            const y0 = Math.max(1, ty - 7);
            const x1 = Math.min(width - 2, tx + 7);
            const y1 = Math.min(height - 2, ty + 7);
            for (let py = y0; py <= y1; py++) {
              const row = py * width;
              for (let px = x0; px <= x1; px++) {
                const idx = row + px;
                const o = this.ownerGrid[idx];
                if (o === owner.id || o === OWNER_OCEAN) continue;
                if (
                  this.ownerGrid[idx - 1] === owner.id ||
                  this.ownerGrid[idx + 1] === owner.id ||
                  this.ownerGrid[idx - width] === owner.id ||
                  this.ownerGrid[idx + width] === owner.id
                ) {
                  seedFrontier.push(idx);
                }
              }
            }
            const waveId = this.nextId++;
            const initRate = this.computeFrontDepthRate(b.troops, targetId, owner.id, ty * width + tx, seedFrontier.length, seedFrontier.length);
            const wave: ExpansionWave = {
              id: waveId,
              ownerId: owner.id,
              targetId,
              troops: b.troops,
              frontier: seedFrontier,
              queued: null,
              speedBudget: 0,
              smoothedRate: initRate,
              targetRate: initRate,
              frontX: tx,
              frontY: ty,
              originX: tx,
              originY: ty,
              targetX: tx,
              targetY: ty,
              color: owner.color,
              active: true,
            };
            const q = { heap: new AttackMinHeap(Math.max(64, seedFrontier.length * 2)), seen: new Set<number>() };
            this.waveQueues.set(waveId, q);
            for (let k = 0; k < seedFrontier.length; k++) {
              this.pushCellToWave(q, wave, seedFrontier[k], 0, 0);
            }
            this.waves.push(wave);
          } else {
            this.queueReturningTroops(owner.id, b.troops);
          }
          if (owner.isPlayer) soundEngine.playCapture(true);
        }
        this.boats.splice(i, 1);
      }
    }
  }

  private stepPlanes(dt: number): void {
    const { width, height } = this.map;
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const p = this.planes[i];
      const owner = this.nations[p.ownerId];
      if (!owner || !owner.alive || this.pendingDeaths.has(p.ownerId)) {
        this.planes.splice(i, 1);
        continue;
      }
      p.progress += p.speed * dt;
      p.x = p.startX + (p.targetX - p.startX) * p.progress;
      p.y = p.startY + (p.targetY - p.startY) * p.progress;

      // Enemy SAM / Air Defence interception check (skip own and allied SAMs!)
      if (!p.shotDown) {
        const samR2 = this.getSlotRadius('sam') ** 2;
        const sam = this.buildings.find(
          (b) =>
            b.type === 'sam' &&
            this.nations[b.ownerId]?.alive &&
            !this.isSameOrAllied(b.ownerId, p.ownerId) &&
            b.cooldown <= 0 &&
            (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < samR2
        );
        if (sam) {
          sam.cooldown = this.getSamMaxCooldown(sam.level);
          p.shotDown = true;
          this.explosions.push({ id: this.nextId++, x: p.x, y: p.y, radius: 14, age: 0, duration: 0.9, color: '#38BDF8', text: 'Intercepted!' });
          this.planes.splice(i, 1);
          continue;
        }
      }

      if (p.progress >= 1) {
        const ix = Math.max(0, Math.min(width - 1, Math.floor(p.targetX)));
        const iy = Math.max(0, Math.min(height - 1, Math.floor(p.targetY)));
        const landingOwner = this.ownerGrid[iy * width + ix];
        if (landingOwner < 0 || this.canHarm(owner.id, landingOwner).ok) {
          if (landingOwner >= 0 && this.nations[landingOwner]?.alive) {
            const def = this.nations[landingOwner];
            const alreadyAtWar = this.getActiveWarsWith(owner.id).includes(def.id);
            this.directionalWars.set(this.dirWarKey(owner.id, def.id), this.elapsedSeconds);
            if (!def.isPlayer) def.aiTimer = 0;
            if (!alreadyAtWar) {
              this.diplomacy.recordAttack(owner, def, this.nations, this.elapsedSeconds);
              this.diplomacy.triggerUrgentAllyCall(def, owner, this.nations, this.elapsedSeconds);
            }
          }
          this.paintBlob(p.targetX, p.targetY, 5, owner.id, owner, 'harmable_only', undefined, owner.id);
          this.explosions.push({ id: this.nextId++, x: p.targetX, y: p.targetY, radius: 16, age: 0, duration: 1.0, color: owner.color, text: 'Air drop!' });
          if (owner.isPlayer) soundEngine.playCapture(true);
        }
        this.planes.splice(i, 1);
      }
    }
  }

  private stepMissiles(dt: number): void {
    const { width, height, terrain } = this.map;
    // Tick SAM Missile Defence reload cooldowns (Lv1: 28s, Lv2: 16s, Lv3: 8s)
    for (let bi = 0; bi < this.buildings.length; bi++) {
      const b = this.buildings[bi];
      if (b.type === 'sam' && b.cooldown > 0) {
        b.cooldown = Math.max(0, b.cooldown - dt);
      }
    }

    const samR2 = this.getSlotRadius('sam') ** 2;

    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      const launcher = this.nations[m.ownerId];
      if (!launcher || !launcher.alive || this.pendingDeaths.has(m.ownerId)) {
        this.missiles.splice(i, 1);
        continue;
      }

      m.progress += m.speed * dt;
      const mx = m.startX + (m.targetX - m.startX) * Math.min(1, m.progress);
      const my = m.startY + (m.targetY - m.startY) * Math.min(1, m.progress);

      // Intercept incoming missiles inside a hostile SAM's small fixed radius (skip own and allied SAMs!)
      const interceptor = this.buildings.find(
        (b) =>
          b.type === 'sam' &&
          this.nations[b.ownerId]?.alive &&
          !this.isSameOrAllied(b.ownerId, m.ownerId) &&
          b.cooldown <= 0 &&
          (b.x - mx) ** 2 + (b.y - my) ** 2 <= samR2
      );
      if (interceptor) {
        interceptor.cooldown = this.getSamMaxCooldown(interceptor.level);
        this.explosions.push({
          id: this.nextId++,
          x: mx,
          y: my,
          radius: 15,
          age: 0,
          duration: 1.1,
          color: '#38BDF8',
          text: 'SAM Intercept!',
        });
        this.addNews(`SAM battery intercepted incoming ${m.kind.toUpperCase()}!`, 'info', mx, my);
        this.missiles.splice(i, 1);
        continue;
      }

      if (m.progress >= 1) {
        const r = m.radius;
        const r2 = r * r;
        const impactedOwners = new Set<number>();
        const hitEnemies = new Set<number>();

        // 1. Pre-compute rural troop density per nation so EMPTY land loses minimal troops (NOT global massacre!)
        const cityCapByOwner = new Map<number, number>();
        for (const b of this.buildings) {
          if (b.type === 'city') {
            cityCapByOwner.set(b.ownerId, (cityCapByOwner.get(b.ownerId) || 0) + BLITZ_SIM_CONFIG.cityTroopCapBonus * b.level);
          }
        }
        const ruralCostByOwner = new Map<number, number>();
        for (const n of this.nations) {
          if (!n || !n.alive) continue;
          const totalCityCap = cityCapByOwner.get(n.id) || 0;
          const ruralShare = Math.max(0.15, 1 - totalCityCap / Math.max(1, n.troopCap));
          const ruralDensity = (n.troops * ruralShare) / Math.max(1, n.pixels);
          ruralCostByOwner.set(n.id, Math.max(0.4, Math.min(6, ruralDensity * 0.45)));
        }

        // 2. Apply LOCALIZED infrastructure damage: cities lose their troops, factories/ports lose gold!
        let totalTroopsLost = 0;
        let totalGoldLost = 0;
        let citiesHit = 0;
        for (let bi = this.buildings.length - 1; bi >= 0; bi--) {
          const b = this.buildings[bi];
          if ((b.x - m.targetX) ** 2 + (b.y - m.targetY) ** 2 > r2) continue;
          const owner = this.nations[b.ownerId];
          if (!owner) continue;
          if (b.ownerId !== m.ownerId && !this.canHarm(m.ownerId, b.ownerId).ok) continue;
          impactedOwners.add(owner.id);
          if (b.ownerId !== m.ownerId) hitEnemies.add(b.ownerId);

          if (b.type === 'city') {
            const cityCap = BLITZ_SIM_CONFIG.cityTroopCapBonus * b.level;
            const shareFrac = Math.min(0.65, cityCap / Math.max(1, owner.troopCap));
            const localizedLoss = Math.round(owner.troops * shareFrac * (m.kind === 'missile' ? 0.6 : 1.0));
            owner.troops = Math.max(0, owner.troops - localizedLoss);
            totalTroopsLost += localizedLoss;
            citiesHit++;
          } else if (b.type === 'factory') {
            const gLoss = Math.min(owner.gold, 85_000 * b.level);
            owner.gold -= gLoss;
            totalGoldLost += gLoss;
          } else if (b.type === 'port') {
            const gLoss = Math.min(owner.gold, 65_000 * b.level);
            owner.gold -= gLoss;
            totalGoldLost += gLoss;
          }

          if (m.kind === 'missile' && b.level > 1) {
            b.level--;
          } else {
            const cellIdx = Math.floor(b.y) * width + Math.floor(b.x);
            this.buildingAtCell.delete(cellIdx);
            owner.buildingCounts[b.type] = Math.max(0, (owner.buildingCounts[b.type] || 1) - 1);
            this.buildings.splice(bi, 1);
          }
        }

        // 3. Scorch terrain inside blast radius via setOwner (respects protection, allies, and truces)
        const x0 = Math.max(0, Math.floor(m.targetX - r));
        const y0 = Math.max(0, Math.floor(m.targetY - r));
        const x1 = Math.min(width - 1, Math.ceil(m.targetX + r));
        const y1 = Math.min(height - 1, Math.ceil(m.targetY + r));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            if ((x - m.targetX) ** 2 + (y - m.targetY) ** 2 > r2) continue;
            const idx = y * width + x;
            if (terrain[idx] === 0) continue;
            const prev = this.ownerGrid[idx];
            if (prev >= 0 && prev !== m.ownerId && !this.canHarm(m.ownerId, prev).ok) {
              continue;
            }
            if (prev >= 0 && this.nations[prev]) {
              const n = this.nations[prev];
              const pxLoss = Math.min(n.troops, ruralCostByOwner.get(prev) ?? 1.5);
              n.troops = Math.max(0, n.troops - pxLoss);
              totalTroopsLost += pxLoss;
              impactedOwners.add(prev);
              if (prev !== m.ownerId) hitEnemies.add(prev);
            }
            this.setOwner(idx, OWNER_SCORCHED, m.ownerId);
            if (this.scorchTimer[idx] <= 0) {
              this.scorchedCells.push(idx);
            }
            this.scorchTimer[idx] = 45;
          }
        }

        for (const eid of hitEnemies) {
          const def = this.nations[eid];
          if (!def || !def.alive || this.pendingDeaths.has(eid)) continue;
          const alreadyAtWar = this.getActiveWarsWith(launcher.id).includes(def.id);
          this.directionalWars.set(this.dirWarKey(launcher.id, def.id), this.elapsedSeconds);
          if (!def.isPlayer) def.aiTimer = 0;
          if (!alreadyAtWar) {
            this.diplomacy.recordAttack(launcher, def, this.nations, this.elapsedSeconds);
            this.diplomacy.triggerUrgentAllyCall(def, launcher, this.nations, this.elapsedSeconds);
          }
        }

        // Immediately recalculate rates for every hit nation so cap/growth/gold reflect exact destroyed infrastructure!
        for (const oid of impactedOwners) {
          const on = this.nations[oid];
          if (on && on.alive && !this.pendingDeaths.has(oid)) this.recomputeNationRates(on);
        }

        const summary =
          citiesHit > 0
            ? `Hit ${citiesHit} city (-${Math.round(totalTroopsLost / 1000)}K)`
            : totalGoldLost > 0
            ? `-${Math.round(totalGoldLost / 1000)}K Gold`
            : `-${Math.round(totalTroopsLost)} troops`;

        this.labelsDirty = true;
        this.explosions.push({ id: this.nextId++, x: m.targetX, y: m.targetY, radius: r * 1.4, age: 0, duration: 1.4, color: m.color, text: summary });
        soundEngine.playClash(this.config.startingEra);
        this.missiles.splice(i, 1);
      }
    }
  }

  private stepScorchedCells(dt: number): void {
    if (this.scorchedCells.length === 0) return;
    for (let i = this.scorchedCells.length - 1; i >= 0; i--) {
      const idx = this.scorchedCells[i];
      if (this.ownerGrid[idx] !== OWNER_SCORCHED) {
        this.scorchTimer[idx] = 0;
        const last = this.scorchedCells.pop()!;
        if (i < this.scorchedCells.length) this.scorchedCells[i] = last;
        continue;
      }
      this.scorchTimer[idx] -= dt;
      if (this.scorchTimer[idx] <= 0) {
        this.scorchTimer[idx] = 0;
        this.setOwner(idx, OWNER_FREE);
        const last = this.scorchedCells.pop()!;
        if (i < this.scorchedCells.length) this.scorchedCells[i] = last;
      }
    }
  }

  private stepSupplyDrops(dt: number): void {
    this.supplyDropTimer -= dt;
    if (this.supplyDropTimer <= 0) {
      this.supplyDropTimer = 45;
      // Drop neutrally near ANY alive nation globally (zero player-only advantage!)
      const alive = this.nations.filter((n) => n && n.alive);
      const anchor = alive.length > 0 ? this.rng.pick(alive) : this.getPlayer();
      const land = anchor
        ? this.findNearestLand(anchor.x + this.rng.range(-90, 90), anchor.y + this.rng.range(-70, 70), 35)
        : null;
      if (land) {
        const isGold = this.rng.next() < 0.6;
        this.supplyDrops.push({
          id: this.nextId++,
          x: land[0],
          y: land[1],
          timer: 14,
          rewardType: isGold ? 'gold' : 'troops',
          amount: isGold ? 160_000 : 14_000,
          landed: false,
        });
        this.addNews(`A supply drop is falling near ${anchor.name}!`, 'gold', land[0], land[1]);
        if (anchor.isPlayer) {
          this.showBanner('Supply drop incoming', 'Hold the ground it lands on to claim it!', 'purple', 3.2);
        }
      }
    }

    for (let i = this.supplyDrops.length - 1; i >= 0; i--) {
      const s = this.supplyDrops[i];
      s.timer -= dt;
      if (s.timer <= 0) {
        const holder = this.ownerGrid[Math.floor(s.y) * this.map.width + Math.floor(s.x)];
        if (holder >= 0 && this.nations[holder]) {
          const n = this.nations[holder];
          if (s.rewardType === 'gold') n.gold += s.amount;
          else n.troops = Math.min(n.troopCap * 1.2, n.troops + s.amount);
          this.explosions.push({
            id: this.nextId++,
            x: s.x,
            y: s.y,
            radius: 16,
            age: 0,
            duration: 1.5,
            color: '#F3C63F',
            text: s.rewardType === 'gold' ? `+${Math.round(s.amount / 1000)}K Gold` : `+${Math.round(s.amount / 1000)}K Troops`,
          });
          if (n.isPlayer) soundEngine.playCapture(true);
        }
        this.supplyDrops.splice(i, 1);
      }
    }
  }

  private stepWorldEvents(dt: number): void {
    if (this.activeEvent) {
      this.activeEvent.remaining -= dt;
      if (this.activeEvent.remaining <= 0) this.activeEvent = null;
      return;
    }
    if (this.upcomingEvent) {
      this.upcomingEvent.countdown -= dt;
      if (this.upcomingEvent.countdown <= 0) {
        this.activeEvent = { def: this.upcomingEvent.def, remaining: this.upcomingEvent.def.duration };
        this.upcomingEvent = null;
        this.addNews(`${this.activeEvent.def.name} has begun!`, 'gold');
        soundEngine.playSelect();
      }
      return;
    }
    this.eventTimer -= dt;
    if (this.eventTimer <= 0) {
      this.eventTimer = 95;
      const def = this.rng.pick(WORLD_EVENTS);
      this.upcomingEvent = { def, countdown: 15 };
    }
  }

  private stepEconomy(dt: number): void {
    const rushMult = this.activeEvent?.def.id === 'gold_rush' ? 3.0 : 1.0;
    const warFever = this.activeEvent?.def.id === 'war_fever' ? 1.35 : 1.0;
    const eraGrow = BLITZ_ERAS[this.config.startingEra].growthMult;
    const harvestMult = this.activeEvent?.def.id === 'harvest' ? 1.6 : 1.0;

    // Prune expired directional wars so war/attack lookups stay tiny and instantaneous
    for (const [k, lastTs] of this.directionalWars.entries()) {
      if (this.elapsedSeconds - lastTs > 32) this.directionalWars.delete(k);
    }

    // Single-pass building & landmark tally (avoids 4 * N * B repeated array filtering!)
    const bStats = new Map<number, { cities: number; factories: number; ports: number; barracks: number; portList: PlacedBuilding[] }>();
    const allPorts: PlacedBuilding[] = [];
    for (let bi = 0; bi < this.buildings.length; bi++) {
      const b = this.buildings[bi];
      let st = bStats.get(b.ownerId);
      if (!st) {
        st = { cities: 0, factories: 0, ports: 0, barracks: 0, portList: [] };
        bStats.set(b.ownerId, st);
      }
      if (b.type === 'city') st.cities += b.level;
      else if (b.type === 'factory') st.factories += b.level;
      else if (b.type === 'port') {
        st.ports += b.level;
        st.portList.push(b);
        allPorts.push(b);
      } else if (b.type === 'barracks') st.barracks += b.level;
    }

    const lmGoldByOwner = new Map<number, number>();
    for (let li = 0; li < this.landmarks.length; li++) {
      const l = this.landmarks[li];
      if (l.isChokepoint || l.kind === 'canal') {
        l.trafficCount = Math.max(0, (l.trafficCount || 0) * 0.96);
        const w = l.trafficWeight ?? 2.0;
        const trafficMult = 1 + Math.min(2.2, (l.trafficCount || 0) * 0.25);
        l.effectiveGoldPerSec = Math.round(l.goldPerSec * trafficMult * (0.75 + w * 0.12));
      } else {
        l.effectiveGoldPerSec = l.goldPerSec;
      }
      if (l.ownerId >= 0) {
        lmGoldByOwner.set(
          l.ownerId,
          (lmGoldByOwner.get(l.ownerId) || 0) + (l.effectiveGoldPerSec || l.goldPerSec) * rushMult
        );
      }
    }

    for (const n of this.nations) {
      if (!n.alive) continue;
      const st = bStats.get(n.id);
      const cities = st ? st.cities : 0;
      const factories = st ? st.factories : 0;
      const ports = st ? st.ports : 0;
      const barracks = st ? st.barracks : 0;

      // Troop Cap scales directly with acquired land + cities (normalized across finer map resolutions)
      const capPerPx = BLITZ_GROWTH_CONFIG.capPerPxBySize[this.config.worldSize] ?? 7.0;
      n.troopCap = Math.round(
        (BLITZ_GROWTH_CONFIG.baseTroopCap + n.pixels * capPerPx + cities * BLITZ_SIM_CONFIG.cityTroopCapBonus) * harvestMult
      );

      // Exact OpenFront / Blitz troop growth curve:
      //   rate = (base + coeff * troops^0.73) * (1 - troops / troopCap)
      // Peaks analytically at r_opt = 0.73 / 1.73 ≈ 42.2%, accelerates sharply up to the white line,
      // and drops off steeply well beyond it!
      const ratio = Math.max(0, Math.min(1, n.troops / Math.max(1, n.troopCap)));
      const remainingHeadroom = Math.max(0, 1 - ratio);
      const rawCurve =
        (BLITZ_GROWTH_CONFIG.base +
          BLITZ_GROWTH_CONFIG.coeff * Math.pow(Math.max(1, n.troops), BLITZ_GROWTH_CONFIG.exponent)) *
        remainingHeadroom;
      const barracksRate = barracks * BLITZ_GROWTH_CONFIG.barracksBonusPerLevel * Math.max(0.15, remainingHeadroom);
      const baseRate =
        n.troops < n.troopCap
          ? Math.max(BLITZ_GROWTH_CONFIG.minRateWhileBelowCap, rawCurve + barracksRate)
          : 0;
      n.troopRate = baseRate * n.growthBonus * warFever * eraGrow;
      if (n.troops < n.troopCap) {
        n.troops = Math.min(n.troopCap, n.troops + n.troopRate * dt);
      }

      // Landmark Gold Income
      const lmGold = lmGoldByOwner.get(n.id) || 0;

      const goldPerPx = BLITZ_GROWTH_CONFIG.goldPerPxBySize[this.config.worldSize] ?? 1.7;
      n.goldRate =
        (900 + n.pixels * goldPerPx + factories * 2600 + ports * 1500 + lmGold) *
        n.tradeBonus *
        this.getEconomicCoalitionBonus(n.id);
      n.gold += n.goldRate * dt;

      // Spawn periodic visual trade ships strictly along verified Ocean A* shipping lanes!
      // Ships actively funnel through strategic chokepoints (Panama, Suez, Hormuz, Malacca, etc.)
      // and respect superpower reroutes & blockades!
      if (ports > 0 && st && allPorts.length > st.portList.length && this.rng.next() < 0.12 && this.boats.filter((b) => b.ownerId === n.id && b.isTrade).length < 3) {
        const myPorts = st.portList;
        const otherPorts = allPorts.filter((b) => b.ownerId !== n.id);
        if (myPorts.length > 0 && otherPorts.length > 0) {
          const portB = this.rng.pick(myPorts);
          const sortedOthers = [...otherPorts].sort(
            (a, b) => Math.hypot(a.x - portB.x, a.y - portB.y) - Math.hypot(b.x - portB.x, b.y - portB.y)
          );
          const wStart = this.findNearestWater(portB.x, portB.y, 12);
          if (wStart) {
            // Check if any superpower is actively rerouting trade lanes through its canal/strait
            const rerouter = this.nations.find((sp) => sp && sp.alive && sp.isSuperpower && sp.tradeRerouteLandmarkId);
            const rerouteLm = rerouter?.tradeRerouteLandmarkId
              ? this.landmarks.find((l) => l.id === rerouter.tradeRerouteLandmarkId)
              : undefined;
            for (const otherPort of sortedOthers.slice(0, 5)) {
              const wEnd = this.findNearestWater(otherPort.x, otherPort.y, 12);
              if (!wEnd) continue;
              let route: [number, number][] | null = null;
              let reroutedBy: number | undefined;

              // Route through superpower reroute canal or nearest busy chokepoint when reachable
              const viaLm =
                rerouteLm && Math.hypot(rerouteLm.x - (portB.x + otherPort.x) * 0.5, rerouteLm.y - (portB.y + otherPort.y) * 0.5) < this.map.width * 0.28
                  ? rerouteLm
                  : this.landmarks.find(
                      (l) =>
                        (l.isChokepoint || l.kind === 'canal') &&
                        Math.hypot(l.x - (portB.x + otherPort.x) * 0.5, l.y - (portB.y + otherPort.y) * 0.5) < this.map.width * 0.16
                    );
              if (viaLm) {
                const wMid = this.findNearestWater(viaLm.x, viaLm.y, 16);
                if (wMid) {
                  const leg1 = this.seaRouter.findRoute(wStart[0], wStart[1], wMid[0], wMid[1]);
                  const leg2 = leg1 ? this.seaRouter.findRoute(wMid[0], wMid[1], wEnd[0], wEnd[1]) : null;
                  if (leg1 && leg2 && leg1.length >= 2 && leg2.length >= 2) {
                    route = [...leg1, ...leg2.slice(1)];
                    if (rerouteLm && viaLm.id === rerouteLm.id && rerouter) {
                      reroutedBy = rerouter.id;
                    }
                  }
                }
              }
              if (!route) {
                route = this.seaRouter.findRoute(wStart[0], wStart[1], wEnd[0], wEnd[1]);
              }
              if (route && route.length >= 2) {
                const wp1 = route[1];
                const blockedBy = this.getBlockaderOf(n.id) ?? this.getBlockaderOf(otherPort.ownerId);
                const distBonus = Math.min(28_000, Math.hypot(otherPort.x - portB.x, otherPort.y - portB.y) * 65);
                this.boats.push({
                  id: this.nextId++,
                  ownerId: n.id,
                  destinationOwnerId: otherPort.ownerId,
                  isTrade: true,
                  isWarship: false,
                  x: wStart[0],
                  y: wStart[1],
                  startX: wStart[0],
                  startY: wStart[1],
                  targetX: wEnd[0],
                  targetY: wEnd[1],
                  progress: 0,
                  speed: 22 * (this.map.width / 1280),
                  troops: 0,
                  goldValue: Math.round(18_000 + distBonus + (viaLm ? 6000 * (viaLm.trafficWeight ?? 1.5) : 0)),
                  color: blockedBy !== undefined ? '#F87171' : '#F3C63F',
                  waypoints: route,
                  waypointIdx: 1,
                  heading: Math.atan2(wp1[1] - wStart[1], wp1[0] - wStart[0]),
                  reroutedBy,
                  blockedBy,
                });
                break;
              }
            }
          }
        }
      }

      // Milestone Advantage Star Unlock (identical parity for BOTH player and AI!)
      const pct = this.getAreaPct(n.id);
      if (pct >= n.nextMilestonePct) {
        n.nextMilestonePct = Math.round((n.nextMilestonePct * 1.9 + 0.3) * 10) / 10;
        if (n.isPlayer) {
          n.pendingAdvantageChoices++;
          this.showBanner('Choose an advantage', 'Your nation has grown. Press the gold star!', 'gold', 4.5);
          soundEngine.playTech();
        } else {
          const unowned = ADVANTAGE_POOL.filter((a) => !n.advantages.includes(a.id));
          if (unowned.length > 0) {
            this.applyAdvantageToNation(n, this.rng.pick(unowned).id);
          }
        }
      }
    }

    if (this.labelsDirty) {
      this.recomputeAllLabelAnchors();
    }
    this.updateSuperpowers();
  }

  /**
   * Computes live Superpower rankings (land, troops, gold rate, held chokepoints).
   * Top 4 powers gain Trade Route Blockade & Reroute abilities (including the player!).
   */
  private updateSuperpowers(): void {
    const chokeCounts = new Map<number, number>();
    for (const lm of this.landmarks) {
      if ((lm.isChokepoint || lm.kind === 'canal') && lm.ownerId >= 0) {
        chokeCounts.set(lm.ownerId, (chokeCounts.get(lm.ownerId) || 0) + 1);
      }
    }
    const ranked: Nation[] = [];
    for (const n of this.nations) {
      if (!n || !n.alive) {
        if (n) n.isSuperpower = false;
        continue;
      }
      const share = this.getAreaPct(n.id);
      const chokes = chokeCounts.get(n.id) || 0;
      n.powerScore = share * 6.5 + (n.troops / 25_000) * 18 + (n.goldRate / 10_000) * 14 + chokes * 16;
      n.isSuperpower = false;
      ranked.push(n);
    }
    ranked.sort((a, b) => (b.powerScore || 0) - (a.powerScore || 0));
    const maxSP = Math.min(4, ranked.length);
    const currentSPIds = new Set<number>();
    for (let i = 0; i < maxSP; i++) {
      const sp = ranked[i];
      if (this.getAreaPct(sp.id) >= 2.0 || (chokeCounts.get(sp.id) || 0) >= 1) {
        sp.isSuperpower = true;
        currentSPIds.add(sp.id);
        // Special announcement whenever ANY nation newly ascends to Superpower rank!
        if (this.elapsedSeconds > 1 && !this.announcedSuperpowers.has(sp.id)) {
          this.announcedSuperpowers.add(sp.id);
          this.explosions.push({
            id: this.nextId++,
            x: sp.x,
            y: sp.y,
            radius: 26,
            age: 0,
            duration: 1.6,
            color: '#F3C63F',
            text: `SUPERPOWER!`,
          });
          if (sp.isPlayer) {
            this.showBanner('Superpower Status!', 'You unlocked ICBM pads, Blockades & Trade Rerouting!', 'gold', 5.0);
            this.addNews(`${sp.name} emerged as a global Superpower! ICBM & Trade Controls unlocked.`, 'gold', sp.x, sp.y);
            soundEngine.playTech();
          } else {
            this.showBanner(`New Superpower: ${sp.name}`, `${sp.name} rose to global Superpower rank!`, 'gold', 4.2);
            this.addNews(`${sp.name} has emerged as a global Superpower!`, 'gold', sp.x, sp.y);
          }
          this.uiNotify?.();
        }
      }
    }

    // Allow re-announcement if a fallen superpower regains its rank later
    for (const prevId of Array.from(this.announcedSuperpowers)) {
      if (!currentSPIds.has(prevId)) this.announcedSuperpowers.delete(prevId);
    }

    const player = this.getPlayer();
    if (player) {
      if (player.isSuperpower && !this.playerWasSuperpower) {
        this.playerWasSuperpower = true;
      } else if (!player.isSuperpower && this.playerWasSuperpower) {
        this.playerWasSuperpower = false;
        player.tradeBlockedTargets = [];
        player.tradeRerouteLandmarkId = null;
      }
    }
  }

  /**
   * Smart AI Superpower trade warfare: blockades active war enemies / dangerous rivals,
   * lifts blockades on allies/peace partners, and reroutes global trade through its richest canal/strait!
   */
  private stepSuperpowerTrade(): void {
    for (const n of this.nations) {
      if (!n || !n.alive || n.isPlayer || !n.isSuperpower) continue;
      if (!n.tradeBlockedTargets) n.tradeBlockedTargets = [];

      // 1. Lift blockades on dead/allied/truce nations
      n.tradeBlockedTargets = n.tradeBlockedTargets.filter((tid) => {
        const t = this.nations[tid];
        return t && t.alive && !n.allies.includes(tid) && !this.diplomacy.isTruceActive(n.id, tid, this.elapsedSeconds);
      });

      // 2. Blockade most dangerous active enemy (or top wealthy non-allied rival post-protection)
      if (this.protectionRemaining <= 0 && n.tradeBlockedTargets.length < 2) {
        const wars = this.getActiveWarsWith(n.id);
        let bestTarget: Nation | null = null;
        let bestScore = -1;
        for (const r of this.nations) {
          if (!r || !r.alive || r.id === n.id || n.allies.includes(r.id) || n.tradeBlockedTargets.includes(r.id)) continue;
          if (this.diplomacy.isTruceActive(n.id, r.id, this.elapsedSeconds)) continue;
          const atWar = wars.includes(r.id);
          const rel = this.diplomacy.getRelation(n.id, r.id);
          if (!atWar && (rel?.hostility || 0) < 42) continue;
          const sc = (atWar ? 120 : 40) + r.goldRate * 0.008;
          if (sc > bestScore) {
            bestScore = sc;
            bestTarget = r;
          }
        }
        if (bestTarget) {
          this.toggleTradeBlockade(bestTarget.id, n.id);
        }
      }

      // 3. Reroute global trade through own highest-value canal/strait!
      const ownedChokes = this.landmarks
        .filter((l) => (l.isChokepoint || l.kind === 'canal') && l.ownerId === n.id)
        .sort((a, b) => (b.trafficWeight ?? 1) * (b.effectiveGoldPerSec || b.goldPerSec) - (a.trafficWeight ?? 1) * (a.effectiveGoldPerSec || a.goldPerSec));
      if (ownedChokes.length > 0) {
        n.tradeRerouteLandmarkId = ownedChokes[0].id;
      } else {
        n.tradeRerouteLandmarkId = null;
      }
    }
  }

  /**
   * Dark-Horse Underdog Surge: adds dramatic chance so a small nation (e.g., Singapore, Belarus, NZ, PNG)
   * can suddenly experience a Golden Surge, build rapidly, and challenge/upset major powers!
   */
  private stepDarkHorseSurge(dt: number): void {
    // Tick down active rising surges
    for (const n of this.nations) {
      if (n && n.alive && (n.risingSurgeRemaining || 0) > 0) {
        n.risingSurgeRemaining = Math.max(0, (n.risingSurgeRemaining || 0) - dt);
        if (n.risingSurgeRemaining === 0 && n.ambitionTier === 'rising') {
          n.ambitionTier = 'normal';
        }
      }
    }

    this.darkHorseTimer -= dt;
    if (this.darkHorseTimer > 0) return;
    this.darkHorseTimer = this.rng.range(58, 86);

    const iconicUnderdogs = new Set(['SG', 'NZ', 'PG', 'BY', 'NL', 'CH', 'KR', 'TW', 'IE', 'PT', 'GR', 'LK', 'KH']);
    const candidates = this.nations.filter(
      (n) => n && n.alive && !n.isPlayer && n.ambitionTier !== 'major' && n.ambitionTier !== 'rising' && this.getAreaPct(n.id) < 4.5
    );
    if (candidates.length === 0) return;

    // Slight bias toward iconic punchy smaller nations so surprises feel memorable
    const favored = candidates.filter((c) => iconicUnderdogs.has(c.code));
    const pick = favored.length > 0 && this.rng.next() < 0.65 ? this.rng.pick(favored) : this.rng.pick(candidates);
    pick.ambitionTier = 'rising';
    pick.risingSurgeRemaining = 95;
    pick.gold += 180_000;
    pick.troops = Math.min(pick.troopCap * 1.1, pick.troops + 12_000);
    pick.growthBonus = Math.min(1.45, pick.growthBonus + 0.25);
    pick.tradeBonus = Math.min(1.5, pick.tradeBonus + 0.3);
    pick.personality = 'aggressive';
    this.addNews(`${pick.name} entered a Golden Surge — rising underdog!`, 'gold', pick.x, pick.y);
    this.showBanner('Rising Underdog!', `${pick.name} surged rapidly and now rivals the great powers!`, 'purple', 3.6);
  }

  private checkLandmarks(): void {
    const { width } = this.map;
    const player = this.getPlayer();
    for (const lm of this.landmarks) {
      const owner = this.ownerGrid[Math.floor(lm.y) * width + Math.floor(lm.x)];
      const newOwner = owner >= 0 ? owner : -1;
      if (newOwner !== lm.ownerId) {
        const prevOwner = lm.ownerId;
        lm.ownerId = newOwner;
        if (newOwner === player.id) {
          this.showBanner(`You hold ${lm.name}`, `Bring ${(lm.goldPerSec / 1000).toFixed(0)}K gold a second.`, 'gold', 3.4);
          this.addNews(`You now hold ${lm.name}`, 'gold', lm.x, lm.y);
          soundEngine.playCapture(true);
        } else if (prevOwner === player.id) {
          this.addNews(`You lost ${lm.name}`, 'danger', lm.x, lm.y);
        }
      }
    }
  }

  private checkMissions(): void {
    const player = this.getPlayer();
    if (!player) return;
    for (let i = 0; i < this.missions.length; i++) {
      const m = this.missions[i];
      if (m.completed) continue;
      if (m.kind === 'conquer_tribes') m.progress = player.tribesConquered;
      if (m.kind === 'build_city') m.progress = player.buildingCounts['city'] || 0;
      if (m.kind === 'build_port') m.progress = player.buildingCounts['port'] || 0;
      if (m.kind === 'build_factory') m.progress = player.buildingCounts['factory'] || 0;
      if (m.kind === 'build_bunker') m.progress = player.buildingCounts['bunker'] || 0;
      if (m.kind === 'reach_pct') m.progress = this.getAreaPct(player.id);
      if (m.kind === 'hold_landmark') m.progress = this.landmarks.filter((l) => l.ownerId === player.id).length;

      if (m.progress >= m.target) {
        m.completed = true;
        player.gold += m.rewardGold;
        this.showBanner('Mission complete', `+${Math.round(m.rewardGold / 1000)}K Gold`, 'green', 3.0);
        this.addNews(`Mission complete: ${m.label} (+${Math.round(m.rewardGold / 1000)}K Gold)`, 'success', undefined, undefined, 'economy');
        soundEngine.playTech();
        // Grant equivalent milestone gold parity to alive AI nations that hit the same benchmark!
        for (const n of this.nations) {
          if (!n.alive || n.isPlayer) continue;
          const aiHit =
            (m.kind === 'conquer_tribes' && n.tribesConquered >= m.target) ||
            (m.kind === 'build_city' && (n.buildingCounts['city'] || 0) >= m.target) ||
            (m.kind === 'build_port' && (n.buildingCounts['port'] || 0) >= m.target) ||
            (m.kind === 'build_factory' && (n.buildingCounts['factory'] || 0) >= m.target) ||
            (m.kind === 'build_bunker' && (n.buildingCounts['bunker'] || 0) >= m.target) ||
            (m.kind === 'reach_pct' && this.getAreaPct(n.id) >= m.target) ||
            (m.kind === 'hold_landmark' && this.landmarks.filter((l) => l.ownerId === n.id).length >= m.target);
          if (aiHit) n.gold += m.rewardGold;
        }
        this.replaceCompletedMission(i);
      }
    }
  }

  private getAIDiffMult(): number {
    return this.config.difficulty === 'easy'
      ? 0.85
      : this.config.difficulty === 'normal'
      ? 1.15
      : this.config.difficulty === 'hard'
      ? 1.45
      : this.config.difficulty === 'expert'
      ? 1.85
      : 1.4;
  }

  public setAdvancedAIActivationThreshold(val: number): void {
    const clean = sanitizeAdvancedAIThreshold(val);
    this.advancedAIActivationThreshold = clean;
    this.config.advancedAIActivationThreshold = clean;
    this.updateMajorPowerClassification();
    this.stepTier2Promotion();
    this.uiNotify?.();
  }

  public isNationTier2(nationId: number): boolean {
    return this.tier2ActiveNations.has(nationId);
  }

  public isNationEligibleMajorPower(nationId: number): boolean {
    return this.eligibleMajorPowers.has(nationId);
  }

  public getSurvivingMajorPowerCount(): number {
    return this.survivingMajorPowerCount;
  }

  public getActiveTier2Count(): number {
    return this.tier2ActiveNations.size;
  }

  public getAISchedulerMetrics(): AISchedulerMetrics & {
    threshold: number;
  } {
    return {
      ...this.aiScheduler.metrics,
      threshold: this.advancedAIActivationThreshold,
      activeTier2Count: this.tier2ActiveNations.size,
      survivingMajorPowers: this.survivingMajorPowerCount,
    };
  }

  public getLightweightAIMetrics(): { evalCount: number; cacheHitCount: number } {
    return {
      evalCount: this.lightweightAI.evalCount,
      cacheHitCount: this.lightweightAI.cacheHitCount,
    };
  }

  private computePowerScore(n: Nation): number {
    return n.pixels * 1.4 + n.troops * 0.08 + n.troopCap * 0.04 + (n.isSuperpower ? 650 : 0);
  }

  /**
   * Dynamically identifies surviving major powers (NEVER solely static flags and NEVER counting
   * collapsed 1-province remnants when late-game powers consolidate).
   */
  private updateMajorPowerClassification(): void {
    let aliveAiCount = 0;
    let totalAlivePx = 0;
    let topScore = 0;
    let topTroops = 0;

    for (let i = 0; i < this.nations.length; i++) {
      const n = this.nations[i];
      if (!n || !n.alive || n.pixels <= 0 || this.pendingDeaths.has(n.id)) continue;
      if (!n.isPlayer) aliveAiCount++;
      totalAlivePx += n.pixels;
      const sc = this.computePowerScore(n);
      if (sc > topScore) topScore = sc;
      if (n.troops > topTroops) topTroops = n.troops;
    }

    this.lastClassifiedAliveCount = aliveAiCount;
    this.eligibleMajorPowers.clear();

    if (aliveAiCount === 0 || totalAlivePx <= 0) {
      this.survivingMajorPowerCount = 0;
      this.tier2ActiveNations.clear();
      this.aiScheduler.metrics.survivingMajorPowers = 0;
      this.aiScheduler.metrics.activeTier2Count = 0;
      return;
    }

    const avgPx = totalAlivePx / Math.max(1, aliveAiCount);
    const totalLand = Math.max(1, this.map.totalLandPixels);

    for (let i = 0; i < this.nations.length; i++) {
      const n = this.nations[i];
      if (!n || !n.alive || n.isPlayer || n.pixels <= 0 || this.pendingDeaths.has(n.id)) continue;

      const shareAlivePct = (n.pixels / totalAlivePx) * 100;
      const shareLandPct = (n.pixels / totalLand) * 100;
      const score = this.computePowerScore(n);

      // Tiny collapsed remnants stay on Tier 1 Lightweight AI even when total alive <= threshold
      const isCollapsedRemnant =
        !n.isSuperpower &&
        shareAlivePct < 1.35 &&
        shareLandPct < 0.75 &&
        n.pixels < avgPx * 0.42 &&
        n.troops < topTroops * 0.24;
      if (isCollapsedRemnant) continue;

      const isMajor =
        !!n.isSuperpower ||
        shareAlivePct >= 1.6 ||
        (n.pixels >= Math.max(180, avgPx * 0.48) && score >= topScore * 0.19) ||
        (n.ambitionTier === 'rising' && n.pixels >= Math.max(160, avgPx * 0.34) && score >= topScore * 0.15);

      if (isMajor) {
        this.eligibleMajorPowers.add(n.id);
      }
    }

    this.survivingMajorPowerCount = this.eligibleMajorPowers.size;
    this.aiScheduler.metrics.survivingMajorPowers = this.survivingMajorPowerCount;
    this.aiScheduler.metrics.activeTier2Count = this.tier2ActiveNations.size;
  }

  /**
   * Smooth, staggered Tier 2 activation once survivingMajorPowers <= advancedAIActivationThreshold.
   * Promotes at most 1 major power per interval (first immediately on threshold entry), never interrupting
   * ongoing battles/waves, and cleanly keeps tiny remnants on Tier 1.
   */
  private stepTier2Promotion(): void {
    // Always demote dead or collapsed remnants cleanly
    for (const tid of Array.from(this.tier2ActiveNations)) {
      const nat = this.nations[tid];
      if (!nat || !nat.alive || nat.isPlayer || !this.eligibleMajorPowers.has(tid)) {
        this.tier2ActiveNations.delete(tid);
      }
    }

    // Hysteresis +2 above threshold so temporary border flicker never thrashes Tier 2
    if (this.survivingMajorPowerCount > this.advancedAIActivationThreshold + 2) {
      if (this.tier2ActiveNations.size > 0) {
        this.tier2ActiveNations.clear();
      }
      this.aiScheduler.metrics.activeTier2Count = 0;
      return;
    }

    if (this.survivingMajorPowerCount <= this.advancedAIActivationThreshold) {
      if (this.elapsedSeconds >= this.nextTier2PromotionAt) {
        let bestId = -1;
        let bestScore = -1e9;
        for (const nid of this.eligibleMajorPowers) {
          if (this.tier2ActiveNations.has(nid)) continue;
          const nat = this.nations[nid];
          if (!nat || !nat.alive || nat.isPlayer) continue;
          const sc = this.computePowerScore(nat);
          if (sc > bestScore || (sc === bestScore && (bestId < 0 || nid < bestId))) {
            bestScore = sc;
            bestId = nid;
          }
        }
        if (bestId >= 0) {
          this.tier2ActiveNations.add(bestId);
          this.nextTier2PromotionAt = this.elapsedSeconds + 0.28;
          this.aiScheduler.enqueue(
            bestId,
            AIPriority.STRATEGIC_CHANGE,
            'tier2_promoted',
            this.elapsedSeconds,
            0,
            true
          );
        }
      }
    }

    this.aiScheduler.metrics.activeTier2Count = this.tier2ActiveNations.size;
  }

  private dispatchNationAI(n: Nation, diffMult = this.getAIDiffMult(), knownBuildings?: number): void {
    if (this.tier2ActiveNations.has(n.id)) {
      this.reactSingleAI(n, diffMult, knownBuildings);
    } else {
      this.reactSingleAILightweight(n, diffMult, knownBuildings);
    }
  }

  private stepAI(dt: number): void {
    const diffMult = this.getAIDiffMult();
    this.borderScanTimer -= dt;
    if (this.borderScanTimer <= 0) {
      this.borderScanTimer = 0.65;
      this.refreshBorderAdjacency();
    }

    // Reclassify surviving major powers every 0.45s or immediately when alive count shifts
    this.majorPowerClassifyTimer -= dt;
    let aliveAiCount = 0;
    for (let i = 0; i < this.nations.length; i++) {
      const n = this.nations[i];
      if (n && n.alive && !n.isPlayer && n.pixels > 0 && !this.pendingDeaths.has(n.id)) {
        aliveAiCount++;
      }
    }
    if (this.majorPowerClassifyTimer <= 0 || aliveAiCount !== this.lastClassifiedAliveCount) {
      this.majorPowerClassifyTimer = 0.45;
      this.updateMajorPowerClassification();
    }
    this.stepTier2Promotion();

    // Periodic safety-check polling feeds Tier 3 Priority Scheduler (rare backup to event triggers)
    for (let i = 0; i < this.nations.length; i++) {
      const n = this.nations[i];
      if (!n.alive || n.isPlayer || n.pixels <= 0 || this.pendingDeaths.has(n.id)) continue;
      n.aiTimer -= dt;
      if (n.aiTimer > 0) continue;

      const isT2 = this.tier2ActiveNations.has(n.id);
      const isUnderAtk = this.isNationUnderAttack(n.id);
      const ambitionCadence = n.ambitionTier === 'major' || n.ambitionTier === 'rising' ? 0.8 : 1.0;

      if (isUnderAtk) {
        n.aiTimer = (this.rng.range(isT2 ? 0.10 : 0.12, isT2 ? 0.18 : 0.22) * ambitionCadence) / diffMult;
        this.aiScheduler.enqueue(n.id, AIPriority.CRITICAL_SURVIVAL, 'attack_started', this.elapsedSeconds, 0, false);
      } else {
        const hasWars = this.getActiveWarsWith(n.id).length > 0;
        const lo = hasWars ? (isT2 ? 0.22 : 0.26) : isT2 ? 0.48 : 0.58;
        const hi = hasWars ? (isT2 ? 0.42 : 0.50) : isT2 ? 0.86 : 1.08;
        n.aiTimer = (this.rng.range(lo, hi) * ambitionCadence) / diffMult;
        this.aiScheduler.enqueue(n.id, AIPriority.ORDINARY, 'safety_refresh', this.elapsedSeconds, 0, false);
      }
    }

    // Drain due scheduler jobs within strict per-step budgets (P1 survival always wins, Tier 2 bounded)
    const maxLightweightPerStep = Math.max(8, Math.ceil(aliveAiCount / 4));
    const maxTier2PerStep = this.tier2ActiveNations.size <= 4 ? 2 : 1;

    const dueJobs = this.aiScheduler.drainDueJobs(
      this.elapsedSeconds,
      (nid) => this.tier2ActiveNations.has(nid),
      (nid) => {
        const nat = this.nations[nid];
        return !!nat && nat.alive && !nat.isPlayer && nat.pixels > 0 && !this.pendingDeaths.has(nid);
      },
      maxLightweightPerStep,
      maxTier2PerStep,
      this.drainedJobsScratch
    );

    if (dueJobs.length === 0) return;

    if (this.elapsedSeconds - this.cachedBuildCountAt >= 0.45 || this.cachedBuildCountAt < 0) {
      this.cachedBuildCountAt = this.elapsedSeconds;
      this.cachedBuildCountByOwner.clear();
      for (let bi = 0; bi < this.buildings.length; bi++) {
        const oid = this.buildings[bi].ownerId;
        this.cachedBuildCountByOwner.set(oid, (this.cachedBuildCountByOwner.get(oid) || 0) + 1);
      }
    }

    for (let ji = 0; ji < dueJobs.length; ji++) {
      const nat = this.nations[dueJobs[ji].nationId];
      if (!nat || !nat.alive || nat.isPlayer || nat.pixels <= 0 || this.pendingDeaths.has(nat.id)) continue;
      this.dispatchNationAI(nat, diffMult, this.cachedBuildCountByOwner.get(nat.id) || 0);
    }
  }

  /**
   * Comprehensive, Evolving Nation Troop-to-Land Balance Model:
   * Works like a sharp human player — varies by nation archetype & doctrine,
   * evolves across match phases (Opening Scramble -> Consolidation -> Contested Front -> Endgame),
   * and dynamically adapts to immediate land opportunities & border threats.
   * Big Dogs (US, CA, CN, JP, RU, AU) & Rising Underdogs optimize the 42.2% growth curve best!
   */
  private computeDynamicBalanceStrategy(
    n: Nation,
    decision: ReturnType<DiplomacyEngine['evaluateNationDecision']>,
    activeWars: number[],
    isUnderAtk: boolean,
    bestLocalFreePx: number,
    biggestNearbyFreePx: number
  ): { targetReserveRatio: number; landSendPct: number; allowNavalRush: boolean } {
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;
    const arch = n.balanceArchetype || 'curve_master';
    const doctrine = this.diplomacy.getProfile(n.id).primary;
    const fillRatio = n.troops / Math.max(1, n.troopCap);
    const areaPct = this.getAreaPct(n.id);
    const earlyPhase = this.protectionRemaining > 0 || this.elapsedSeconds < 95;
    const latePhase = this.elapsedSeconds >= 240 || areaPct >= 14;
    const totalLand = Math.max(1, this.map.totalLandPixels);
    const bigFreeThresholdPx = Math.max(900, Math.round(totalLand * 0.012));
    const bigFreeOpportunity = Math.max(bestLocalFreePx, biggestNearbyFreePx) >= bigFreeThresholdPx;

    // 1. Base reserve evolves across phases and varies distinctly per nation archetype + doctrine
    let targetReserve =
      arch === 'rusher'
        ? earlyPhase
          ? 0.20
          : latePhase
          ? 0.30
          : 0.36
        : arch === 'fortress'
        ? earlyPhase
          ? 0.25
          : latePhase
          ? 0.42
          : 0.50
        : arch === 'maritime'
        ? earlyPhase
          ? 0.19
          : latePhase
          ? 0.33
          : 0.38
        : // curve_master (Big Dogs & Rising Underdogs track the 42.2% optimal growth curve!)
        earlyPhase
        ? 0.24
        : latePhase
        ? 0.32
        : 0.42;

    if (doctrine === 'defensive_fortress' || doctrine === 'isolationist') targetReserve += 0.05;
    if (doctrine === 'napoleon' || doctrine === 'revolutionary_expansionist' || doctrine === 'intelligent_aggressor') {
      targetReserve -= 0.04;
    }
    if (this.fantasy) {
      const fDoc = this.fantasy.getDoctrine(n.id);
      targetReserve += (fDoc.defensivePreference - fDoc.aggression) * 0.14;
      if (fDoc.factionId === 'dothraki' || fDoc.factionId === 'white_walkers') {
        targetReserve -= 0.09;
      }
    }

    // 2. Real-time requirement adaptations:
    // - Universal Opening Ambition: when big unclaimed continents/landmasses are nearby, dip reserve lower to snatch land fast!
    if (bigFreeOpportunity && activeWars.length === 0 && !isUnderAtk) {
      targetReserve = Math.min(targetReserve, isAmbitious ? 0.20 : arch === 'fortress' ? 0.25 : 0.22);
    }

    // - Active danger or multi-front war -> drop growth hoarding and fight with core capital reserve (~16-24%)
    if (isUnderAtk || activeWars.length > 0) {
      targetReserve = isAmbitious ? 0.16 : 0.21;
    } else if (decision.threatCount >= 2 && !bigFreeOpportunity) {
      // Surrounded in peacetime: consolidate troops closer to / above optimal peak
      targetReserve = Math.max(targetReserve, isAmbitious ? 0.44 : 0.48);
    }

    // Slight smooth individual drift over time per nation
    const phaseWave = 0.03 * Math.sin(this.elapsedSeconds * 0.05 + n.id * 1.7);
    targetReserve = Math.max(0.14, Math.min(0.62, targetReserve + phaseWave));
    n.targetReserveRatio = targetReserve;

    // 3. Dynamic wave commit sizing (like a real player slicing waves carefully around reserve!)
    const surplus = Math.max(0, fillRatio - targetReserve);
    let landSendPct = 0.24;
    if (isAmbitious) {
      // Big Dogs & Rising Underdogs release larger bursts above 42.2% and smart medium slices below it!
      landSendPct = fillRatio >= 0.56 ? 0.44 : fillRatio >= 0.42 ? 0.34 : bigFreeOpportunity ? 0.32 : 0.24;
      if (surplus > 0.14) landSendPct = Math.max(landSendPct, Math.min(0.50, surplus * 1.25));
    } else {
      landSendPct = fillRatio >= 0.58 ? 0.40 : fillRatio >= 0.42 ? 0.30 : bigFreeOpportunity ? 0.28 : 0.22;
    }

    // Allow amphibious rush when a giant nearby landmass dwarfs local island land (NZ/PNG/ID/JP/SG/UK)!
    const fNavalBias = this.fantasy ? this.fantasy.getDoctrine(n.id).navalPreference : 0.4;
    const allowNavalRush =
      biggestNearbyFreePx >= Math.max(600, Math.round(totalLand * 0.01)) &&
      (bestLocalFreePx === 0 || bestLocalFreePx < biggestNearbyFreePx * (fNavalBias >= 0.72 ? 1.15 : 0.55)) &&
      fillRatio >= (isAmbitious ? 0.22 : fNavalBias >= 0.72 || arch === 'maritime' ? 0.19 : 0.28);

    return { targetReserveRatio: targetReserve, landSendPct, allowNavalRush };
  }

  private reactSingleAI(n: Nation, diffMult = this.getAIDiffMult(), knownBuildings?: number): void {
    if (this.gameplayMode === 'advanced') {
      this.reactSingleAIAdvanced(n, diffMult, knownBuildings);
      return;
    }
    this.reactSingleAIClassic(n, diffMult, knownBuildings);
  }

  private getIncomingHostileTroops(attackerId: number, targetId: number): number {
    let total = 0;
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i];
      if (w.active && w.ownerId === attackerId && w.targetId === targetId) total += w.troops;
    }
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      if (
        b.ownerId === attackerId &&
        !b.isTrade &&
        !b.returningHome &&
        (b.targetOwnerId === targetId || b.destinationOwnerId === targetId)
      ) {
        total += b.troops;
      }
    }
    for (let i = 0; i < this.planes.length; i++) {
      const p = this.planes[i];
      if (p.ownerId === attackerId && !p.shotDown && p.targetOwnerId === targetId) {
        total += p.troops;
      }
    }
    return total;
  }

  private getRecentExpansionRate(nationId: number): number {
    const n = this.nations[nationId];
    if (!n || !n.alive) return 0;
    const dt = Math.max(0, this.elapsedSeconds - (n.lastExpansionTime || 0));
    const recency = dt < 40 ? (1 - dt / 40) * 0.25 : 0;
    const conquest = Math.min(0.2, n.countriesConquered * 0.08);
    return recency + conquest;
  }

  public getAdvancedAISummary(nationId: number) {
    const st = this.advancedAIState?.engine.getNationState(nationId) ?? null;
    if (!st) return null;
    return {
      reserveNeeded: st.reserveNeeded,
      availableForce: st.availableForce,
      topThreatId: st.topThreatId,
      topThreat: st.topThreat,
      immediateThreat: st.immediateThreat,
      longTermRisk: st.longTermRisk,
      topFrontId: st.topFrontId,
      frontCount: st.frontCount,
      topWinProb: st.topWinProb,
      lastUpdatedAt: st.lastUpdatedAt,
    };
  }

  public getAdvancedNationState(nationId: number): NationStrategicState | null {
    return this.advancedAIState?.engine.getNationState(nationId) ?? null;
  }

  public getAdvancedAIStats(): { forecastsRun: number; forecastCacheHits: number; cacheSize: number } | null {
    if (!this.advancedAIState) return null;
    const m = this.advancedAIState.engine.getMetrics();
    return {
      forecastsRun: m.forecastsRun,
      forecastCacheHits: m.forecastCacheHits,
      cacheSize: this.advancedAIState.engine.getCacheSize(),
    };
  }

  public getAdvancedAIMetrics(): AdvancedAIMetrics | null {
    return this.advancedAIState?.engine.getMetrics() ?? null;
  }

  public getPhase5Metrics(): Phase5Metrics | null {
    return this.advancedAIState?.engine.getPhase5Metrics() ?? null;
  }

  /**
   * Advanced Blitz AI entry point (isolated from Classic mutable state).
   * Phase 4: Driven by AdvancedStrategicAI (unified utility engine, persistent objectives
   * with hysteresis, target opportunity scoring, campaign state machine, marginal-value
   * multi-front troop allocation, bounded lookahead, and 14-doctrine integration).
   */
  private reactSingleAIAdvanced(n: Nation, diffMult = this.getAIDiffMult(), knownBuildings?: number): void {
    const adv = this.advancedAIState;
    if (!adv || !n.alive || n.isPlayer || n.pixels <= 0 || this.pendingDeaths.has(n.id)) return;
    this.aiScheduler.metrics.advancedEvals++;
    const { width, height } = this.map;
    const activeWars = this.getActiveWarsWith(n.id);
    const isUnderAtk = this.isNationUnderAttack(n.id);

    const ambitionCadence = n.ambitionTier === 'major' || n.ambitionTier === 'rising' ? 0.72 : 1.0;
    n.aiTimer =
      ((isUnderAtk ? this.rng.range(0.08, 0.16) : activeWars.length > 0 ? this.rng.range(0.18, 0.34) : this.rng.range(0.42, 0.78)) *
        ambitionCadence) /
      diffMult;

    // 1. Collect active wave commitments by target (for reinforcement & marginal allocation)
    let activeDeployedTroops = 0;
    const existingWaveTroopsByTarget = new Map<number, number>();
    for (let wi = 0; wi < this.waves.length; wi++) {
      const w = this.waves[wi];
      if (w.active && w.ownerId === n.id) {
        activeDeployedTroops += w.troops;
        if (w.targetId >= 0) {
          existingWaveTroopsByTarget.set(w.targetId, (existingWaveTroopsByTarget.get(w.targetId) ?? 0) + w.troops);
        }
      }
    }

    // 2. Fast adaptive-stride border scan for free land & tribes
    const borderTargets = new Map<number, [number, number]>();
    let bestFreePx = 0;
    let bestFreePos: [number, number] | null = null;
    const span = Math.max(66, Math.min(Math.max(360, Math.round(width * 0.17)), Math.ceil(Math.sqrt(Math.max(16, n.pixels)) * 2.6)));
    const x0 = Math.max(1, Math.floor(n.x - span));
    const y0 = Math.max(1, Math.floor(n.y - span));
    const x1 = Math.min(width - 2, Math.ceil(n.x + span));
    const y1 = Math.min(height - 2, Math.ceil(n.y + span));
    const step = span > 150 ? 4 : span > 80 ? 3 : 2;

    for (let y = y0; y <= y1; y += step) {
      const row = y * width;
      const bRow = (y >> 5) * this.blkW;
      for (let x = x0; x <= x1; ) {
        if (!this.blockHasOwner(bRow + (x >> 5), n.id)) {
          const nextBlockX = ((x >> 5) + 1) << 5;
          const rem = (nextBlockX - x) % step;
          x = nextBlockX + (rem === 0 ? 0 : step - rem);
          continue;
        }
        const i = row + x;
        if (this.ownerGrid[i] === n.id) {
          for (let k = 0; k < 4; k++) {
            const ni = k === 0 ? i - 1 : k === 1 ? i + 1 : k === 2 ? i - width : i + width;
            const o = this.ownerGrid[ni];
            if (o === n.id || o === OWNER_OCEAN) continue;
            const ax = k === 0 ? x - 1 : k === 1 ? x + 1 : x;
            const ay = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
            if (o === OWNER_FREE || o === OWNER_SCORCHED) {
              const cpx = this.getFreeLandSizeAt(ax, ay);
              if (!bestFreePos || cpx > bestFreePx) {
                bestFreePx = cpx;
                bestFreePos = [ax, ay];
                borderTargets.set(o, bestFreePos);
              }
            } else if (!borderTargets.has(o)) {
              borderTargets.set(o, [ax, ay]);
            }
          }
        }
        x += step;
      }
    }
    const distantBorders = this.borderContacts.get(n.id);
    if (distantBorders) {
      for (const [oid, pos] of distantBorders.entries()) {
        if (!borderTargets.has(oid) && this.nations[oid]?.alive) {
          borderTargets.set(oid, pos);
        }
      }
    }
    const hasFreeBorder = borderTargets.has(OWNER_FREE) || borderTargets.has(OWNER_SCORCHED);

    // 3. Evaluate diplomacy decision trace & run Phase 4 Advanced Strategic AI engine
    const decision = this.diplomacy.evaluateNationDecision(n, this.nations, this.elapsedSeconds);
    const plan = adv.engine.decide(n, {
      elapsedSeconds: this.elapsedSeconds,
      protectionRemaining: this.protectionRemaining,
      worldSeed: this.config.seed,
      totalLandPixels: this.map.totalLandPixels,
      nations: this.nations,
      worldModel: this.worldModel,
      activeWars,
      isUnderAttack: isUnderAtk,
      hasFreeBorder,
      bestFreePx,
      existingWaveTroopsByTarget,
      getProfile: (nid) => this.diplomacy.getProfile(nid),
      getRelationStats: (fromId, toId) => {
        const r = this.diplomacy.getRelation(fromId, toId);
        return { hostility: r.hostility, trust: r.trust, betrayalCount: r.betrayalCount };
      },
      isSameOrAllied: (aId, bId) => this.isSameOrAllied(aId, bId),
      isTruceActive: (aId, bId) => this.diplomacy.isTruceActive(aId, bId, this.elapsedSeconds),
      getOtherWarsCount: (nid, excludeId) => {
        const wars = this.getActiveWarsWith(nid);
        let c = 0;
        for (let i = 0; i < wars.length; i++) if (wars[i] !== excludeId) c++;
        return c;
      },
      getEconomyActionNeeded: (nid) => {
        const nn = this.nations[nid];
        return !!nn && nn.gold >= 90_000 && (knownBuildings ?? nn.buildingCounts['city'] ?? 0) < 6;
      },
      isSuperpowerThreat: (tid) => {
        const t = this.nations[tid];
        return !!t && (!!t.isSuperpower || t.pixels > this.map.totalLandPixels * 0.14);
      },
    });

    // 4. Phase 5 ROI-driven Economy & Infrastructure Investment (throttled ~1.0s unless urgent emergency)
    const st = plan.summary;
    const econDue =
      this.elapsedSeconds - st.lastEconomyEvalAt >= 1.0 ||
      st.lastEconomyEvalAt < 0 ||
      (isUnderAtk && n.troops < n.troopCap * 0.24);
    if (econDue) {
      st.lastEconomyEvalAt = this.elapsedSeconds;
      this.manageAIEconomyAdvanced(n, plan, decision, activeWars, isUnderAtk, knownBuildings);
    }

    // 5. Recall low-value foreign offensive waves when in existential SURVIVAL or collapsing
    const genuinelyCollapsing = n.troops + activeDeployedTroops < n.troopCap * 0.24;
    if (
      (plan.recallLowValueWavesExcept !== null) ||
      (!isUnderAtk && genuinelyCollapsing && (decision.action === 'retreat_consolidate' || decision.action === 'seek_peace_survival'))
    ) {
      const keepId = plan.recallLowValueWavesExcept ?? decision.targetId;
      for (let wi = this.waves.length - 1; wi >= 0; wi--) {
        const w = this.waves[wi];
        if (w.ownerId === n.id && w.targetId >= 0 && w.targetId !== keepId) {
          this.queueReturningTroops(n.id, w.troops);
          this.waveQueues.delete(w.id);
          this.waveLastReinforceTime.delete(w.id);
          this.waves.splice(wi, 1);
        }
      }
      if (!isUnderAtk && genuinelyCollapsing) return;
    }

    if (n.troops < 160) return;

    // 6. Execute marginal-value multi-front orders from AdvancedStrategicAI!
    //    Allows coordinated defense + reinforcement of successful campaigns + secondary fronts.
    if (this.protectionRemaining <= 0 && plan.orders.length > 0) {
      const allowWarNow =
        isUnderAtk ||
        plan.objective === 'SURVIVAL' ||
        plan.objective === 'ELIMINATION_CAMPAIGN' ||
        plan.objective === 'OPPORTUNISTIC_CONQUEST' ||
        plan.objective === 'SUPERPOWER_CONTAINMENT' ||
        plan.objective === 'REGIONAL_EXPANSION' ||
        activeWars.length > 0 ||
        !hasFreeBorder ||
        bestFreePx < 750;
      if (allowWarNow) {
        let launchedAny = false;
        for (let oi = 0; oi < plan.orders.length; oi++) {
          const ord = plan.orders[oi];
          if (n.troops < 180) break;
          if (this.tryAIAttack(n, ord.anchor[0], ord.anchor[1], ord.sendPct, 'land')) {
            launchedAny = true;
          }
        }
        adv.engine.consumeOrders(n.id);
        if (launchedAny) return;
      }
    }

    // 7. Amphibious free-land & strategic canal expansion (keeps islands & maritime powers competitive!)
    const maxNavalRange = Math.max(540, width * 0.56);
    const totalLand = Math.max(1, this.map.totalLandPixels);
    let biggestNearbyFreePx = 0;
    const navalCandidates: Array<{ pt: [number, number]; score: number }> = [];

    for (const cl of this.freeLandClusters.slice(0, 18)) {
      const pts = cl.shorePoints.length > 0 ? cl.shorePoints : [[cl.x, cl.y] as [number, number]];
      let closePt = pts[0];
      let closeD = Math.hypot(closePt[0] - n.x, closePt[1] - n.y);
      for (let pi = 1; pi < pts.length; pi++) {
        const d = Math.hypot(pts[pi][0] - n.x, pts[pi][1] - n.y);
        if (d < closeD) {
          closeD = d;
          closePt = pts[pi];
        }
      }
      if (closeD < 16 || closeD > maxNavalRange) continue;
      if (cl.pixels > biggestNearbyFreePx) biggestNearbyFreePx = cl.pixels;
      const landSharePct = (cl.pixels / totalLand) * 100;
      const sc = landSharePct * 42 + Math.sqrt(cl.pixels) * 0.45 - (closeD / width) * 140;
      navalCandidates.push({ pt: closePt, score: sc });
    }
    for (const lm of this.landmarks) {
      if (lm.ownerId !== -1 || (!lm.isChokepoint && lm.kind !== 'canal')) continue;
      const d = Math.hypot(lm.x - n.x, lm.y - n.y);
      if (d <= maxNavalRange) {
        const sc = 52 * (lm.trafficWeight ?? 2.0) - (d / width) * 120;
        navalCandidates.push({ pt: [lm.x, lm.y], score: sc });
      }
    }
    navalCandidates.sort((a, b) => b.score - a.score);

    const strat = this.computeDynamicBalanceStrategy(n, decision, activeWars, isUnderAtk, bestFreePx, biggestNearbyFreePx);
    const fillRatio = n.troops / Math.max(1, n.troopCap);
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;
    const lastNaval = this.aiNavalTimer.get(n.id) ?? -999;
    const navalCooldown = isAmbitious ? 3.8 : n.balanceArchetype === 'maritime' ? 4.4 : 6.8;
    const needIslandEscape = borderTargets.size === 0 || !hasFreeBorder;

    if (
      !isUnderAtk &&
      activeWars.length === 0 &&
      navalCandidates.length > 0 &&
      this.elapsedSeconds - lastNaval >= navalCooldown &&
      (strat.allowNavalRush || (needIslandEscape && fillRatio >= 0.26))
    ) {
      for (const cand of navalCandidates.slice(0, 4)) {
        const landing = this.findNearestLand(cand.pt[0], cand.pt[1], 14);
        if (!landing) continue;
        const lo = this.ownerGrid[landing[1] * width + landing[0]];
        if (lo === OWNER_FREE || lo === OWNER_SCORCHED) {
          const boatPct = Math.min(0.32, Math.max(0.20, strat.landSendPct * 0.78));
          if (this.launchBoatToward(n, landing[0], landing[1], boatPct)) {
            this.aiNavalTimer.set(n.id, this.elapsedSeconds);
            if (needIslandEscape) return;
            break;
          }
        }
      }
    }

    // 8. Free-land expansion & Tribe clearing balanced dynamically against targetReserveRatio
    if (!isUnderAtk && activeWars.length === 0 && fillRatio < strat.targetReserveRatio) {
      return;
    }

    let bestOwner: number | null = null;
    let bestPos: [number, number] | null = null;
    let bestScore = -1e9;
    const freeLandCapBonus = isAmbitious ? 1.24 : 1.05;

    for (const [o, pos] of borderTargets.entries()) {
      if (o === OWNER_FREE || o === OWNER_SCORCHED) {
        const targetPos = bestFreePos || pos;
        const compPx = bestFreePos ? bestFreePx : this.getFreeLandSizeAt(pos[0], pos[1]);
        let sc = (34 + Math.min(125, ((compPx / totalLand) * 100) * 16 + Math.sqrt(Math.max(1, compPx)) * 0.45)) * freeLandCapBonus;
        for (const lm of this.landmarks) {
          if (lm.ownerId === -1 && (lm.isChokepoint || lm.kind === 'canal')) {
            const d = Math.hypot(lm.x - targetPos[0], lm.y - targetPos[1]);
            if (d < 160) sc += (160 - d) * 0.7 * (lm.trafficWeight ?? 2.0) * 0.5;
          }
        }
        if (sc > bestScore) {
          bestScore = sc;
          bestOwner = o;
          bestPos = targetPos;
        }
      } else if (o <= -10) {
        const tid = decodeTribeId(o);
        const tribe = this.tribes[tid];
        if (tribe && tribe.alive && n.troops * 0.65 > tribe.troops * 0.92) {
          const sc = 42 + ((n.troops * 0.6) / Math.max(100, tribe.troops)) * 8 + (isAmbitious ? 10 : 0);
          if (sc > bestScore) {
            bestScore = sc;
            bestOwner = o;
            bestPos = pos;
          }
        }
      }
    }

    if (bestPos && bestOwner !== null) {
      this.tryAIAttack(n, bestPos[0], bestPos[1], Math.min(0.55, strat.landSendPct), 'land');
      return;
    }

    // 9. Sea-accessible overseas invasion fallback when landlocked (using WorldModel.getAccessibility)
    if (
      !hasFreeBorder &&
      this.protectionRemaining <= 0 &&
      !isUnderAtk &&
      plan.objective !== 'SURVIVAL' &&
      this.elapsedSeconds - lastNaval >= navalCooldown &&
      fillRatio >= 0.44
    ) {
      const warTarget =
        activeWars.length > 0
          ? this.nations[activeWars[0]]
          : plan.campaign
          ? this.nations[plan.campaign.targetId]
          : null;
      const overseasTargets: Array<{ foe: Nation; eta: number }> = [];
      if (
        warTarget &&
        warTarget.alive &&
        !n.allies.includes(warTarget.id) &&
        !this.diplomacy.isTruceActive(n.id, warTarget.id, this.elapsedSeconds)
      ) {
        const acc = this.worldModel.getAccessibility(n.id, warTarget.id);
        if (acc.reachable && acc.mode === 'sea') overseasTargets.push({ foe: warTarget, eta: acc.etaSeconds });
      }
      if (activeWars.length === 0) {
        for (const foe of this.nations) {
          if (!foe.alive || foe.id === n.id || n.allies.includes(foe.id)) continue;
          if (borderTargets.has(foe.id)) continue;
          if (this.diplomacy.isTruceActive(n.id, foe.id, this.elapsedSeconds)) continue;
          if (n.troops >= foe.troops * (isAmbitious ? 1.18 : 1.32)) {
            const d = Math.hypot(foe.x - n.x, foe.y - n.y);
            if (d > maxNavalRange) continue;
            const acc = this.worldModel.getAccessibility(n.id, foe.id);
            if (acc.reachable && acc.mode === 'sea' && acc.etaSeconds < 120) {
              overseasTargets.push({ foe, eta: acc.etaSeconds });
            }
          }
        }
      }
      overseasTargets.sort((a, b) => a.eta - b.eta);
      for (const { foe } of overseasTargets.slice(0, 3)) {
        const bestCoast = this.worldModel.findClosestCoastCell(foe.id, n.x, n.y);
        if (bestCoast && this.tryAIAttack(n, bestCoast[0], bestCoast[1], Math.min(0.38, Math.max(0.24, strat.landSendPct)), 'naval')) {
          this.aiNavalTimer.set(n.id, this.elapsedSeconds);
          return;
        }
      }
    }
  }

  private reactSingleAIClassic(n: Nation, diffMult = this.getAIDiffMult(), knownBuildings?: number): void {
    if (!n.alive || n.isPlayer || n.pixels <= 0 || this.pendingDeaths.has(n.id)) return;
    this.aiScheduler.metrics.classicTier2Evals++;
    const { width, height } = this.map;
    const activeWars = this.getActiveWarsWith(n.id);
    const isUnderAtk = this.isNationUnderAttack(n.id);

    // Ultra-snappy response cadence: attacked nations react almost instantly (< 0.16s), peacetime calmer via Tier 3 events!
    const ambitionCadence = n.ambitionTier === 'major' || n.ambitionTier === 'rising' ? 0.72 : 1.0;
    n.aiTimer =
      ((isUnderAtk ? this.rng.range(0.08, 0.16) : activeWars.length > 0 ? this.rng.range(0.18, 0.34) : this.rng.range(0.42, 0.78)) *
        ambitionCadence) /
      diffMult;

    // 1. Run unified 8-priority Strategic AI Decision Engine (also populates live AI Debug View!)
    const decision = this.diplomacy.evaluateNationDecision(n, this.nations, this.elapsedSeconds);
    const { strikeForce } = decision.allocation;

    // 2. Smart AI Resource & Economy Management:
    //    ROI + ideology-driven construction, upgrades, emergency troops & launch-pad deterrence!
    this.manageAIEconomy(n, decision, activeWars, isUnderAtk, knownBuildings);

    // 3. Only recall foreign offensive waves when genuinely collapsing overall (NOT just because troops are out conquering!)
    let activeDeployedTroops = 0;
    for (let wi = 0; wi < this.waves.length; wi++) {
      const w = this.waves[wi];
      if (w.active && w.ownerId === n.id) activeDeployedTroops += w.troops;
    }
    const genuinelyCollapsing = n.troops + activeDeployedTroops < n.troopCap * 0.24;
    if (!isUnderAtk && genuinelyCollapsing && (decision.action === 'retreat_consolidate' || decision.action === 'seek_peace_survival')) {
      for (let wi = this.waves.length - 1; wi >= 0; wi--) {
        const w = this.waves[wi];
        if (w.ownerId === n.id && w.targetId >= 0 && w.targetId !== decision.targetId) {
          this.queueReturningTroops(n.id, w.troops);
          this.waveQueues.delete(w.id);
          this.waveLastReinforceTime.delete(w.id);
          this.waves.splice(wi, 1);
        }
      }
      return;
    }

    if (n.troops < 160) return;

    // 4. FAST adaptive-stride border scan around this nation's territory
    const borderTargets = new Map<number, [number, number]>();
    let bestFreePx = 0;
    let bestFreePos: [number, number] | null = null;
    const span = Math.max(66, Math.min(Math.max(360, Math.round(width * 0.17)), Math.ceil(Math.sqrt(Math.max(16, n.pixels)) * 2.6)));
    const x0 = Math.max(1, Math.floor(n.x - span));
    const y0 = Math.max(1, Math.floor(n.y - span));
    const x1 = Math.min(width - 2, Math.ceil(n.x + span));
    const y1 = Math.min(height - 2, Math.ceil(n.y + span));
    const step = span > 150 ? 4 : span > 80 ? 3 : 2;

    for (let y = y0; y <= y1; y += step) {
      const row = y * width;
      const bRow = (y >> 5) * this.blkW;
      for (let x = x0; x <= x1; ) {
        if (!this.blockHasOwner(bRow + (x >> 5), n.id)) {
          const nextBlockX = ((x >> 5) + 1) << 5;
          const rem = (nextBlockX - x) % step;
          x = nextBlockX + (rem === 0 ? 0 : step - rem);
          continue;
        }
        const i = row + x;
        if (this.ownerGrid[i] === n.id) {
          for (let k = 0; k < 4; k++) {
            const ni = k === 0 ? i - 1 : k === 1 ? i + 1 : k === 2 ? i - width : i + width;
            const o = this.ownerGrid[ni];
            if (o === n.id || o === OWNER_OCEAN) continue;
            const ax = k === 0 ? x - 1 : k === 1 ? x + 1 : x;
            const ay = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
            if (o === OWNER_FREE || o === OWNER_SCORCHED) {
              const cpx = this.getFreeLandSizeAt(ax, ay);
              if (!bestFreePos || cpx > bestFreePx) {
                bestFreePx = cpx;
                bestFreePos = [ax, ay];
                borderTargets.set(o, bestFreePos);
              }
            } else if (!borderTargets.has(o)) {
              borderTargets.set(o, [ax, ay]);
            }
          }
        }
        x += step;
      }
    }

    // Merge full-map border contacts so huge or multi-region empires NEVER miss distant shared frontiers!
    const distantBorders = this.borderContacts.get(n.id);
    if (distantBorders) {
      for (const [oid, pos] of distantBorders.entries()) {
        if (!borderTargets.has(oid) && this.nations[oid]?.alive) {
          borderTargets.set(oid, pos);
        }
      }
    }

    // Find biggest reachable free landmass near this nation (for land + sea island competition!)
    const maxNavalRange = Math.max(540, width * 0.56);
    const totalLand = Math.max(1, this.map.totalLandPixels);
    let biggestNearbyFreePx = 0;
    const navalCandidates: Array<{ pt: [number, number]; score: number }> = [];

    for (const cl of this.freeLandClusters.slice(0, 18)) {
      // Pick closest verified coastal shorePoint of that landmass (NEVER its inland Outback center!)
      const pts = cl.shorePoints.length > 0 ? cl.shorePoints : [[cl.x, cl.y] as [number, number]];
      let closePt = pts[0];
      let closeD = Math.hypot(closePt[0] - n.x, closePt[1] - n.y);
      for (let pi = 1; pi < pts.length; pi++) {
        const d = Math.hypot(pts[pi][0] - n.x, pts[pi][1] - n.y);
        if (d < closeD) {
          closeD = d;
          closePt = pts[pi];
        }
      }
      if (closeD < 16 || closeD > maxNavalRange) continue;
      if (cl.pixels > biggestNearbyFreePx) biggestNearbyFreePx = cl.pixels;
      const landSharePct = (cl.pixels / totalLand) * 100;
      const sc = landSharePct * 42 + Math.sqrt(cl.pixels) * 0.45 - (closeD / width) * 140;
      navalCandidates.push({ pt: closePt, score: sc });
    }

    for (const lm of this.landmarks) {
      if (lm.ownerId !== -1 || (!lm.isChokepoint && lm.kind !== 'canal')) continue;
      const d = Math.hypot(lm.x - n.x, lm.y - n.y);
      if (d <= maxNavalRange) {
        const sc = 52 * (lm.trafficWeight ?? 2.0) - (d / width) * 120;
        navalCandidates.push({ pt: [lm.x, lm.y], score: sc });
      }
    }

    navalCandidates.sort((a, b) => b.score - a.score);

    const strat = this.computeDynamicBalanceStrategy(
      n,
      decision,
      activeWars,
      isUnderAtk,
      bestFreePx,
      biggestNearbyFreePx
    );
    const fillRatio = n.troops / Math.max(1, n.troopCap);
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;

    // 5. Offensive / Counter-Warfare (Respects garrison/rebuild pauses for WARS ONLY, NEVER blocks free-land/naval grab!)
    const canEngageWar =
      isUnderAtk || (decision.action !== 'post_conquest_garrison' && decision.action !== 'rebuild_army' && strikeForce >= 260);
    const safeSendPct = Math.min(0.68, Math.max(0.2, (isUnderAtk ? n.troops * 0.62 : strikeForce) / Math.max(1, n.troops)));

    if (canEngageWar && borderTargets.size > 0 && this.protectionRemaining <= 0) {
      // 5a. Overwhelming strength or active defense counter-surge: never sit idle while invaded or dominating a weak foe!
      if (activeWars.length > 0) {
        let priorityFoe: Nation | null = null;
        for (const foeId of activeWars) {
          if (!borderTargets.has(foeId) || n.allies.includes(foeId)) continue;
          if (this.diplomacy.isTruceActive(n.id, foeId, this.elapsedSeconds)) continue;
          const foe = this.nations[foeId];
          if (!foe || !foe.alive) continue;
          if (n.troops >= foe.troops * 1.45 || isUnderAtk) {
            if (!priorityFoe || foe.troops < priorityFoe.troops) priorityFoe = foe;
          }
        }
        if (priorityFoe) {
          const pos = borderTargets.get(priorityFoe.id)!;
          const counterPct =
            n.troops >= priorityFoe.troops * 1.6
              ? Math.min(safeSendPct, 0.58)
              : Math.min(safeSendPct, fillRatio > 0.35 ? 0.44 : 0.30);
          this.tryAIAttack(n, pos[0], pos[1], counterPct, 'land');
          return;
        }
      }

      // 5b. Priority direct execution for Strategic AI target (pursuit, stop invasion, coalition resist, opportunity!)
      if (
        decision.targetId !== null &&
        borderTargets.has(decision.targetId) &&
        !n.allies.includes(decision.targetId) &&
        !this.diplomacy.isTruceActive(n.id, decision.targetId, this.elapsedSeconds) &&
        (decision.action === 'pursue_eliminate' ||
          decision.action === 'cripple_consolidate' ||
          decision.action === 'stop_invasion' ||
          decision.action === 'coalition_resist' ||
          decision.action === 'attack_opportunity' ||
          decision.action === 'exploit_distracted')
      ) {
        const targetPos = borderTargets.get(decision.targetId)!;
        const mult =
          decision.action === 'pursue_eliminate'
            ? 0.85
            : decision.action === 'stop_invasion'
            ? 0.72
            : 0.6;
        this.tryAIAttack(n, targetPos[0], targetPos[1], Math.min(safeSendPct, Math.max(0.18, safeSendPct * mult)), 'land');
        return;
      }

      // 5c. Aggressive chokepoint competition: seize rich neighboring canals/straits!
      if (activeWars.length === 0) {
        for (const lm of this.landmarks) {
          if (!lm.isChokepoint && lm.kind !== 'canal') continue;
          if (lm.ownerId < 0 || lm.ownerId === n.id || !borderTargets.has(lm.ownerId)) continue;
          if (n.allies.includes(lm.ownerId) || this.diplomacy.isTruceActive(n.id, lm.ownerId, this.elapsedSeconds)) continue;
          const holder = this.nations[lm.ownerId];
          if (!holder || !holder.alive) continue;
          if (strikeForce >= holder.troops * 1.15 && n.troops >= holder.troops * 1.2) {
            const pos = borderTargets.get(holder.id)!;
            this.tryAIAttack(n, pos[0], pos[1], Math.min(safeSendPct, 0.46), 'land');
            return;
          }
        }
      }

      // 5d. Opportunistic Border Warfare: don't sit idle once free land dries up or when bordering an exposed rival/player!
      const doctrine = decision.doctrine;
      if (activeWars.length < 2 && fillRatio >= (isAmbitious ? 0.36 : 0.44) && strikeForce >= 260) {
        let bestBorderFoe: Nation | null = null;
        let bestBorderScore = 0;
        const hasFreeAdjacent = borderTargets.has(OWNER_FREE) || borderTargets.has(OWNER_SCORCHED);
        const minBorderRatio =
          doctrine === 'naive_peacekeeper'
            ? 1.75
            : doctrine === 'isolationist' || doctrine === 'defensive_fortress'
            ? 1.48
            : isAmbitious
            ? 1.08
            : 1.18;

        for (const [oid] of borderTargets.entries()) {
          if (oid < 0 || n.allies.includes(oid)) continue;
          if (this.diplomacy.isTruceActive(n.id, oid, this.elapsedSeconds)) continue;
          const foe = this.nations[oid];
          if (!foe || !foe.alive) continue;
          const ratio = n.troops / Math.max(80, foe.troops);
          const rel = this.diplomacy.getRelation(n.id, oid);
          const foeWeak = foe.troops < foe.troopCap * 0.32;
          const nearCapStrike = fillRatio >= 0.62 && ratio >= 0.96 && doctrine !== 'naive_peacekeeper';
          const hostileBonus = rel.hostility >= 42 || rel.betrayalCount > 0 ? 0.14 : 0;

          if (ratio + hostileBonus >= minBorderRatio || (foeWeak && ratio >= 0.95) || nearCapStrike) {
            let sc = (ratio - 1.0) * 55 + (foeWeak ? 32 : 0) + (rel.hostility * 0.4);
            if (!hasFreeAdjacent) sc += 25;
            if (foe.isSuperpower || foe.isPlayer) sc += isAmbitious ? 14 : 6;
            if (hasFreeAdjacent && bestFreePx > 900 && ratio < 1.55) sc -= 35;
            if (sc > bestBorderScore) {
              bestBorderScore = sc;
              bestBorderFoe = foe;
            }
          }
        }

        if (bestBorderFoe && bestBorderScore >= 14) {
          const pos = borderTargets.get(bestBorderFoe.id)!;
          const atkPct = Math.min(safeSendPct, Math.max(0.24, strat.landSendPct));
          if (this.tryAIAttack(n, pos[0], pos[1], atkPct, 'land')) return;
        }
      }
    }

    // 6. Smart Amphibious Naval Expedition onto the BIGGEST reachable landmass or strategic canal!
    //    Fires EVEN if our small island still has leftover corners (e.g. PNG, Indonesia, NZ -> Australia)!
    const lastNaval = this.aiNavalTimer.get(n.id) ?? -999;
    const navalCooldown = isAmbitious ? 3.8 : n.balanceArchetype === 'maritime' ? 4.4 : 6.8;
    const needIslandEscape = borderTargets.size === 0 || (!borderTargets.has(OWNER_FREE) && !borderTargets.has(OWNER_SCORCHED));
    if (
      !isUnderAtk &&
      activeWars.length === 0 &&
      navalCandidates.length > 0 &&
      this.elapsedSeconds - lastNaval >= navalCooldown &&
      (strat.allowNavalRush || (needIslandEscape && fillRatio >= 0.26))
    ) {
      for (const cand of navalCandidates.slice(0, 4)) {
        const landing = this.findNearestLand(cand.pt[0], cand.pt[1], 14);
        if (!landing) continue;
        const lo = this.ownerGrid[landing[1] * width + landing[0]];
        if (lo === OWNER_FREE || lo === OWNER_SCORCHED) {
          const boatPct = Math.min(0.32, Math.max(0.20, strat.landSendPct * 0.78));
          if (this.launchBoatToward(n, landing[0], landing[1], boatPct)) {
            this.aiNavalTimer.set(n.id, this.elapsedSeconds);
            if (needIslandEscape) return;
            break;
          }
        }
      }
    }

    // 7. Land-mass acquisition & Tribe clearing balanced dynamically against targetReserveRatio!
    const hasFreeBorder = borderTargets.has(OWNER_FREE) || borderTargets.has(OWNER_SCORCHED);
    if (!isUnderAtk && activeWars.length === 0 && fillRatio < strat.targetReserveRatio) {
      return;
    }

    let bestOwner: number | null = null;
    let bestPos: [number, number] | null = null;
    let bestScore = -1e9;
    const freeLandCapBonus = isAmbitious ? 1.24 : 1.05;

    for (const [o, pos] of borderTargets.entries()) {
      if (o === OWNER_FREE || o === OWNER_SCORCHED) {
        const targetPos = bestFreePos || pos;
        const compPx = bestFreePos ? bestFreePx : this.getFreeLandSizeAt(pos[0], pos[1]);
        // Strongly reward expanding into the LARGEST adjacent free landmass!
        let sc = (34 + Math.min(125, ((compPx / totalLand) * 100) * 16 + Math.sqrt(Math.max(1, compPx)) * 0.45)) * freeLandCapBonus;
        // Huge bonus if an unclaimed strategic canal/strait sits near this border!
        for (const lm of this.landmarks) {
          if (lm.ownerId === -1 && (lm.isChokepoint || lm.kind === 'canal')) {
            const d = Math.hypot(lm.x - targetPos[0], lm.y - targetPos[1]);
            if (d < 160) sc += (160 - d) * 0.7 * (lm.trafficWeight ?? 2.0) * 0.5;
          }
        }
        if (sc > bestScore) {
          bestScore = sc;
          bestOwner = o;
          bestPos = targetPos;
        }
      } else if (o <= -10) {
        const tid = decodeTribeId(o);
        const tribe = this.tribes[tid];
        if (tribe && tribe.alive && n.troops * 0.65 > tribe.troops * 0.92) {
          const sc = 42 + ((n.troops * 0.6) / Math.max(100, tribe.troops)) * 8 + (isAmbitious ? 10 : 0);
          if (sc > bestScore) {
            bestScore = sc;
            bestOwner = o;
            bestPos = pos;
          }
        }
      }
    }

    if (bestPos && bestOwner !== null) {
      this.tryAIAttack(n, bestPos[0], bestPos[1], Math.min(0.55, strat.landSendPct), 'land');
      return;
    }

    // 8. Final fallback naval push across sea onto big free land or reachable coastal rivals once landlocked
    if (
      !hasFreeBorder &&
      this.elapsedSeconds - lastNaval >= navalCooldown &&
      fillRatio >= 0.34
    ) {
      for (const cand of navalCandidates.slice(0, 4)) {
        const landing = this.findNearestLand(cand.pt[0], cand.pt[1], 14);
        if (landing && this.ownerGrid[landing[1] * width + landing[0]] === OWNER_FREE) {
          if (this.launchBoatToward(n, landing[0], landing[1], Math.min(0.30, strat.landSendPct * 0.75))) {
            this.aiNavalTimer.set(n.id, this.elapsedSeconds);
            return;
          }
        }
      }

      // 8b. Post-protection amphibious invasion of overseas rivals (including player) if we can beat them!
      if (
        this.protectionRemaining <= 0 &&
        !isUnderAtk &&
        decision.action !== 'rebuild_army' &&
        decision.doctrine !== 'naive_peacekeeper' &&
        fillRatio >= 0.44
      ) {
        const warTarget =
          activeWars.length > 0
            ? this.nations[activeWars[0]]
            : decision.targetId !== null
            ? this.nations[decision.targetId]
            : null;
        const overseasTargets: Nation[] = [];
        if (warTarget && warTarget.alive && !n.allies.includes(warTarget.id) && !this.diplomacy.isTruceActive(n.id, warTarget.id, this.elapsedSeconds)) {
          overseasTargets.push(warTarget);
        }
        if (activeWars.length === 0) {
          for (const foe of this.nations) {
            if (!foe.alive || foe.id === n.id || n.allies.includes(foe.id)) continue;
            if (borderTargets.has(foe.id)) continue;
            if (this.diplomacy.isTruceActive(n.id, foe.id, this.elapsedSeconds)) continue;
            if (n.troops >= foe.troops * (isAmbitious ? 1.18 : 1.32)) {
              const d = Math.hypot(foe.x - n.x, foe.y - n.y);
              if (d <= maxNavalRange) overseasTargets.push(foe);
            }
          }
        }
        overseasTargets.sort((a, b) => Math.hypot(a.x - n.x, a.y - n.y) - Math.hypot(b.x - n.x, b.y - n.y));
        for (const foe of overseasTargets.slice(0, 3)) {
          // Pick a coastal pixel belonging to foe closest to us using O(|coast|) index
          const bestCoast = this.worldModel?.findClosestCoastCell(foe.id, n.x, n.y) ?? null;
          if (bestCoast && this.tryAIAttack(n, bestCoast[0], bestCoast[1], Math.min(0.38, Math.max(0.24, strat.landSendPct)), 'naval')) {
            this.aiNavalTimer.set(n.id, this.elapsedSeconds);
            return;
          }
        }
      }
    }
  }

  /**
   * Tier 1 Lightweight Behavioural AI execution:
   * Genuine local rule-based decision-making (defend borders, attack weak neighbors, retaliate,
   * finish collapsed neighbors, reserve & free/naval expansion) with ZERO Monte Carlo lookahead,
   * ZERO global WorldModel threat scans, and ZERO full-nation sorting.
   */
  private reactSingleAILightweight(n: Nation, diffMult = this.getAIDiffMult(), knownBuildings?: number): void {
    if (!n.alive || n.isPlayer || n.pixels <= 0 || this.pendingDeaths.has(n.id)) return;
    this.aiScheduler.metrics.lightweightEvals++;

    const { width, height } = this.map;
    const activeWars = this.getActiveWarsWith(n.id);
    const isUnderAtk = this.isNationUnderAttack(n.id);

    const ambitionCadence = n.ambitionTier === 'major' || n.ambitionTier === 'rising' ? 0.78 : 1.0;
    n.aiTimer =
      ((isUnderAtk ? this.rng.range(0.10, 0.18) : activeWars.length > 0 ? this.rng.range(0.22, 0.40) : this.rng.range(0.55, 1.0)) *
        ambitionCadence) /
      diffMult;

    let activeDeployedTroops = 0;
    for (let wi = 0; wi < this.waves.length; wi++) {
      const w = this.waves[wi];
      if (w.active && w.ownerId === n.id) activeDeployedTroops += w.troops;
    }

    // Fast adaptive-stride local border scan using 32x32 bitblock skipping
    const borderNeighbors = this.lwNeighborsScratch;
    borderNeighbors.length = 0;
    const seenNeighborIds = new Set<number>();

    let bestFreePx = 0;
    let bestFreePos: [number, number] | null = null;
    let bestTribeId: number | null = null;
    let bestTribePos: [number, number] | null = null;
    let bestTribeScore = -1e9;
    let hasFreeBorder = false;

    const span = Math.max(60, Math.min(Math.max(320, Math.round(width * 0.15)), Math.ceil(Math.sqrt(Math.max(16, n.pixels)) * 2.4)));
    const x0 = Math.max(1, Math.floor(n.x - span));
    const y0 = Math.max(1, Math.floor(n.y - span));
    const x1 = Math.min(width - 2, Math.ceil(n.x + span));
    const y1 = Math.min(height - 2, Math.ceil(n.y + span));
    const step = span > 150 ? 4 : span > 80 ? 3 : 2;
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;

    for (let y = y0; y <= y1; y += step) {
      const row = y * width;
      const bRow = (y >> 5) * this.blkW;
      for (let x = x0; x <= x1; ) {
        if (!this.blockHasOwner(bRow + (x >> 5), n.id)) {
          const nextBlockX = ((x >> 5) + 1) << 5;
          const rem = (nextBlockX - x) % step;
          x = nextBlockX + (rem === 0 ? 0 : step - rem);
          continue;
        }
        const i = row + x;
        if (this.ownerGrid[i] === n.id) {
          for (let k = 0; k < 4; k++) {
            const ni = k === 0 ? i - 1 : k === 1 ? i + 1 : k === 2 ? i - width : i + width;
            const o = this.ownerGrid[ni];
            if (o === n.id || o === OWNER_OCEAN) continue;
            const ax = k === 0 ? x - 1 : k === 1 ? x + 1 : x;
            const ay = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
            if (o === OWNER_FREE || o === OWNER_SCORCHED) {
              hasFreeBorder = true;
              const cpx = this.getFreeLandSizeAt(ax, ay);
              if (!bestFreePos || cpx > bestFreePx) {
                bestFreePx = cpx;
                bestFreePos = [ax, ay];
              }
            } else if (o <= -10) {
              const tid = decodeTribeId(o);
              const tribe = this.tribes[tid];
              if (tribe && tribe.alive && n.troops * 0.65 > tribe.troops * 0.92) {
                const sc = 42 + ((n.troops * 0.6) / Math.max(100, tribe.troops)) * 8 + (isAmbitious ? 10 : 0);
                if (sc > bestTribeScore) {
                  bestTribeScore = sc;
                  bestTribeId = o;
                  bestTribePos = [ax, ay];
                }
              }
            } else if (o >= 0 && !seenNeighborIds.has(o) && this.nations[o]?.alive) {
              seenNeighborIds.add(o);
              borderNeighbors.push({ id: o, anchorX: ax, anchorY: ay });
            }
          }
        }
        x += step;
      }
    }

    const distantBorders = this.borderContacts.get(n.id);
    if (distantBorders) {
      for (const [oid, pos] of distantBorders.entries()) {
        if (!seenNeighborIds.has(oid) && oid >= 0 && this.nations[oid]?.alive) {
          seenNeighborIds.add(oid);
          borderNeighbors.push({ id: oid, anchorX: pos[0], anchorY: pos[1] });
        }
      }
    }

    // Cheap nearby free-land island/coastal check (only runs in peacetime when useful)
    let biggestNearbyFreePx = 0;
    let bestNavalTarget: [number, number] | null = null;
    const totalLand = Math.max(1, this.map.totalLandPixels);
    const maxNavalRange = Math.max(540, width * 0.56);
    const lastNaval = this.aiNavalTimer.get(n.id) ?? -999;
    const navalCooldown = isAmbitious ? 4.0 : n.balanceArchetype === 'maritime' ? 4.6 : 7.0;
    const navalReady = !isUnderAtk && activeWars.length === 0 && this.elapsedSeconds - lastNaval >= navalCooldown;

    if (navalReady && (!hasFreeBorder || bestFreePx < Math.max(900, Math.round(totalLand * 0.012)))) {
      let bestNavalScore = -1e9;
      const clusterLim = Math.min(14, this.freeLandClusters.length);
      for (let ci = 0; ci < clusterLim; ci++) {
        const cl = this.freeLandClusters[ci];
        const pts = cl.shorePoints.length > 0 ? cl.shorePoints : [[cl.x, cl.y] as [number, number]];
        let closePt = pts[0];
        let closeD = Math.hypot(closePt[0] - n.x, closePt[1] - n.y);
        for (let pi = 1; pi < pts.length; pi++) {
          const d = Math.hypot(pts[pi][0] - n.x, pts[pi][1] - n.y);
          if (d < closeD) {
            closeD = d;
            closePt = pts[pi];
          }
        }
        if (closeD < 16 || closeD > maxNavalRange) continue;
        if (cl.pixels > biggestNearbyFreePx) biggestNearbyFreePx = cl.pixels;
        const sc = ((cl.pixels / totalLand) * 100) * 42 + Math.sqrt(cl.pixels) * 0.45 - (closeD / width) * 140;
        if (sc > bestNavalScore) {
          bestNavalScore = sc;
          bestNavalTarget = closePt;
        }
      }
    }

    const fillRatio = n.troops / Math.max(1, n.troopCap);
    const fDoc = this.fantasy ? this.fantasy.getDoctrine(n.id) : null;
    const fNavalBias = fDoc ? fDoc.navalPreference : 0.4;
    const allowNavalRush =
      navalReady &&
      bestNavalTarget !== null &&
      biggestNearbyFreePx >= Math.max(600, Math.round(totalLand * 0.01)) &&
      (bestFreePx === 0 || bestFreePx < biggestNearbyFreePx * (fNavalBias >= 0.72 ? 1.15 : 0.55)) &&
      fillRatio >= (isAmbitious ? 0.22 : fNavalBias >= 0.72 || n.balanceArchetype === 'maritime' ? 0.19 : 0.28);
    const needIslandEscape = navalReady && bestNavalTarget !== null && (borderNeighbors.length === 0 || !hasFreeBorder);

    const doctrine = this.diplomacy.getProfile(n.id).primary;
    const plan: LightweightPlanDecision = this.lightweightAI.evaluate(n, {
      elapsedSeconds: this.elapsedSeconds,
      protectionRemaining: this.protectionRemaining,
      totalLandPixels: totalLand,
      nations: this.nations,
      activeWars,
      isUnderAttack: isUnderAtk,
      activeDeployedTroops,
      borderNeighbors,
      hasFreeBorder,
      bestFreePx,
      bestFreePos,
      biggestNearbyFreePx,
      bestTribeId,
      bestTribePos,
      bestTribeScore,
      canNavalRush: allowNavalRush,
      needIslandEscape,
      doctrine,
      fantasyAggressionBias: fDoc ? (fDoc.aggression - fDoc.defensivePreference) * 0.12 : 0,
      fantasyNavalBias: fNavalBias,
      getIncomingFrom: (atkId) => this.getIncomingHostileTroops(atkId, n.id),
      getHostility: (otherId) => this.diplomacy.getRelation(n.id, otherId).hostility,
      getActiveWarsCount: (nid) => this.getActiveWarsWith(nid).length,
      isSameOrAllied: (aId, bId) => this.isSameOrAllied(aId, bId),
      isTruceActive: (aId, bId) => this.diplomacy.isTruceActive(aId, bId, this.elapsedSeconds),
      getChokepointHolderBonus: (nid) => {
        for (let li = 0; li < this.landmarks.length; li++) {
          const lm = this.landmarks[li];
          if (lm.ownerId === nid && (lm.isChokepoint || lm.kind === 'canal')) return true;
        }
        return false;
      },
    });

    n.targetReserveRatio = plan.reserveRatio;

    // Lightweight Economy (throttled ~1.3s unless emergency under attack)
    const mem = this.lightweightAI.getMemory(n.id);
    const econDue =
      !mem ||
      this.elapsedSeconds - mem.lastEconAt >= 1.3 ||
      (isUnderAtk && n.troops < n.troopCap * 0.24);
    if (econDue) {
      if (mem) mem.lastEconAt = this.elapsedSeconds;
      this.manageAIEconomyLightweight(n, plan, activeWars, isUnderAtk, knownBuildings);
    }

    // Populate AI Debug Drawer trace cleanly (throttled unless plan changed)
    const existingTrace = this.diplomacy.getDecisionTrace(n.id);
    if (
      !existingTrace ||
      existingTrace.action !== plan.action ||
      existingTrace.targetId !== plan.targetId ||
      this.elapsedSeconds - existingTrace.timestamp >= 0.75
    ) {
      const homeReserve = Math.floor(n.troops * plan.reserveRatio);
      const borderGuard = Math.floor(n.troops * (isUnderAtk ? 0.35 : 0.20));
      const strikeForce = Math.max(0, Math.floor(n.troops) - homeReserve - borderGuard);
      const tNation = plan.targetId !== null && plan.targetId >= 0 ? this.nations[plan.targetId] : null;
      this.diplomacy.setDecisionTrace(n.id, {
        nationId: n.id,
        nationName: n.name,
        doctrine,
        priorityLevel:
          plan.kind === 'defend' || plan.recallOtherWars
            ? 1
            : plan.kind === 'eliminate'
            ? 2
            : plan.kind === 'retaliate'
            ? 3
            : plan.kind === 'attack_neighbor'
            ? 5
            : plan.kind === 'expand_free' || plan.kind === 'naval_expand'
            ? 6
            : 7,
        action: plan.action,
        score: plan.kind === 'defend' ? 95 : plan.kind === 'eliminate' ? 88 : 65,
        reason: `[Tier 1] ${plan.reason}`,
        targetId: plan.targetId,
        targetName: tNation?.name ?? null,
        allocation: {
          total: Math.floor(n.troops),
          homeReserve,
          borderGuard,
          strikeForce,
        },
        frontCount: Math.max(activeWars.length, borderNeighbors.length),
        situation:
          plan.recallOtherWars
            ? 'near_elimination'
            : activeWars.length >= 3
            ? 'multi_front_3plus'
            : activeWars.length === 2
            ? 'two_fronts'
            : 'normal',
        threatCount: borderNeighbors.length,
        timestamp: this.elapsedSeconds,
      });
    }

    if (plan.recallOtherWars) {
      for (let wi = this.waves.length - 1; wi >= 0; wi--) {
        const w = this.waves[wi];
        if (w.ownerId === n.id && w.targetId >= 0 && w.targetId !== plan.targetId) {
          this.queueReturningTroops(n.id, w.troops);
          this.waveQueues.delete(w.id);
          this.waveLastReinforceTime.delete(w.id);
          this.waves.splice(wi, 1);
        }
      }
      if (!isUnderAtk) return;
    }

    if (n.troops < 160) return;

    if (plan.kind === 'naval_expand' && bestNavalTarget) {
      const landing = this.findNearestLand(bestNavalTarget[0], bestNavalTarget[1], 14);
      if (landing) {
        const lo = this.ownerGrid[landing[1] * width + landing[0]];
        if (lo === OWNER_FREE || lo === OWNER_SCORCHED) {
          if (this.launchBoatToward(n, landing[0], landing[1], Math.min(0.32, Math.max(0.20, plan.sendPct)))) {
            this.aiNavalTimer.set(n.id, this.elapsedSeconds);
            return;
          }
        }
      }
    }

    if (plan.anchor && plan.sendPct > 0) {
      if (this.tryAIAttack(n, plan.anchor[0], plan.anchor[1], plan.sendPct, 'land')) {
        return;
      }
    }

    // Simple landlocked overseas target fallback (zero Dijkstra — just Euclidean nearest coastal enemy)
    if (
      !hasFreeBorder &&
      this.protectionRemaining <= 0 &&
      !isUnderAtk &&
      this.elapsedSeconds - lastNaval >= navalCooldown &&
      fillRatio >= 0.45 &&
      doctrine !== 'naive_peacekeeper'
    ) {
      let bestFoe: Nation | null = null;
      let bestDist = 1e9;
      if (activeWars.length > 0) {
        const wf = this.nations[activeWars[0]];
        if (wf && wf.alive && !this.isSameOrAllied(n.id, wf.id) && !this.diplomacy.isTruceActive(n.id, wf.id, this.elapsedSeconds)) {
          bestFoe = wf;
        }
      } else {
        for (let fi = 0; fi < this.nations.length; fi++) {
          const foe = this.nations[fi];
          if (!foe || !foe.alive || foe.id === n.id || this.isSameOrAllied(n.id, foe.id)) continue;
          if (seenNeighborIds.has(foe.id) || this.diplomacy.isTruceActive(n.id, foe.id, this.elapsedSeconds)) continue;
          if (n.troops >= foe.troops * (isAmbitious ? 1.22 : 1.38)) {
            const d = Math.hypot(foe.x - n.x, foe.y - n.y);
            if (d <= maxNavalRange && d < bestDist) {
              bestDist = d;
              bestFoe = foe;
            }
          }
        }
      }
      if (bestFoe) {
        const coast = this.worldModel?.findClosestCoastCell(bestFoe.id, n.x, n.y) ?? [Math.round(bestFoe.x), Math.round(bestFoe.y)];
        if (this.tryAIAttack(n, coast[0], coast[1], Math.min(0.35, Math.max(0.24, plan.sendPct)), 'naval')) {
          this.aiNavalTimer.set(n.id, this.elapsedSeconds);
        }
      }
    }
  }

  /**
   * Lightweight Tier 1 Economy: emergency troop recall/surge + direct low-allocation building upgrades & placement.
   */
  private manageAIEconomyLightweight(
    n: Nation,
    plan: LightweightPlanDecision,
    activeWars: number[],
    isUnderAtk: boolean,
    knownBuildings?: number
  ): void {
    const needsDefense = isUnderAtk || plan.kind === 'defend' || plan.recallOtherWars;

    const lastReinf = this.aiLastReinforceTime.get(n.id) ?? -999;
    const reinfCost = this.economyTuning.emergencyBaseCost;
    if (
      isUnderAtk &&
      n.troops < n.troopCap * 0.24 &&
      n.gold >= reinfCost * 1.8 &&
      (this.returningTroops.get(n.id) || 0) <= 0 &&
      this.elapsedSeconds - lastReinf >= Math.max(20, this.economyTuning.emergencyBaseCooldownSec * 2)
    ) {
      n.gold -= reinfCost;
      const frac = Math.max(0.05, Math.min(0.6, this.economyTuning.emergencyTroopsPct / 100));
      const add = Math.max(3000, Math.round(n.troopCap * frac));
      this.queueReturningTroops(n.id, add);
      this.aiLastReinforceTime.set(n.id, this.elapsedSeconds);
      return;
    }

    // Quick upgrade of an owned structure if clearly affordable
    if (n.gold >= 160_000 && (knownBuildings === undefined || knownBuildings > 0)) {
      for (let bi = 0; bi < this.buildings.length; bi++) {
        const b = this.buildings[bi];
        if (b.ownerId !== n.id || b.level >= this.getBuildingMaxLevel(b.type)) continue;
        if (b.type === 'launchpad' && b.level === 3 && !n.isSuperpower) continue;
        const cost = this.getUpgradeCost(b, n);
        if (n.gold >= cost + 35_000) {
          this.upgradeBuilding(b, n);
          return;
        }
      }
    }

    let myCount = knownBuildings ?? 0;
    if (knownBuildings === undefined) {
      for (const k in n.buildingCounts) myCount += n.buildingCounts[k] || 0;
    }
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;
    const maxBuildings = Math.min(isAmbitious ? 22 : 16, (isAmbitious ? 5 : 4) + Math.floor(n.pixels / 340));
    if (myCount >= maxBuildings || n.gold < 75_000) return;

    const cities = n.buildingCounts['city'] || 0;
    const factories = n.buildingCounts['factory'] || 0;
    const ports = n.buildingCounts['port'] || 0;
    const fillRatio = n.troops / Math.max(1, n.troopCap);

    let chosenSlot: BuildingSlotId | null = null;
    if (needsDefense && n.gold >= this.getActionCost('bunker', n) + 8_000) {
      chosenSlot = 'bunker';
    } else if (factories < 3 && n.gold >= this.getActionCost('factory', n) + 12_000) {
      chosenSlot = 'factory';
    } else if ((fillRatio > 0.58 || cities < 2) && n.gold >= this.getActionCost('city', n) + 12_000) {
      chosenSlot = 'city';
    } else if (ports < 2 && n.gold >= this.getActionCost('port', n) + 12_000) {
      chosenSlot = 'port';
    } else if (this.gameplayMode !== 'classic' && activeWars.length > 0 && n.gold >= this.getActionCost('barracks', n) + 12_000) {
      chosenSlot = 'barracks';
    } else if (n.gold >= this.getActionCost('factory', n) + 25_000) {
      chosenSlot = 'factory';
    }

    if (chosenSlot) {
      const spot = this.getOptimalBuildSpot(n, chosenSlot);
      if (spot) this.placeBuildingOrWeapon(n, chosenSlot, spot[0], spot[1]);
    }
  }

  /**
   * Intelligent AI resource spending so nations stay competitive with the player:
   * - Buys emergency +20% troop reinforcements when under attack / low in war.
   * - Upgrades existing buildings to Lv 2/3 before cluttering the map with new ones.
   * - Builds bunkers/barracks/cities in wartime; cities/factories/ports in peacetime.
   * - Launches precision missiles when rich during active wars.
   */
  private manageAIEconomy(
    n: Nation,
    decision: ReturnType<DiplomacyEngine['evaluateNationDecision']>,
    activeWars: number[],
    isUnderAtk: boolean,
    knownBuildings?: number,
    economyPriority?: 'economy' | 'defense' | 'offense' | 'balanced'
  ): void {
    const needsDefense =
      economyPriority === 'defense' ||
      isUnderAtk ||
      decision.action === 'reinforce_border' ||
      decision.action === 'post_conquest_garrison' ||
      decision.action === 'retreat_consolidate' ||
      decision.action === 'hold_and_contain';

    // 1. Emergency troop mobilization ONLY when genuinely critical in active invasion,
    //    deployed smoothly into returningTroops so AI never pops an instant 1-frame refill!
    const lastReinf = this.aiLastReinforceTime.get(n.id) ?? -999;
    const reinfCost = this.economyTuning.emergencyBaseCost;
    if (
      isUnderAtk &&
      n.troops < n.troopCap * 0.24 &&
      n.gold >= reinfCost * 1.8 &&
      (this.returningTroops.get(n.id) || 0) <= 0 &&
      this.elapsedSeconds - lastReinf >= Math.max(20, this.economyTuning.emergencyBaseCooldownSec * 2)
    ) {
      n.gold -= reinfCost;
      const frac = Math.max(0.05, Math.min(0.6, this.economyTuning.emergencyTroopsPct / 100));
      const add = Math.max(3000, Math.round(n.troopCap * frac));
      this.queueReturningTroops(n.id, add);
      this.aiLastReinforceTime.set(n.id, this.elapsedSeconds);
      return;
    }

    // 2. Threatening Launch Pad counter-reaction:
    //    Powerful nations detect any rival Launch Pad whose range reaches their territory and strike to destroy it!
    const lastMissile = this.aiLastMissileTime.get(n.id) ?? -999;
    const isPowerful = n.isSuperpower || n.ambitionTier === 'major' || n.ambitionTier === 'rising';
    if (this.protectionRemaining <= 0 && isPowerful && this.elapsedSeconds - lastMissile >= 20) {
      const threateningPad = this.buildings.find(
        (b) =>
          b.type === 'launchpad' &&
          b.ownerId !== n.id &&
          !n.allies.includes(b.ownerId) &&
          Math.hypot(b.x - n.x, b.y - n.y) <= this.getLaunchPadRange(b.level) + 25
      );
      if (threateningPad) {
        const mCost = this.getActionCost('missile', n);
        if (n.gold >= mCost * 1.15 && this.getPadForTarget(n.id, threateningPad.x, threateningPad.y, 'missile')) {
          if (this.placeBuildingOrWeapon(n, 'missile', threateningPad.x, threateningPad.y)) {
            this.aiLastMissileTime.set(n.id, this.elapsedSeconds);
            this.addNews(`${n.name} struck a threatening Launch Pad!`, 'danger', threateningPad.x, threateningPad.y);
            return;
          }
        }
      }
    }

    // 2b. Tactical missile strike when rich and locked in a real war (requires owned Launch Pad in range!)
    if (
      this.protectionRemaining <= 0 &&
      activeWars.length > 0 &&
      decision.targetId !== null &&
      decision.targetId >= 0 &&
      this.elapsedSeconds - lastMissile >= 22
    ) {
      const target = this.nations[decision.targetId];
      const mCost = this.getActionCost('missile', n);
      if (target && target.alive && n.gold >= mCost * 1.35) {
        // Prioritize rival Launch Pads, Cities, Factories, or Bunkers inside Launch Pad range
        const tBldg = this.buildings.find(
          (b) =>
            b.ownerId === target.id &&
            (b.type === 'launchpad' || b.type === 'city' || b.type === 'factory' || b.type === 'bunker') &&
            !!this.getPadForTarget(n.id, b.x, b.y, 'missile')
        );
        if (tBldg && this.placeBuildingOrWeapon(n, 'missile', tBldg.x, tBldg.y)) {
          this.aiLastMissileTime.set(n.id, this.elapsedSeconds);
          return;
        }
      }
    }

    // 3. Upgrade existing buildings (including Launch Pad SRBM->MRBM->IRBM->ICBM & SAM cooldown Lv 2/3!)
    const ownBuildings = this.buildings.filter((b) => b.ownerId === n.id && b.level < this.getBuildingMaxLevel(b.type));
    if (ownBuildings.length > 0) {
      const prefOrder: BuildingSlotId[] = needsDefense
        ? this.gameplayMode === 'classic'
          ? ['sam', 'bunker', 'city', 'factory', 'port', 'launchpad']
          : ['sam', 'bunker', 'city', 'barracks', 'factory', 'port', 'launchpad']
        : this.gameplayMode === 'classic'
        ? ['city', 'factory', 'port', 'launchpad', 'sam', 'bunker']
        : ['city', 'factory', 'port', 'launchpad', 'sam', 'barracks', 'bunker'];
      for (const slot of prefOrder) {
        const cand = ownBuildings.find((b) => b.type === slot);
        if (!cand) continue;
        if (slot === 'launchpad' && cand.level === 3 && !n.isSuperpower) continue;
        const cost = this.getUpgradeCost(cand, n);
        if (n.gold >= cost + 35_000) {
          this.upgradeBuilding(cand, n);
          return;
        }
      }
    }

    // 4. Smart ROI + Ideology-Driven Infrastructure Investment:
    //    - Big dogs (major/superpowers) & underdogs (rising) use the sharpest ROI scoring!
    //    - ~28% of nations follow their real strategic doctrine ideology when investing gold!
    const myCount = knownBuildings ?? this.buildings.filter((b) => b.ownerId === n.id).length;
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;
    const maxBuildings = Math.min(isAmbitious ? 26 : 19, (isAmbitious ? 6 : 4) + Math.floor(n.pixels / (isAmbitious ? 290 : 360)));
    if (myCount >= maxBuildings) return;

    const cities = n.buildingCounts['city'] || 0;
    const factories = n.buildingCounts['factory'] || 0;
    const bunkers = n.buildingCounts['bunker'] || 0;
    const ports = n.buildingCounts['port'] || 0;
    const barracks = n.buildingCounts['barracks'] || 0;
    const launchpads = n.buildingCounts['launchpad'] || 0;
    const sams = n.buildingCounts['sam'] || 0;
    const airports = n.buildingCounts['airport'] || 0;

    const doctrine = this.diplomacy.getProfile(n.id).primary;
    const ideologyDriven = (n.id * 7 + (this.config.seed % 11)) % 10 < 3;
    const fillRatio = n.troops / Math.max(1, n.troopCap);
    const candidates: Array<{ slot: BuildingSlotId; score: number }> = [];

    const scoreSlot = (slot: BuildingSlotId, baseScore: number, bufferGold = 12_000) => {
      const cost = this.getActionCost(slot, n);
      if (n.gold < cost + bufferGold) return;
      let sc = baseScore;

      // Sharpness multiplier for Big Dogs & Rising Underdogs (payback + safety + optimal troop curve!)
      if (isAmbitious) {
        sc *= 1.18;
        if (slot === 'factory' && n.goldRate < 22_000) sc += 18;
        if (slot === 'city' && fillRatio > 0.55) sc += 20;
        if (slot === 'barracks' && fillRatio < 0.45) sc += 16;
        if (slot === 'launchpad' && n.gold > cost * 1.15 && launchpads < 2) sc += 24;
        if (slot === 'sam' && cities + factories >= 4 && sams < 2) sc += 26;
      }

      // Ideology-specific build focus for ~28% of nations!
      if (ideologyDriven) {
        if (doctrine === 'defensive_fortress' || doctrine === 'isolationist') {
          if (slot === 'bunker' || slot === 'sam') sc += 32;
          if (slot === 'city') sc += 12;
        } else if (doctrine === 'intelligent_aggressor' || doctrine === 'napoleon' || doctrine === 'revolutionary_expansionist') {
          if (slot === 'barracks' || slot === 'launchpad' || slot === 'airport') sc += 30;
          if (slot === 'city') sc += 14;
        } else if (doctrine === 'intelligent_peacekeeper' || doctrine === 'naive_peacekeeper') {
          if (slot === 'factory' || slot === 'port') sc += 30;
        } else if (doctrine === 'hegemonic_superpower') {
          if (slot === 'launchpad' || slot === 'sam' || slot === 'airport') sc += 28;
        }
      }

      candidates.push({ slot, score: sc });
    };

    scoreSlot('city', 56 + (fillRatio > 0.62 ? 26 : 0) + Math.max(0, 3 - cities) * 14);
    scoreSlot('factory', 58 + Math.max(0, 4 - factories) * 13 + (this.protectionRemaining > 0 ? 18 : 0));
    scoreSlot('port', 50 + Math.max(0, 2 - ports) * 18 + (this.protectionRemaining > 0 ? 12 : 0));
    if (this.gameplayMode !== 'classic') {
      scoreSlot('barracks', 40 + (needsDefense ? 20 : 0) + (fillRatio < 0.42 ? 18 : 0) + Math.max(0, 2 - barracks) * 10);
    }
    scoreSlot('bunker', 22 + (needsDefense ? 48 : 0) + Math.max(0, 3 - bunkers) * 6, 6_000);
    if (isAmbitious || myCount >= 6) {
      scoreSlot('airport', 28 + (airports === 0 ? 16 : -10), 40_000);
      scoreSlot('launchpad', launchpads < (n.isSuperpower ? 2 : 1) ? 72 : -20, 350_000);
      scoreSlot('sam', sams < (n.isSuperpower ? 2 : 1) ? 76 : -20, 500_000);
    }

    candidates.sort((a, b) => b.score - a.score);
    for (const c of candidates.slice(0, 3)) {
      const spot = this.getOptimalBuildSpot(n, c.slot);
      if (spot && this.placeBuildingOrWeapon(n, c.slot, spot[0], spot[1])) break;
    }
  }

  /**
   * Phase 5 Advanced Economic ROI Planner (isolated to Advanced Blitz).
   * Evaluates real payback time, troop-cap headroom, recruitment recovery,
   * threat-driven fortification, and deliberate emergency cash reserve retention.
   */
  private manageAIEconomyAdvanced(
    n: Nation,
    plan: ReturnType<AdvancedStrategicAI['decide']>,
    decision: ReturnType<DiplomacyEngine['evaluateNationDecision']>,
    activeWars: number[],
    isUnderAtk: boolean,
    knownBuildings?: number
  ): void {
    const adv = this.advancedAIState;
    if (!adv) return;
    const p5 = adv.engine.phase5Metrics;
    const mods = getDoctrineModifiers(this.diplomacy.getProfile(n.id));
    const isAmbitious = n.ambitionTier === 'major' || n.ambitionTier === 'rising' || !!n.isSuperpower;
    const maxBuildings = Math.min(isAmbitious ? 26 : 19, (isAmbitious ? 6 : 4) + Math.floor(n.pixels / (isAmbitious ? 290 : 360)));

    // 1. Keep missile launchpad counter-strike / tactical strike deterrence intact
    const lastMissile = this.aiLastMissileTime.get(n.id) ?? -999;
    if (this.protectionRemaining <= 0 && activeWars.length > 0 && this.elapsedSeconds - lastMissile >= 22) {
      const targetId = plan.campaign?.targetId ?? decision.targetId;
      const target = targetId !== null && targetId >= 0 ? this.nations[targetId] : null;
      const mCost = this.getActionCost('missile', n);
      if (target && target.alive && n.gold >= mCost * 1.45) {
        const tBldg = this.buildings.find(
          (b) =>
            b.ownerId === target.id &&
            (b.type === 'launchpad' || b.type === 'city' || b.type === 'factory' || b.type === 'bunker') &&
            !!this.getPadForTarget(n.id, b.x, b.y, 'missile')
        );
        if (tBldg && this.placeBuildingOrWeapon(n, 'missile', tBldg.x, tBldg.y)) {
          this.aiLastMissileTime.set(n.id, this.elapsedSeconds);
          p5.econMissilesFired++;
          return;
        }
      }
    }

    // 2. Collect own buildings once for ROI comparison across builds & upgrades
    const ownBuildings: PlacedBuilding[] = [];
    if (knownBuildings === undefined || knownBuildings > 0) {
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (b.ownerId === n.id) ownBuildings.push(b);
      }
    }

    const lastReinf = this.aiLastReinforceTime.get(n.id) ?? -999;
    const action = evaluateEconomicIntelligence(
      {
        nation: n,
        objective: plan.objective,
        economyPriority: plan.economyPriority,
        isUnderAttack: isUnderAtk,
        activeWarsCount: activeWars.length,
        protectionRemaining: this.protectionRemaining,
        threats: plan.summary.cachedThreats,
        mods,
        ownBuildings,
        maxBuildings,
        canAffordEmergency: (this.returningTroops.get(n.id) || 0) <= 0,
        lastReinforceAgo: this.elapsedSeconds - lastReinf,
        lastMissileAgo: this.elapsedSeconds - lastMissile,
        getActionCost: (slot) => this.getActionCost(slot, n),
        getUpgradeCost: (b) => this.getUpgradeCost(b, n),
        getBuildingMaxLevel: (slot) => this.getBuildingMaxLevel(slot),
        goldCoalitionMult: this.getEconomicCoalitionBonus(n.id),
      },
      p5
    );

    if (action.kind === 'emergency_troops') {
      const reinfCost = this.economyTuning.emergencyBaseCost;
      n.gold -= reinfCost;
      const frac = Math.max(0.05, Math.min(0.6, this.economyTuning.emergencyTroopsPct / 100));
      const add = Math.max(3000, Math.round(n.troopCap * frac));
      this.queueReturningTroops(n.id, add);
      this.aiLastReinforceTime.set(n.id, this.elapsedSeconds);
      p5.econEmergencyMobilized++;
      return;
    }

    if (action.kind === 'save_reserve') {
      p5.econSavedReserve++;
      return;
    }

    if (action.kind === 'upgrade' && action.buildingId !== undefined) {
      const b = ownBuildings.find((x) => x.id === action.buildingId);
      if (b && this.upgradeBuilding(b, n)) {
        p5.econUpgrades++;
        if (b.type === 'bunker') p5.econBunkersThreatDriven++;
        if (Number.isFinite(action.paybackSec) && action.paybackSec > 0) {
          p5.avgChosenPaybackSec =
            (p5.avgChosenPaybackSec * p5.econPaybackSamples + action.paybackSec) /
            (p5.econPaybackSamples + 1);
          p5.econPaybackSamples++;
        }
      }
      return;
    }

    if (action.kind === 'build' && action.slot) {
      const spot = this.getOptimalBuildSpot(n, action.slot);
      if (spot && this.placeBuildingOrWeapon(n, action.slot, spot[0], spot[1])) {
        p5.econBuilds++;
        if (action.slot === 'bunker') p5.econBunkersThreatDriven++;
        if (Number.isFinite(action.paybackSec) && action.paybackSec > 0) {
          p5.avgChosenPaybackSec =
            (p5.avgChosenPaybackSec * p5.econPaybackSamples + action.paybackSec) /
            (p5.econPaybackSamples + 1);
          p5.econPaybackSamples++;
        }
      }
    }
  }

  public continueAsSpectator(): void {
    const player = this.getPlayer();
    this.winnerId = null;
    this.winReason = null;
    this.stage = 'PLAYING';
    this.config.matchDurationMinutes = null;
    this.config.goalAreaPercent = 100;
    this.activeBuildSlot = null;
    if (!player || !player.alive) {
      this.isSpectating = true;
      this.autoExpand = false;
    }
    this.uiNotify?.();
  }

  private checkVictory(): void {
    const alive = this.nations.filter((n) => n.alive);
    const goal = this.config.goalAreaPercent;
    for (const n of alive) {
      if (this.getAreaPct(n.id) >= goal) {
        this.winnerId = n.id;
        this.winReason = `${n.name} reached ${goal}% of the land!`;
        this.stage = 'GAME_OVER';
        if (n.isPlayer) soundEngine.playVictory();
        else soundEngine.playDefeat();
        return;
      }
    }
    const player = this.getPlayer();
    if (player && !player.alive && !this.isSpectating) {
      const top = [...alive].sort((a, b) => b.pixels - a.pixels)[0];
      this.winnerId = top?.id ?? -1;
      this.winReason = `${player.name} was eliminated from the map.`;
      this.stage = 'GAME_OVER';
      soundEngine.playDefeat();
      return;
    }
    if (this.isSpectating && alive.length <= 1 && alive[0]) {
      const top = alive[0];
      this.winnerId = top.id;
      this.winReason = `${top.name} is the last empire standing (${this.getAreaPct(top.id).toFixed(1)}%).`;
      this.stage = 'GAME_OVER';
      soundEngine.playDefeat();
      return;
    }
    if (this.config.matchDurationMinutes !== null && this.elapsedSeconds >= this.config.matchDurationMinutes * 60) {
      const top = [...alive].sort((a, b) => b.pixels - a.pixels)[0];
      if (!top) return;
      this.winnerId = top.id;
      this.winReason = `Time up! ${top.name} holds the most land (${this.getAreaPct(top.id).toFixed(1)}%).`;
      this.stage = 'GAME_OVER';
      if (top.isPlayer) soundEngine.playVictory();
      else soundEngine.playDefeat();
    }
  }

  public getAdvantageChoices(): typeof ADVANTAGE_POOL {
    const player = this.getPlayer();
    const unowned = ADVANTAGE_POOL.filter((a) => !player.advantages.includes(a.id));
    return unowned.slice(0, 3);
  }

  public getTimeRemainingSeconds(): number | null {
    if (this.config.matchDurationMinutes === null) return null;
    return Math.max(0, this.config.matchDurationMinutes * 60 - this.elapsedSeconds);
  }

  // ═══ FANTASY MODE ISOLATED HELPERS ═══
  private spawnFantasyNations(): void {
    const fCfg = this.config.fantasyConfig;
    if (!fCfg) return;
    const { width, height } = this.map;
    const scenario = FANTASY_SCENARIO_BY_ID[fCfg.scenarioId];
    const pool = getPlayableFantasyFactions(fCfg.mapId);
    const playerDef =
      pool.find((f) => f.id === fCfg.playerFactionId) ||
      FANTASY_FACTION_BY_ID[fCfg.playerFactionId] ||
      pool[0];
    if (!playerDef) return;

    const maxCount = Math.max(8, Math.min(pool.length, fCfg.activeFactionLimit || 36));
    const ordered = [
      playerDef,
      ...pool.filter((f) => f.id !== playerDef.id).sort((a, b) => Number(!!b.isMajor) - Number(!!a.isMajor)),
    ].slice(0, maxCount);

    // Tiny stronghold dots (~1% of previous footprint) so Dragonstone and island seats feel naturally minuscule
    const baseStrongholdR =
      this.config.worldSize === 'compact'
        ? 3
        : this.config.worldSize === 'standard'
        ? 4
        : this.config.worldSize === 'large'
        ? 4
        : 5;

    ordered.forEach((def, idx) => {
      const isPlayer = idx === 0;
      const norm = fCfg.mapId === 'westeros' ? (def.westerosPos ?? def.knownWorldPos) : def.knownWorldPos;
      const rawX = Math.max(6, Math.min(width - 7, Math.round(norm[0] * width)));
      const rawY = Math.max(6, Math.min(height - 7, Math.round(norm[1] * height)));
      const land = this.findNearestLand(rawX, rawY, Math.max(48, Math.round(width * 0.045))) || [
        Math.floor(width / 2),
        Math.floor(height / 2),
      ];
      const isDominantStart = isPlayer && !!scenario?.playerDominancePreset;
      const baseArchetype: NonNullable<Nation['balanceArchetype']> =
        def.id === 'greyjoy' || def.id === 'braavos' || def.id === 'redwyne' || def.id === 'stepstones'
          ? 'maritime'
          : def.id === 'arryn' || def.id === 'martell' || def.id === 'nights_watch'
          ? 'fortress'
          : def.id === 'dothraki' || def.id === 'free_folk'
          ? 'rusher'
          : 'curve_master';

      const nation: Nation = {
        id: idx,
        code: def.code,
        name: def.name,
        color: def.color,
        colorRgb: hexToRgb(def.color),
        flag: def.flag,
        isPlayer,
        alive: true,
        x: land[0],
        y: land[1],
        sumX: 0,
        sumY: 0,
        pixels: 0,
        troops: Math.round((isDominantStart ? 48_000 : def.isMajor ? 6_500 : 4_800) * def.startingTroopsMult),
        troopCap: isDominantStart ? 185_000 : 18_000,
        gold: Math.round((isDominantStart ? 950_000 : 185_000) * def.startingGoldMult),
        goldRate: 1400,
        troopRate: 340,
        allies: [],
        tradingWith: [],
        embargoed: [],
        buildingCounts: {},
        advantages: [],
        pendingAdvantageChoices: 0,
        attackBonus: def.bonusAttack,
        growthBonus: def.bonusGrowth,
        tradeBonus: def.bonusTrade,
        defenseBonus: def.bonusDefense,
        discountMult: def.bonusDiscount,
        tribesConquered: 0,
        countriesConquered: 0,
        aiTimer: this.rng.range(0.04, 0.2),
        personality: def.isMajor ? 'aggressive' : 'balanced',
        nextMilestonePct: 0.4,
        hasPlacedStart: true,
        lastExpansionTime: 0,
        ambitionTier: def.isMajor ? 'major' : 'normal',
        isSuperpower: isDominantStart,
        powerScore: 0,
        risingSurgeRemaining: 0,
        tradeBlockedTargets: [],
        tradeRerouteLandmarkId: null,
        balanceArchetype: baseArchetype,
        targetReserveRatio: 0.28,
      };
      this.nations.push(nation);
      this.fantasyFactionIdByNationId.set(idx, def.id);
      const r = isDominantStart
        ? Math.max(14, Math.round(baseStrongholdR * 4.5))
        : def.isMajor
        ? baseStrongholdR + 1
        : baseStrongholdR;
      this.paintBlob(land[0], land[1], r, idx, nation, 'free_only');
      this.recomputeNationRates(nation);
    });
    this.playerId = 0;
  }

  /** Spawns lore-accurate regional neutral clans, mountain tribes, minor houses, plus frontier freeholds. */
  private spawnFantasyNeutralClans(): void {
    const fCfg = this.config.fantasyConfig;
    if (!fCfg) return;
    const { width, height, terrain } = this.map;
    const zones = FANTASY_NEUTRAL_CLAN_ZONES.filter((z) => z.mapId === fCfg.mapId);
    if (zones.length === 0) return;

    const countScale =
      this.config.worldSize === 'compact'
        ? 0.78
        : this.config.worldSize === 'standard'
        ? 1.0
        : this.config.worldSize === 'large'
        ? 1.18
        : 1.32;

    const baseR =
      this.config.worldSize === 'compact'
        ? 3
        : this.config.worldSize === 'standard'
        ? 4
        : this.config.worldSize === 'large'
        ? 4
        : 5;

    // Keep neutral clans nicely separated from major house seats and each other
    const nationClearance = Math.max(16, Math.round(Math.min(width, height) * 0.022));
    const nationClearance2 = nationClearance * nationClearance;
    const clanSpacing = Math.max(14, Math.round(Math.min(width, height) * 0.019));
    const clanSpacing2 = clanSpacing * clanSpacing;

    const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    let nextTribeId = this.tribes.length;

    for (const zone of zones) {
      const [x0n, y0n, x1n, y1n] = zone.bounds;
      const x0 = Math.max(8, Math.floor(x0n * width));
      const x1 = Math.min(width - 9, Math.ceil(x1n * width));
      const y0 = Math.max(8, Math.floor(y0n * height));
      const y1 = Math.min(height - 9, Math.ceil(y1n * height));
      if (x1 <= x0 + 6 || y1 <= y0 + 6) continue;

      const labelList: string[] = [];
      const namedCount = Math.max(1, Math.min(zone.names.length, Math.round(zone.names.length * Math.min(1, countScale))));
      for (let i = 0; i < namedCount; i++) labelList.push(zone.names[i]);

      const extraCount =
        zone.extraPrefix && zone.extraPrefix.length > 0 && zone.targetExtra
          ? Math.max(0, Math.round(zone.targetExtra * countScale))
          : 0;
      for (let i = 0; i < extraCount; i++) {
        const prefix = zone.extraPrefix![i % zone.extraPrefix!.length];
        const suffix = romans[Math.floor(i / zone.extraPrefix!.length) % romans.length];
        labelList.push(`${prefix} ${suffix}`);
      }

      for (const name of labelList) {
        let placed = false;
        for (let attempt = 0; attempt < 42; attempt++) {
          const x = this.rng.int(x0, x1);
          const y = this.rng.int(y0, y1);
          const idx = y * width + x;
          const t = terrain[idx];
          if (t === 0 || this.ownerGrid[idx] !== OWNER_FREE) continue;
          if (zone.terrains && zone.terrains.length > 0 && attempt < 24 && !zone.terrains.includes(t)) continue;

          let blocked = false;
          for (let ni = 0; ni < this.nations.length; ni++) {
            const n = this.nations[ni];
            const dx = n.x - x;
            const dy = n.y - y;
            if (dx * dx + dy * dy < nationClearance2) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;

          for (let ti = 0; ti < this.tribes.length; ti++) {
            const tr = this.tribes[ti];
            const dx = tr.x - x;
            const dy = tr.y - y;
            if (dx * dx + dy * dy < clanSpacing2) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;

          const radius = baseR + (attempt % 5 === 0 ? 1 : 0);
          const tribe: Tribe = {
            id: nextTribeId++,
            name,
            color: this.rng.pick(zone.palette),
            x,
            y,
            troops: this.rng.int(zone.troopRange[0], zone.troopRange[1]),
            alive: true,
            radius,
          };
          this.tribes.push(tribe);
          this.paintBlob(x, y, radius, tribeOwnerCode(tribe.id), undefined, 'free_only');
          placed = true;
          break;
        }
        if (!placed) continue;
      }
    }
  }

  public spawnWhiteWalkerNation(): number {
    const existing = this.nations.find((n) => this.fantasy?.getHouseState(n.id)?.factionId === 'white_walkers');
    if (existing) {
      existing.alive = true;
      existing.troops = Math.max(existing.troops, 65_000);
      return existing.id;
    }
    const { width, height } = this.map;
    const def = FANTASY_FACTION_BY_ID['white_walkers'];
    const mapId = this.config.fantasyConfig?.mapId ?? 'westeros';
    const norm = mapId === 'westeros' ? [0.49, 0.19] : [0.15, 0.16];
    const land = this.findNearestLand(Math.round(norm[0] * width), Math.round(norm[1] * height), 60) || [
      Math.floor(width * norm[0]),
      Math.floor(height * norm[1]),
    ];
    const id = this.nations.length;
    const ww: Nation = {
      id,
      code: 'WW',
      name: def?.name ?? 'The White Walkers',
      color: def?.color ?? '#38BDF8',
      colorRgb: hexToRgb(def?.color ?? '#38BDF8'),
      flag: def?.flag ?? { type: 'circle', colors: ['#0B172A', '#38BDF8'], accent: '#E0F2FE' },
      isPlayer: false,
      alive: true,
      x: land[0],
      y: land[1],
      sumX: 0,
      sumY: 0,
      pixels: 0,
      troops: 75_000,
      troopCap: 320_000,
      gold: 500_000,
      goldRate: 5000,
      troopRate: 2200,
      allies: [],
      tradingWith: [],
      embargoed: [],
      buildingCounts: {},
      advantages: [],
      pendingAdvantageChoices: 0,
      attackBonus: 1.32,
      growthBonus: 1.4,
      tradeBonus: 0.4,
      defenseBonus: 1.25,
      discountMult: 1.0,
      tribesConquered: 0,
      countriesConquered: 0,
      aiTimer: 0.12,
      personality: 'aggressive',
      nextMilestonePct: 0.5,
      hasPlacedStart: true,
      lastExpansionTime: this.elapsedSeconds,
      ambitionTier: 'major',
      isSuperpower: true,
      powerScore: 100,
      risingSurgeRemaining: 0,
      tradeBlockedTargets: [],
      tradeRerouteLandmarkId: null,
      balanceArchetype: 'rusher',
      targetReserveRatio: 0.16,
    };
    this.nations.push(ww);
    this.fantasyFactionIdByNationId.set(id, 'white_walkers');
    this.diplomacy.initNations(this.nations);
    this.paintBlob(land[0], land[1], Math.round(Math.min(width, height) * 0.08), id, ww, 'all', undefined, id);
    if (this.fantasy) {
      this.fantasy.factionIdToNationId.set('white_walkers', id);
      this.fantasy.houses.set(id, {
        factionId: 'white_walkers',
        nationId: id,
        prestige: 900,
        prestigeTier: 'Respected',
        achievements: ['Shattered the Wall'],
        majorVictories: 0,
        majorDefeats: 0,
        betrayalsCommitted: 0,
        liegeId: null,
        vassalIds: [],
        loyalty: 100,
        autonomy: 100,
        isIronThroneHolder: false,
        hasIronThroneClaim: false,
        regionalClaims: [],
        isExtinct: false,
        dynastyHeirName: 'Night King',
        primaryUnit: 'heavy_infantry',
        secondaryUnit: 'light_cavalry',
        unitCounts: { heavy_infantry: 75000 },
        siegeEngines: {},
        shipCounts: {},
        resources: { gold: 0, food: 0, iron: 0, timber: 0, stone: 0, rare_metals: 0, valyrian_steel: 0, dragonglass: 0 },
        supplyEfficiency: 1,
        unsuppliedPenalty: 0,
        winterPrep: 1,
        dragonEggCount: 0,
        dragonEggProgress: 0,
        dragonglassArmed: false,
        marriages: [],
      });
    }
    this.recomputeNationRates(ww);
    this.dirtyFull = true;
    this.labelsDirty = true;
    return id;
  }

  public damageNationAt(
    targetNationId: number,
    x: number,
    y: number,
    radius: number,
    troopDmg: number,
    attackerId: number
  ): void {
    const target = targetNationId >= 0 ? this.nations[targetNationId] : undefined;
    if (target && target.alive) {
      target.troops = Math.max(0, target.troops - troopDmg);
      // Softly scorch immediate blast ring
      const { width, height } = this.map;
      const r2 = radius * radius * 0.45;
      const x0 = Math.max(0, Math.floor(x - radius));
      const y0 = Math.max(0, Math.floor(y - radius));
      const x1 = Math.min(width - 1, Math.ceil(x + radius));
      const y1 = Math.min(height - 1, Math.ceil(y + radius));
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const dx = px - x;
          const dy = py - y;
          if (dx * dx + dy * dy <= r2) {
            const idx = py * width + px;
            if (this.ownerGrid[idx] === targetNationId) {
              this.setOwner(idx, OWNER_SCORCHED, attackerId);
              this.scorchTimer[idx] = 8.0;
              this.scorchedCells.push(idx);
            }
          }
        }
      }
      // setOwner already updated dirtyPixels + localized dirty chunk bounds!
      this.labelsDirty = true;
    } else {
      // Damage any hostile nations inside blast radius
      const { width, height } = this.map;
      const cx = Math.max(0, Math.min(width - 1, Math.floor(x)));
      const cy = Math.max(0, Math.min(height - 1, Math.floor(y)));
      const oid = this.ownerGrid[cy * width + cx];
      if (oid >= 0 && oid !== attackerId && this.nations[oid]?.alive) {
        this.damageNationAt(oid, x, y, radius, troopDmg, attackerId);
      }
    }
  }

  public createFantasySnapshot(label: string): FantasySaveSnapshot | null {
    if (!this.fantasy || !this.config.fantasyConfig) return null;
    const fData = this.fantasy.serializeState();
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      label,
      config: { ...this.config.fantasyConfig, expansionControls: { ...this.expansionControls }, expansionDesign: this.expansionDesign },
      blitzConfig: { ...this.config, expansionControls: { ...this.expansionControls }, expansionDesign: this.expansionDesign },
      elapsedSeconds: this.elapsedSeconds,
      protectionRemaining: this.protectionRemaining,
      stage: this.stage,
      playerId: this.playerId,
      winnerId: this.winnerId,
      winReason: this.winReason,
      ownerGridRle: encodeOwnerGridRle(this.ownerGrid),
      gridWidth: this.map.width,
      gridHeight: this.map.height,
      nations: this.nations.map((n) => ({ ...n })),
      buildings: this.buildings.map((b) => ({ ...b })),
      landmarks: this.landmarks.map((l) => ({ ...l })),
      ...fData,
    };
  }

  public loadFantasySnapshot(snapshot: FantasySaveSnapshot): boolean {
    if (!this.fantasy) return false;
    if (snapshot.gridWidth !== this.map.width || snapshot.gridHeight !== this.map.height) return false;
    const decoded = decodeOwnerGridRle(snapshot.ownerGridRle, this.ownerGrid.length);
    this.ownerGrid.set(decoded);
    this.elapsedSeconds = snapshot.elapsedSeconds;
    this.protectionRemaining = snapshot.protectionRemaining;
    this.stage = (snapshot.stage as GameStage) || 'PLAYING';
    this.playerId = snapshot.playerId;
    this.winnerId = snapshot.winnerId;
    this.winReason = snapshot.winReason;
    this.nations = (snapshot.nations as Nation[]).map((n) => ({ ...n }));
    this.buildings = (snapshot.buildings as PlacedBuilding[]).map((b) => ({ ...b }));
    this.buildingAtCell.clear();
    for (const b of this.buildings) {
      this.buildingAtCell.set(Math.floor(b.y) * this.map.width + Math.floor(b.x), b);
    }
    this.landmarks = (snapshot.landmarks as Landmark[]).map((l) => ({ ...l }));
    this.waves = [];
    this.waveQueues.clear();
    this.waveLastReinforceTime.clear();
    this.fantasy.restoreState({
      houses: snapshot.houses,
      holdings: snapshot.holdings,
      sieges: snapshot.sieges,
      dragons: snapshot.dragons,
      treasury: snapshot.treasury,
      marriages: snapshot.marriages,
      smugglingRoutes: snapshot.smugglingRoutes,
      season: snapshot.season,
      seasonProgress: snapshot.seasonProgress,
      winterThreat: snapshot.winterThreat,
      chronicle: snapshot.chronicle,
      campaignObjectivesDone: snapshot.campaignObjectivesDone,
    });
    this.rebuildBlockMasks();
    this.dirtyFull = true;
    this.mapRevision++;
    this.labelsDirty = true;
    this.initLandmassTracking();
    this.recomputeAllLabelAnchors();
    this.recomputeFreeLandComponents();
    this.aiScheduler.reset();
    this.tier2ActiveNations.clear();
    this.lastLossAlertPx.clear();
    this.updateMajorPowerClassification();
    this.stepTier2Promotion();
    this.uiNotify?.();
    return true;
  }
}
