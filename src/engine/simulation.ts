import { ERAS, formatYear, getBuildingById, getEraIndex, getTechById, getUnitById } from '../data/eras';
import type {
  BattleEffect,
  ChronicleEvent,
  EraId,
  GameSnapshot,
  MatchConfig,
  MovingArmy,
  Nation,
  Province,
  SeasonType,
  WeatherType,
  WorldMapData,
} from '../types/game';
import { getDifficultyProfile, stepAINation } from './ai';
import { generateWorld, recomputeNationStats } from './mapGenerator';
import { SeededRNG } from './rng';
import { soundEngine } from './sound';

const SEASONS: SeasonType[] = ['Spring', 'Summer', 'Autumn', 'Winter'];

export class GameSimulation {
  public config: MatchConfig;
  public mapData: WorldMapData;
  public provinces: Province[];
  public nations: Record<string, Nation>;
  public armies: MovingArmy[] = [];
  public effects: BattleEffect[] = [];
  public chronicle: ChronicleEvent[] = [];
  public elapsedSeconds = 0;
  public gameYear = 2026;
  public gameMonth = 1;
  public season: SeasonType = 'Spring';
  public worldWeather: WeatherType = 'clear';
  public winnerId: string | null = null;
  public winReason: string | null = null;
  public playerAttackPercent = 0.6;
  public dirtyProvinceIds: Set<number> = new Set();
  public dirtyFullMap = true;

  private rng: SeededRNG;
  private econAccumulator = 0;
  private aiAccumulator = 0;
  private eventAccumulator = 0;
  private weatherAccumulator = 0;
  private nextEventId = 1;
  private nextArmyId = 1;
  private nextEffectId = 1;
  private onDirtyUI?: () => void;

  constructor(config: MatchConfig, onDirtyUI?: () => void) {
    this.config = { ...config };
    this.onDirtyUI = onDirtyUI;
    this.rng = new SeededRNG(config.seed + 7919);

    const generated = generateWorld(this.config);
    this.mapData = generated.mapData;
    this.provinces = generated.provinces;
    this.nations = generated.nations;

    this.gameYear = ERAS[config.startingEra].startYear;
    this.gameMonth = 1;
    this.addEvent(
      'system',
      `Campaign launched in the ${ERAS[config.startingEra].name} (${config.mapRegion.toUpperCase()} · ${this.provinces.length} provinces).`
    );
  }

  public getPlayerNation(): Nation | null {
    if (this.config.playerCountryId === 'SPECTATOR') return null;
    return this.nations[this.config.playerCountryId] || null;
  }

  public getDateLabel(): string {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const m = months[(Math.max(1, Math.min(12, Math.floor(this.gameMonth))) - 1)];
    return `${m} ${formatYear(this.gameYear)}`;
  }

  public getTimeRemainingSeconds(): number | null {
    if (this.config.matchDurationMinutes === null) return null;
    return Math.max(0, this.config.matchDurationMinutes * 60 - this.elapsedSeconds);
  }

  public addEvent(
    category: ChronicleEvent['category'],
    title: string,
    nationId?: string,
    provinceId?: number
  ): void {
    this.chronicle.unshift({
      id: this.nextEventId++,
      timeSeconds: this.elapsedSeconds,
      dateLabel: this.getDateLabel(),
      category,
      title,
      nationId,
      provinceId,
    });
    if (this.chronicle.length > 90) this.chronicle.pop();
  }

  private addEffect(
    x: number,
    y: number,
    type: BattleEffect['type'],
    color: string,
    duration = 1.2,
    label?: string
  ): void {
    this.effects.push({
      id: this.nextEffectId++,
      x,
      y,
      type,
      color,
      age: 0,
      duration,
      label,
    });
    if (this.effects.length > 140) this.effects.shift();
  }

  /** Advance simulation by dt simulated seconds (independent of FPS) */
  public step(dt: number): void {
    if (this.winnerId) return;

    this.elapsedSeconds += dt;

    // Advance historical calendar smoothly based on era
    const monthsPerSec =
      this.config.startingEra === 'ancient' ? 1.4 : this.config.startingEra === 'industrial' ? 0.65 : 0.35;
    this.gameMonth += dt * monthsPerSec;
    while (this.gameMonth >= 13) {
      this.gameMonth -= 12;
      this.gameYear += this.gameYear === -1 ? 2 : 1;
    }
    this.season = SEASONS[Math.floor(((this.gameMonth - 1) / 3) % 4)];

    // Update effects & transient province visual flags
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].age += dt;
      if (this.effects[i].age >= this.effects[i].duration) {
        this.effects.splice(i, 1);
      }
    }
    for (const p of this.provinces) {
      if (p.battleTimer > 0) {
        p.battleTimer = Math.max(0, p.battleTimer - dt);
        if (p.battleTimer === 0) p.inBattle = false;
      }
      if (p.captureFlash > 0) {
        p.captureFlash = Math.max(0, p.captureFlash - dt * 1.4);
      }
      if (p.occupationTimer > 0) {
        p.occupationTimer = Math.max(0, p.occupationTimer - dt);
      }
    }

    // Advance moving armies
    for (let i = this.armies.length - 1; i >= 0; i--) {
      const a = this.armies[i];
      a.progress += a.speed * dt;
      if (a.progress >= 1) {
        this.resolveArrival(a);
        this.armies.splice(i, 1);
      }
    }

    // Economy & population tick (every 1.0s simulated)
    this.econAccumulator += dt;
    if (this.econAccumulator >= 1.0) {
      const tick = this.econAccumulator;
      this.econAccumulator = 0;
      this.stepEconomyAndGrowth(tick);
      recomputeNationStats(this.provinces, this.nations);
      this.checkVictoryConditions();
      this.onDirtyUI?.();
    }

    // AI tick (every 0.5s simulated)
    this.aiAccumulator += dt;
    if (this.aiAccumulator >= 0.5) {
      this.aiAccumulator = 0;
      this.stepAllAI();
    }

    // Weather shifts (every 28s)
    this.weatherAccumulator += dt;
    if (this.weatherAccumulator >= 28) {
      this.weatherAccumulator = 0;
      this.stepWeather();
    }

    // Dynamic world events (every 34s)
    this.eventAccumulator += dt;
    if (this.eventAccumulator >= 34 && this.config.naturalDisasters) {
      this.eventAccumulator = 0;
      this.triggerRandomWorldEvent();
    }
  }

  private getTechBonus(nation: Nation, key: keyof NonNullable<ReturnType<typeof getTechById>>['effects']): number {
    let total = 0;
    for (const tId of nation.unlockedTechs) {
      const t = getTechById(tId);
      const val = t?.effects[key];
      if (typeof val === 'number') total += val;
    }
    return total;
  }

  private getActiveDoctrine(nation: Nation) {
    const eraCfg = ERAS[nation.era];
    return eraCfg.doctrines.find((d) => d.id === nation.activeDoctrineId) || eraCfg.doctrines[0];
  }

  private stepEconomyAndGrowth(dt: number): void {
    const govMods = (g: Nation['government']) => {
      switch (g) {
        case 'republic':
          return { eco: 1.12, stab: 1.12, mil: 0.96 };
        case 'monarchy':
          return { eco: 1.02, stab: 1.06, mil: 1.04 };
        case 'autocracy':
          return { eco: 0.98, stab: 0.9, mil: 1.18 };
        case 'federation':
          return { eco: 1.15, stab: 1.05, mil: 1.0 };
        case 'technocracy':
          return { eco: 1.08, stab: 0.98, mil: 1.06 };
      }
    };

    const player = this.getPlayerNation();

    for (const nation of Object.values(this.nations)) {
      if (!nation.alive) continue;

      // Adaptive difficulty scaling
      if (this.config.difficulty === 'adaptive' && player && !nation.isPlayer) {
        const diff = (player.totalLandPixels - nation.totalLandPixels) / Math.max(1, this.mapData.totalLandPixels);
        nation.adaptiveSkillBoost = Math.max(0, Math.min(1, 0.35 + diff * 2.5));
      }

      const aiMult = nation.isPlayer ? 1.0 : getDifficultyProfile(this.config.difficulty, nation.adaptiveSkillBoost).resourceMult;
      const gMod = govMods(nation.government);
      const doctrine = this.getActiveDoctrine(nation);
      const ecoTech = 1 + this.getTechBonus(nation, 'economyBonus');
      const foodTech = 1 + this.getTechBonus(nation, 'foodBonus');
      const ironTech = 1 + this.getTechBonus(nation, 'ironBonus');
      const oilTech = 1 + this.getTechBonus(nation, 'oilBonus');
      const resTech = 1 + this.getTechBonus(nation, 'researchBonus');
      const supplyTech = this.getTechBonus(nation, 'supplyBonus') * 100;

      let moneyIn = 0;
      let foodIn = 0;
      let ironIn = 0;
      let oilIn = 0;
      let researchIn = 0;
      let upkeep = 0;
      let stabilityTarget = 78;

      const eraBaseRecruit = nation.era === 'modern' ? 1.25 : nation.era === 'industrial' ? 0.95 : 0.72;

      for (const p of this.provinces) {
        if (p.ownerId !== nation.id) continue;

        // Loyalty & occupation progression
        const loyalBonus = Object.entries(p.buildings).reduce((sum, [bId, lvl]) => {
          return sum + (getBuildingById(bId)?.effects.loyalty || 0) * lvl;
        }, 0);
        const targetLoyalty = Math.min(100, Math.max(30, 88 - nation.taxRate * 28 + loyalBonus));
        const loyalRecover = (p.occupationTimer > 0 ? 0.5 : 1.8) * dt * (1 / doctrine.loyaltyDrainMult);
        p.loyalty += Math.sign(targetLoyalty - p.loyalty) * Math.min(Math.abs(targetLoyalty - p.loyalty), loyalRecover);

        // Supply calculation (capital/roads/ports/railways boost supply)
        const supplyBuild = Object.entries(p.buildings).reduce((sum, [bId, lvl]) => {
          return sum + (getBuildingById(bId)?.effects.supply || 0) * lvl;
        }, 0);
        const isCap = p.id === nation.capitalProvinceId;
        p.supply = Math.min(100, Math.max(32, (isCap ? 100 : 62) + (p.isCoastal ? 12 : 0) + supplyBuild + supplyTech));

        const loyalMult = 0.55 + (p.loyalty / 100) * 0.45;
        const popScale = Math.min(12, Math.max(0.5, p.population / 15_000_000));
        const weatherAgri = p.weather === 'drought' ? 0.65 : p.weather === 'rain' ? 1.1 : p.weather === 'snow' ? 0.78 : 1.0;

        // Base provincial yields
        let pMoney = (3.4 + popScale * 2.1 + p.resources.gold * 3.8 + (p.landmark === 'capital' ? 7 : 0) + (p.landmark === 'canal' ? 6 : 0) + (p.landmark === 'industrial_hub' ? 5 : 0) + (p.landmark === 'port' ? 3 : 0)) * (0.6 + nation.taxRate * 1.45);
        let pFood = (2.1 + p.resources.fertility * 3.4) * weatherAgri;
        let pIron = 0.9 + p.resources.iron * 2.6 + (p.landmark === 'mountain_pass' ? 0.8 : 0);
        let pOil = nation.era === 'ancient' ? 0 : 0.65 + p.resources.oil * 2.8 + (p.landmark === 'oil_field' ? 4.2 : 0);
        let pResearch = 0.55 + (p.landmark === 'capital' ? 2.4 : 0) + (p.landmark === 'historic_site' ? 1.8 : 0);
        let pRecruit = eraBaseRecruit + popScale * 0.28 + (p.landmark === 'capital' ? 1.2 : 0);
        let pPopGrow = 0.0012;

        // Buildings contribution
        for (const [bId, lvl] of Object.entries(p.buildings)) {
          const b = getBuildingById(bId);
          if (!b || lvl <= 0) continue;
          pMoney += (b.effects.income || 0) * lvl;
          pFood += (b.effects.food || 0) * lvl;
          pIron += (b.effects.iron || 0) * lvl;
          pOil += nation.era === 'ancient' ? 0 : (b.effects.oil || 0) * lvl;
          pResearch += (b.effects.research || 0) * lvl;
          pRecruit += (b.effects.recruitment || 0) * lvl;
          pPopGrow += (b.effects.populationGrowth || 0) * lvl;
          upkeep += b.upkeepMoney * lvl;
        }

        moneyIn += pMoney * loyalMult;
        foodIn += pFood * loyalMult;
        ironIn += pIron * loyalMult;
        oilIn += pOil * loyalMult;
        researchIn += pResearch * loyalMult;

        // Passive troop recruitment & reinforcement scaled by military budget
        const garrisonCap = 120 + p.fortLevel * 90 + (p.landmark === 'capital' ? 180 : 0) + Math.round(popScale * 40);
        if (p.troops < garrisonCap && nation.resources.food >= 4) {
          const recruitAmt = pRecruit * (0.55 + nation.militaryBudget * 1.45) * gMod.mil * aiMult * dt;
          p.troops += recruitAmt;
          const baseUnit = ERAS[nation.era].units[0];
          if (baseUnit && !p.unitComposition[baseUnit.id]) {
            p.unitComposition[baseUnit.id] = 1;
          }
        }

        // Population growth
        p.population = Math.round(p.population * (1 + pPopGrow * dt * 0.25));

        // Army upkeep per province
        upkeep += p.troops * 0.022 * (nation.era === 'modern' ? 1.35 : nation.era === 'industrial' ? 1.1 : 0.8);
      }

      // Trade pact bonuses
      const tradePacts = Object.values(nation.relations).filter((r) => r.hasTradePact && !r.sanctioned).length;
      const sanctionPenalty = Object.values(nation.relations).filter((r) => r.sanctioned).length * 0.04;
      const tradeMult = Math.max(0.65, 1 + tradePacts * 0.07 - sanctionPenalty);

      const netMoney = (moneyIn * ecoTech * doctrine.economyMult * gMod.eco * tradeMult * aiMult) - upkeep;
      const netFood = foodIn * foodTech * aiMult - nation.totalTroops * 0.008;
      const netIron = ironIn * ironTech * aiMult;
      const netOil = oilIn * oilTech * aiMult;
      const netResearch = researchIn * resTech * (0.6 + nation.researchBudget * 1.8) * aiMult;

      nation.rates = {
        money: netMoney,
        food: netFood,
        iron: netIron,
        oil: netOil,
        research: netResearch,
      };

      nation.resources.money = Math.max(0, nation.resources.money + netMoney * dt);
      nation.resources.food = Math.max(0, Math.min(5000, nation.resources.food + netFood * dt));
      nation.resources.iron = Math.max(0, Math.min(4000, nation.resources.iron + netIron * dt));
      nation.resources.oil = Math.max(0, Math.min(4000, nation.resources.oil + netOil * dt));
      nation.resources.research += netResearch * dt;

      // Active tech research progress
      if (nation.activeTechId) {
        const tech = getTechById(nation.activeTechId);
        if (tech) {
          nation.techProgress += netResearch * dt;
          if (nation.techProgress >= tech.cost) {
            nation.techProgress = 0;
            nation.unlockedTechs.push(tech.id);
            nation.activeTechId = null;

            if (tech.effects.unlocksEra && this.config.allowEraProgression) {
              this.advanceNationEra(nation, tech.effects.unlocksEra);
            } else if (nation.isPlayer) {
              soundEngine.playTech();
              this.addEvent('tech', `Researched ${tech.name}!`, nation.id);
            }
          }
        }
      }

      // Update national stability
      if (nation.taxRate > 0.4) stabilityTarget -= (nation.taxRate - 0.4) * 55;
      if (nation.resources.money <= 0) stabilityTarget -= 18;
      if (nation.resources.food <= 0) stabilityTarget -= 14;
      stabilityTarget *= gMod.stab;
      nation.stability = Math.max(15, Math.min(100, nation.stability + (stabilityTarget - nation.stability) * 0.08 * dt));
    }
  }

  public advanceNationEra(nation: Nation, newEra: EraId): void {
    if (getEraIndex(newEra) <= getEraIndex(nation.era)) return;
    nation.era = newEra;
    const eraCfg = ERAS[newEra];
    nation.activeDoctrineId = eraCfg.doctrines[0].id;
    nation.activeTechId = eraCfg.techs[0]?.id ?? null;
    if (newEra !== 'ancient') {
      nation.resources.oil = Math.max(nation.resources.oil, 80);
    }
    this.addEvent('era', `${nation.name} entered the ${eraCfg.name}!`, nation.id);
    if (nation.isPlayer) {
      soundEngine.playTech();
    }
    this.onDirtyUI?.();
  }

  private stepAllAI(): void {
    const actions = {
      dispatchArmy: (fromId: number, toId: number, pct: number, isAir?: boolean) =>
        this.dispatchArmy(fromId, toId, pct, isAir),
      recruitUnit: (nId: string, pId: number, uId: string, count: number) =>
        this.recruitUnit(nId, pId, uId, count),
      buildBuilding: (nId: string, pId: number, bId: string) =>
        this.buildBuilding(nId, pId, bId),
      declareWar: (a: string, b: string) => this.declareWar(a, b),
      proposePeace: (a: string, b: string) => this.proposePeace(a, b),
      setActiveTech: (nId: string, tId: string) => this.setActiveTech(nId, tId),
      formPact: (a: string, b: string, type: 'alliance' | 'trade' | 'nap') => this.formPact(a, b, type),
      fortifyProvince: (nId: string, pId: number) => this.fortifyProvince(nId, pId),
    };

    for (const nation of Object.values(this.nations)) {
      if (!nation.alive || nation.isPlayer) continue;
      stepAINation(
        nation,
        this.nations,
        this.provinces,
        this.config.difficulty,
        this.elapsedSeconds,
        this.config.allowEraProgression,
        this.rng,
        actions
      );
    }
  }

  private stepWeather(): void {
    const pool: WeatherType[] =
      this.season === 'Winter'
        ? ['clear', 'clear', 'snow', 'snow', 'storm']
        : this.season === 'Summer'
        ? ['clear', 'clear', 'heatwave', 'drought', 'rain']
        : ['clear', 'clear', 'rain', 'storm'];
    this.worldWeather = this.rng.pick(pool);

    for (const p of this.provinces) {
      if (p.biome === 'tundra' && this.season === 'Winter') {
        p.weather = this.rng.next() < 0.65 ? 'snow' : 'clear';
      } else if (p.biome === 'desert' && this.season === 'Summer') {
        p.weather = this.rng.next() < 0.5 ? 'heatwave' : 'clear';
      } else {
        p.weather = this.rng.next() < 0.25 ? this.worldWeather : 'clear';
      }
    }
  }

  private triggerRandomWorldEvent(): void {
    const alive = Object.values(this.nations).filter((n) => n.alive);
    if (alive.length === 0) return;
    const nation = this.rng.pick(alive);
    const owned = this.provinces.filter((p) => p.ownerId === nation.id);
    if (owned.length === 0) return;
    const prov = this.rng.pick(owned);

    const roll = this.rng.next();
    if (roll < 0.22) {
      nation.resources.money += 180;
      prov.resources.gold = Math.min(1, prov.resources.gold + 0.35);
      this.addEvent('economy', `Gold discovery in ${prov.name} enriches ${nation.shortName}!`, nation.id, prov.id);
    } else if (roll < 0.44 && nation.era !== 'ancient') {
      nation.resources.oil += 75;
      prov.resources.oil = Math.min(1, prov.resources.oil + 0.4);
      this.addEvent('economy', `Major oil field tapped in ${prov.name} (${nation.shortName}).`, nation.id, prov.id);
    } else if (roll < 0.65) {
      nation.resources.research += 45;
      this.addEvent('tech', `Scientific breakthrough accelerates research in ${nation.shortName}.`, nation.id);
    } else if (roll < 0.82) {
      prov.weather = 'drought';
      prov.loyalty = Math.max(25, prov.loyalty - 8);
      this.addEvent('disaster', `Severe drought strikes ${prov.name} (${nation.shortName}).`, nation.id, prov.id);
    } else {
      prov.troops = Math.max(8, prov.troops * 0.84);
      this.addEvent('disaster', `Flooding disrupts logistics in ${prov.name} (${nation.shortName}).`, nation.id, prov.id);
    }
  }

  // === PLAYER & AI COMMAND ACTIONS ===

  public dispatchArmy(fromId: number, toId: number, percent: number, isAirStrike = false): boolean {
    const from = this.provinces[fromId];
    const to = this.provinces[toId];
    if (!from || !to || !from.ownerId || fromId === toId) return false;
    if (from.troops < 4) return false;

    const owner = this.nations[from.ownerId];
    if (!owner || !owner.alive) return false;

    const isAdjacent = from.neighbors.includes(toId);
    const isNaval = !isAdjacent && from.seaNeighbors.includes(toId);

    if (!isAdjacent && !isNaval && !isAirStrike) {
      // Allow long-range player attack onto neighbors of owned provinces, or direct air strike
      return false;
    }

    // If attacking another nation, automatically declare war if not allied
    if (to.ownerId && to.ownerId !== from.ownerId) {
      const rel = owner.relations[to.ownerId];
      if (rel?.status === 'alliance' || rel?.status === 'nap') {
        return false;
      }
      if (rel?.status !== 'war') {
        this.declareWar(from.ownerId, to.ownerId);
      }
    }

    const sendTroops = Math.max(2, Math.floor(from.troops * Math.max(0.1, Math.min(0.95, percent))));
    if (from.troops - sendTroops < 1) return false;
    from.troops -= sendTroops;

    // Move proportional unit composition
    const sentUnits: Record<string, number> = {};
    for (const [uId, count] of Object.entries(from.unitComposition)) {
      if (count <= 0) continue;
      const take = Math.floor(count * percent);
      if (take > 0) {
        sentUnits[uId] = take;
        from.unitComposition[uId] = count - take;
      }
    }

    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const doctrine = this.getActiveDoctrine(owner);
    const techSpeed = 1 + this.getTechBonus(owner, 'speedBonus');
    const eraSpeedMult = owner.era === 'modern' ? 1.38 : owner.era === 'industrial' ? 1.1 : 0.88;
    const baseSpeed = isAirStrike ? 260 : isNaval ? 72 : 95;
    const speed = Math.max(0.16, Math.min(1.6, (baseSpeed * doctrine.speedMult * techSpeed * eraSpeedMult) / Math.max(36, dist)));

    const branch = isAirStrike ? 'air' : isNaval ? 'naval' : 'land';
    this.armies.push({
      id: this.nextArmyId++,
      ownerId: from.ownerId,
      fromProvinceId: fromId,
      toProvinceId: toId,
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
      troops: sendTroops,
      units: sentUnits,
      progress: 0,
      speed,
      isNaval,
      isAirStrike,
      branch,
    });

    if (owner.isPlayer) soundEngine.playDeploy();
    return true;
  }

  private computeUnitCombatMult(units: Record<string, number>, isAttack: boolean): number {
    let totalCount = 0;
    let totalScore = 0;
    for (const [uId, cnt] of Object.entries(units)) {
      if (cnt <= 0) continue;
      const u = getUnitById(uId);
      if (!u) continue;
      totalCount += cnt;
      totalScore += cnt * (isAttack ? u.power : u.defense);
    }
    if (totalCount === 0) return 1.0;
    return Math.max(0.85, Math.min(3.5, totalScore / totalCount));
  }

  private resolveArrival(army: MovingArmy): void {
    const target = this.provinces[army.toProvinceId];
    const attacker = this.nations[army.ownerId];
    if (!target || !attacker) return;

    // Friendly reinforcement
    if (target.ownerId === army.ownerId) {
      target.troops += army.troops;
      for (const [uId, cnt] of Object.entries(army.units)) {
        target.unitComposition[uId] = (target.unitComposition[uId] || 0) + cnt;
      }
      return;
    }

    // Combat Resolution (multi-factor!)
    const defender = target.ownerId ? this.nations[target.ownerId] : null;
    const atkDoctrine = this.getActiveDoctrine(attacker);
    const atkTech = 1 + this.getTechBonus(attacker, 'attackBonus');
    const atkUnits = this.computeUnitCombatMult(army.units, true);
    const atkEra = 1 + getEraIndex(attacker.era) * 0.22;
    const supplyFactor = 0.72 + ((this.provinces[army.fromProvinceId]?.supply ?? 80) / 100) * 0.28;
    const aiAtkBonus = attacker.isPlayer ? 1 : 0.85 + getDifficultyProfile(this.config.difficulty, attacker.adaptiveSkillBoost).combatIntelligence * 0.16;

    const atkEffective = army.troops * atkDoctrine.attackMult * atkTech * atkUnits * atkEra * supplyFactor * aiAtkBonus * (army.isAirStrike ? 1.25 : 1.0);

    const terrainDef =
      target.biome === 'mountain'
        ? 1.42
        : target.biome === 'forest'
        ? 1.18
        : target.biome === 'desert'
        ? 1.08
        : target.biome === 'tundra'
        ? 1.22
        : 1.0;
    const fortDef = 1 + target.fortLevel * 0.24 + (target.landmark === 'mountain_pass' ? 0.25 : 0);
    const weatherDef = target.weather === 'storm' || target.weather === 'snow' ? 1.18 : 1.0;
    const buildDef =
      1 +
      Object.entries(target.buildings).reduce((sum, [bId, lvl]) => {
        return sum + (getBuildingById(bId)?.effects.defense || 0) * lvl;
      }, 0);

    const defDoctrine = defender ? this.getActiveDoctrine(defender) : null;
    const defTech = defender ? 1 + this.getTechBonus(defender, 'defenseBonus') : 1;
    const defEra = defender ? 1 + getEraIndex(defender.era) * 0.22 : 1;
    const defUnits = this.computeUnitCombatMult(target.unitComposition, false);

    const defEffective =
      Math.max(1, target.troops) *
      terrainDef *
      fortDef *
      weatherDef *
      buildDef *
      (defDoctrine?.defenseMult ?? 1) *
      defTech *
      defEra *
      defUnits;

    target.inBattle = true;
    target.battleTimer = 1.6;

    const involvesPlayer = attacker.isPlayer || Boolean(defender?.isPlayer);
    if (involvesPlayer) soundEngine.playClash(attacker.era);

    if (atkEffective > defEffective) {
      // Attacker captures the province!
      const lossRatio = Math.min(0.88, Math.pow(defEffective / Math.max(1, atkEffective), 1.18) * 0.72);
      const survivors = Math.max(2, Math.round(army.troops * (1 - lossRatio)));
      const prevOwnerId = target.ownerId;
      const wasCapital = defender && target.id === defender.capitalProvinceId;

      target.ownerId = attacker.id;
      target.troops = survivors;
      target.unitComposition = { ...army.units };
      target.loyalty = 42;
      target.occupationTimer = 18;
      target.captureFlash = 1.0;
      target.fortLevel = Math.max(0, target.fortLevel - 1);

      attacker.battlesWon++;
      attacker.provincesCaptured++;
      if (defender) {
        defender.battlesLost++;
        if (wasCapital) {
          const remaining = this.provinces.filter((p) => p.ownerId === defender.id);
          if (remaining.length > 0) {
            defender.capitalProvinceId = remaining.sort((a, b) => b.population - a.population)[0].id;
          }
          // Plunder treasury on capital capture
          const loot = Math.round(defender.resources.money * 0.28);
          defender.resources.money -= loot;
          attacker.resources.money += loot;
          this.addEvent(
            'capture',
            `${attacker.name} captured ${defender.name}'s capital ${target.name} (+$${loot})!`,
            attacker.id,
            target.id
          );
        }
        // Check elimination
        const stillAlive = this.provinces.some((p) => p.ownerId === defender.id);
        if (!stillAlive) {
          defender.alive = false;
          this.addEvent('capture', `${defender.name} has been defeated by ${attacker.name}!`, attacker.id, target.id);
        }
      }

      this.dirtyProvinceIds.add(target.id);
      this.addEffect(target.x, target.y, 'capture', attacker.color, 1.4, target.name);
      if (involvesPlayer) soundEngine.playCapture(attacker.isPlayer);
      void prevOwnerId;
    } else {
      // Defender holds the line!
      const defLossRatio = Math.min(0.85, Math.pow(atkEffective / Math.max(1, defEffective), 1.1) * 0.7);
      target.troops = Math.max(1, Math.round(target.troops * (1 - defLossRatio)));
      attacker.battlesLost++;
      if (defender) defender.battlesWon++;
      this.addEffect(target.x, target.y, 'clash', '#F59E0B', 0.9);
    }
  }

  public launchEraSpecialStrike(nationId: string, targetProvinceId: number): boolean {
    const nation = this.nations[nationId];
    const target = this.provinces[targetProvinceId];
    if (!nation || !target || target.ownerId === nationId) return false;
    const eraCfg = ERAS[nation.era];
    if (nation.resources.money < eraCfg.specialActionCost) return false;

    nation.resources.money -= eraCfg.specialActionCost;
    if (target.ownerId && nation.relations[target.ownerId]?.status !== 'war') {
      this.declareWar(nationId, target.ownerId);
    }

    const damage = Math.min(target.troops - 2, eraCfg.specialActionPower * (1 + this.getTechBonus(nation, 'attackBonus')));
    target.troops = Math.max(2, target.troops - Math.max(8, damage));
    target.fortLevel = Math.max(0, target.fortLevel - 1);
    target.inBattle = true;
    target.battleTimer = 2.0;

    this.addEffect(target.x, target.y, 'strike', eraCfg.accentColor, 1.6, eraCfg.specialActionLabel);
    if (nation.isPlayer) {
      soundEngine.playStrike();
      this.addEvent('war', `${eraCfg.specialActionLabel} struck ${target.name}!`, nationId, targetProvinceId);
    }
    this.onDirtyUI?.();
    return true;
  }

  public recruitUnit(nationId: string, provinceId: number, unitId: string, count: number): boolean {
    const nation = this.nations[nationId];
    const prov = this.provinces[provinceId];
    const unit = getUnitById(unitId);
    if (!nation || !prov || !unit || prov.ownerId !== nationId || count <= 0) return false;
    if (unit.requiresTech && !nation.unlockedTechs.includes(unit.requiresTech)) return false;

    const cM = unit.costMoney * count;
    const cI = unit.costIron * count;
    const cO = unit.costOil * count;
    const cF = unit.costFood * count;
    if (
      nation.resources.money < cM ||
      nation.resources.iron < cI ||
      nation.resources.oil < cO ||
      nation.resources.food < cF
    ) {
      return false;
    }

    nation.resources.money -= cM;
    nation.resources.iron -= cI;
    nation.resources.oil -= cO;
    nation.resources.food -= cF;

    prov.troops += unit.strengthPerUnit * count;
    prov.unitComposition[unitId] = (prov.unitComposition[unitId] || 0) + count;
    if (nation.isPlayer) soundEngine.playBuild();
    this.onDirtyUI?.();
    return true;
  }

  public buildBuilding(nationId: string, provinceId: number, buildingId: string): boolean {
    const nation = this.nations[nationId];
    const prov = this.provinces[provinceId];
    const b = getBuildingById(buildingId);
    if (!nation || !prov || !b || prov.ownerId !== nationId) return false;
    if (b.requiresTech && !nation.unlockedTechs.includes(b.requiresTech)) return false;

    const lvl = prov.buildings[buildingId] || 0;
    if (lvl >= b.maxLevel) return false;
    const mult = 1 + lvl * 0.55;
    const costMoney = Math.round(b.costMoney * mult);
    const costIron = Math.round(b.costIron * mult);
    if (nation.resources.money < costMoney || nation.resources.iron < costIron) return false;

    nation.resources.money -= costMoney;
    nation.resources.iron -= costIron;
    prov.buildings[buildingId] = lvl + 1;
    if (nation.isPlayer) {
      soundEngine.playBuild();
      this.addEvent('economy', `Constructed ${b.name} (Lv ${lvl + 1}) in ${prov.name}.`, nationId, provinceId);
    }
    this.onDirtyUI?.();
    return true;
  }

  public fortifyProvince(nationId: string, provinceId: number): boolean {
    const nation = this.nations[nationId];
    const prov = this.provinces[provinceId];
    if (!nation || !prov || prov.ownerId !== nationId || prov.fortLevel >= 4) return false;
    const cost = 75 + prov.fortLevel * 55;
    if (nation.resources.money < cost) return false;
    nation.resources.money -= cost;
    prov.fortLevel++;
    if (nation.isPlayer) soundEngine.playBuild();
    this.onDirtyUI?.();
    return true;
  }

  public setActiveTech(nationId: string, techId: string): boolean {
    const nation = this.nations[nationId];
    const tech = getTechById(techId);
    if (!nation || !tech || nation.unlockedTechs.includes(techId)) return false;
    if (tech.requires && !tech.requires.every((r) => nation.unlockedTechs.includes(r))) return false;
    if (tech.effects.unlocksEra && !this.config.allowEraProgression) return false;
    nation.activeTechId = techId;
    if (nation.isPlayer) soundEngine.playSelect();
    this.onDirtyUI?.();
    return true;
  }

  public setDoctrine(nationId: string, doctrineId: string): void {
    const nation = this.nations[nationId];
    if (!nation) return;
    nation.activeDoctrineId = doctrineId;
    if (nation.isPlayer) soundEngine.playClick();
    this.onDirtyUI?.();
  }

  public setGovernment(nationId: string, gov: Nation['government']): void {
    const nation = this.nations[nationId];
    if (!nation) return;
    nation.government = gov;
    nation.stability = Math.max(25, nation.stability - 4);
    if (nation.isPlayer) {
      soundEngine.playClick();
      this.addEvent('diplomacy', `${nation.name} transitioned to a ${gov} government.`, nationId);
    }
    this.onDirtyUI?.();
  }

  public declareWar(attackerId: string, targetId: string): void {
    const a = this.nations[attackerId];
    const b = this.nations[targetId];
    if (!a || !b || attackerId === targetId) return;
    const relAB = a.relations[targetId];
    const relBA = b.relations[attackerId];
    if (!relAB || !relBA || relAB.status === 'war') return;

    if (relAB.status === 'alliance' || relAB.status === 'nap') {
      a.reputation = Math.max(0, a.reputation - 22);
    }
    relAB.status = 'war';
    relAB.opinion = Math.max(-100, relAB.opinion - 45);
    relAB.sinceTime = this.elapsedSeconds;
    relAB.hasTradePact = false;

    relBA.status = 'war';
    relBA.opinion = Math.max(-100, relBA.opinion - 55);
    relBA.sinceTime = this.elapsedSeconds;
    relBA.hasTradePact = false;
    a.lastWarTime = this.elapsedSeconds;

    if (a.isPlayer || b.isPlayer) {
      soundEngine.playWarHorn();
      this.addEvent('war', `${a.name} declared war on ${b.name}!`, a.id);
    }
    this.onDirtyUI?.();
  }

  public proposePeace(fromId: string, targetId: string): boolean {
    const a = this.nations[fromId];
    const b = this.nations[targetId];
    if (!a || !b) return false;
    const relAB = a.relations[targetId];
    const relBA = b.relations[fromId];
    if (!relAB || !relBA || relAB.status !== 'war') return false;

    const accepted = !b.isPlayer ? (this.elapsedSeconds - relAB.sinceTime > 12 || b.totalTroops <= a.totalTroops * 1.15 || this.rng.next() < 0.65) : true;
    if (accepted) {
      relAB.status = 'neutral';
      relBA.status = 'neutral';
      relAB.truceUntil = this.elapsedSeconds + 35;
      relBA.truceUntil = this.elapsedSeconds + 35;
      relAB.opinion = Math.min(20, relAB.opinion + 18);
      relBA.opinion = Math.min(20, relBA.opinion + 18);
      this.addEvent('peace', `${a.name} and ${b.name} signed a peace treaty.`, a.id);
      if (a.isPlayer || b.isPlayer) soundEngine.playSelect();
      this.onDirtyUI?.();
      return true;
    }
    return false;
  }

  public formPact(fromId: string, targetId: string, type: 'alliance' | 'trade' | 'nap'): boolean {
    const a = this.nations[fromId];
    const b = this.nations[targetId];
    if (!a || !b) return false;
    const relAB = a.relations[targetId];
    const relBA = b.relations[fromId];
    if (!relAB || !relBA || relAB.status === 'war') return false;

    if (type === 'trade') {
      if (relAB.hasTradePact) return false;
      relAB.hasTradePact = true;
      relBA.hasTradePact = true;
      relAB.opinion = Math.min(100, relAB.opinion + 12);
      relBA.opinion = Math.min(100, relBA.opinion + 12);
      this.addEvent('diplomacy', `${a.shortName} & ${b.shortName} established a trade agreement.`, a.id);
    } else if (type === 'nap') {
      relAB.status = 'nap';
      relBA.status = 'nap';
      relAB.opinion = Math.min(100, relAB.opinion + 18);
      relBA.opinion = Math.min(100, relBA.opinion + 18);
      this.addEvent('diplomacy', `${a.shortName} & ${b.shortName} signed a non-aggression pact.`, a.id);
    } else if (type === 'alliance') {
      const ok = !b.isPlayer ? (relAB.opinion >= 15 || a.reputation >= 65 || this.rng.next() < 0.45) : true;
      if (!ok) return false;
      relAB.status = 'alliance';
      relBA.status = 'alliance';
      relAB.opinion = Math.min(100, relAB.opinion + 30);
      relBA.opinion = Math.min(100, relBA.opinion + 30);
      this.addEvent('diplomacy', `${a.name} formed a military alliance with ${b.name}!`, a.id);
    }
    if (a.isPlayer) soundEngine.playSelect();
    this.onDirtyUI?.();
    return true;
  }

  public toggleSanctions(fromId: string, targetId: string): void {
    const a = this.nations[fromId];
    const b = this.nations[targetId];
    if (!a || !b) return;
    const relAB = a.relations[targetId];
    const relBA = b.relations[fromId];
    if (!relAB || !relBA) return;
    const next = !relAB.sanctioned;
    relAB.sanctioned = next;
    relBA.sanctioned = next;
    relAB.opinion = Math.max(-100, Math.min(100, relAB.opinion + (next ? -18 : 10)));
    this.addEvent('diplomacy', `${a.shortName} ${next ? 'imposed sanctions on' : 'lifted sanctions on'} ${b.shortName}.`, a.id);
    this.onDirtyUI?.();
  }

  // Sandbox / God mode helpers
  public sandboxTransferProvince(provinceId: number, newOwnerId: string): void {
    const prov = this.provinces[provinceId];
    if (!prov || !this.nations[newOwnerId]) return;
    prov.ownerId = newOwnerId;
    prov.loyalty = 90;
    prov.captureFlash = 1;
    this.dirtyProvinceIds.add(provinceId);
    recomputeNationStats(this.provinces, this.nations);
    this.onDirtyUI?.();
  }

  public sandboxGrantResources(nationId: string, money: number, iron: number, oil: number): void {
    const n = this.nations[nationId];
    if (!n) return;
    n.resources.money += money;
    n.resources.iron += iron;
    n.resources.oil += oil;
    this.onDirtyUI?.();
  }

  public sandboxAddTroops(provinceId: number, amount: number): void {
    const p = this.provinces[provinceId];
    if (!p) return;
    p.troops += amount;
    recomputeNationStats(this.provinces, this.nations);
    this.onDirtyUI?.();
  }

  private checkVictoryConditions(): void {
    const aliveNations = Object.values(this.nations).filter((n) => n.alive);
    if (aliveNations.length === 0) return;

    const totalLand = Math.max(1, this.mapData.totalLandPixels);
    const targetFrac = this.config.victoryAreaPercent / 100;

    // 1. Check territorial domination
    for (const n of aliveNations) {
      if (n.totalLandPixels / totalLand >= targetFrac) {
        this.finishMatch(n.id, `Controlled ${Math.round((n.totalLandPixels / totalLand) * 100)}% of eligible land (target: ${this.config.victoryAreaPercent}%).`);
        return;
      }
    }

    // 2. Total conquest (last nation standing)
    if (aliveNations.length === 1) {
      this.finishMatch(aliveNations[0].id, 'Eliminated every rival nation.');
      return;
    }

    // 3. Player defeated check
    const player = this.getPlayerNation();
    if (player && !player.alive) {
      const leader = [...aliveNations].sort((a, b) => b.totalLandPixels - a.totalLandPixels)[0];
      this.finishMatch(leader.id, `${player.name} was eliminated from the map.`);
      return;
    }

    // 4. Timer expired check (unless Infinity mode!)
    if (this.config.matchDurationMinutes !== null && this.elapsedSeconds >= this.config.matchDurationMinutes * 60) {
      let winner: Nation;
      if (this.config.victoryCondition === 'economic') {
        winner = [...aliveNations].sort((a, b) => b.economicScore - a.economicScore)[0];
        this.finishMatch(winner.id, `Match timer ended — Highest Economic Score (${winner.economicScore}).`);
      } else if (this.config.victoryCondition === 'military') {
        winner = [...aliveNations].sort((a, b) => b.militaryPower - a.militaryPower)[0];
        this.finishMatch(winner.id, `Match timer ended — Strongest Military Power (${winner.militaryPower}).`);
      } else {
        winner = [...aliveNations].sort((a, b) => b.totalLandPixels - a.totalLandPixels)[0];
        this.finishMatch(
          winner.id,
          `Match timer ended — Largest territory (${((winner.totalLandPixels / totalLand) * 100).toFixed(1)}%).`
        );
      }
    }
  }

  private finishMatch(winnerId: string, reason: string): void {
    this.winnerId = winnerId;
    this.winReason = reason;
    const isPlayerWin = this.config.playerCountryId === winnerId;
    if (isPlayerWin) soundEngine.playVictory();
    else soundEngine.playDefeat();
    this.addEvent('system', `${this.nations[winnerId]?.name || winnerId} won! ${reason}`, winnerId);
    this.onDirtyUI?.();
  }

  public getNationAreaPercent(nationId: string): number {
    const n = this.nations[nationId];
    if (!n) return 0;
    return (n.totalLandPixels / Math.max(1, this.mapData.totalLandPixels)) * 100;
  }

  public serialize(label?: string): GameSnapshot {
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      label: label || `${this.getPlayerNation()?.name || 'Spectator'} — ${this.getDateLabel()}`,
      config: { ...this.config },
      elapsedSeconds: this.elapsedSeconds,
      gameYear: this.gameYear,
      gameMonth: this.gameMonth,
      season: this.season,
      worldWeather: this.worldWeather,
      nextEventId: this.nextEventId,
      nextArmyId: this.nextArmyId,
      provinces: this.provinces.map((p) => ({
        ...p,
        unitComposition: { ...p.unitComposition },
        buildings: { ...p.buildings },
        resources: { ...p.resources },
        neighbors: [...p.neighbors],
        seaNeighbors: [...p.seaNeighbors],
      })),
      nations: JSON.parse(JSON.stringify(this.nations)),
      armies: this.armies.map((a) => ({ ...a, units: { ...a.units } })),
      chronicle: this.chronicle.slice(0, 60),
      playerAttackPercent: this.playerAttackPercent,
      winnerId: this.winnerId,
      winReason: this.winReason,
    };
  }

  public static fromSnapshot(snapshot: GameSnapshot, onDirtyUI?: () => void): GameSimulation {
    const sim = new GameSimulation(snapshot.config, onDirtyUI);
    sim.elapsedSeconds = snapshot.elapsedSeconds;
    sim.gameYear = snapshot.gameYear;
    sim.gameMonth = snapshot.gameMonth;
    sim.season = snapshot.season;
    sim.worldWeather = snapshot.worldWeather;
    sim.nextEventId = snapshot.nextEventId;
    sim.nextArmyId = snapshot.nextArmyId;
    sim.provinces = snapshot.provinces;
    sim.nations = snapshot.nations;
    sim.armies = snapshot.armies || [];
    sim.chronicle = snapshot.chronicle || [];
    sim.playerAttackPercent = snapshot.playerAttackPercent ?? 0.6;
    sim.winnerId = snapshot.winnerId;
    sim.winReason = snapshot.winReason;
    sim.dirtyFullMap = true;
    return sim;
  }
}
