export const enum AIPriority {
  CRITICAL_SURVIVAL = 1,
  STRATEGIC_CHANGE = 2,
  ORDINARY = 3,
  MAINTENANCE = 4,
}

export type AIEventReason =
  | 'attack_started'
  | 'territory_loss_heavy'
  | 'neighbor_eliminated'
  | 'neighbor_weakened'
  | 'border_shifted'
  | 'war_changed'
  | 'protection_ended'
  | 'tier2_promoted'
  | 'safety_refresh'
  | 'maintenance';

export interface AISchedulerJob {
  nationId: number;
  priority: AIPriority;
  reason: AIEventReason;
  enqueuedAt: number;
  dueAt: number;
  hasAged?: boolean;
}

export interface AISchedulerMetrics {
  lightweightEvals: number;
  advancedEvals: number;
  classicTier2Evals: number;
  urgentEventsHandled: number;
  queuedJobsCount: number;
  maxQueueDepth: number;
  avgQueueWaitSec: number;
  completedJobs: number;
  agedPromotions: number;
  stalePlanHits: number;
  activeTier2Count: number;
  survivingMajorPowers: number;
}

export interface AISchedulerPlanCacheEntry<TPlan = unknown> {
  plan: TPlan;
  cachedAt: number;
  validUntil: number;
  stateVersion: number;
}

/**
 * Tier 3: Event-Driven Priority AI Decision Scheduler.
 *
 * Guarantees:
 * - No silent drops of valid queued jobs (coalesces per-nation by keeping highest urgency + earliest timestamp).
 * - Aging prevents starvation: P3 jobs waiting beyond threshold age escalate toward P2/P1.
 * - Deterministic processing order: effective priority -> dueAt -> enqueuedAt -> nationId.
 * - Bounded per-step execution budgets split between urgent P1, fast Tier 1, and expensive Tier 2 evaluations.
 */
export class AIDecisionScheduler {
  private readonly jobs = new Map<number, AISchedulerJob>();
  private readonly stateVersions = new Map<number, number>();
  private readonly planCache = new Map<number, AISchedulerPlanCacheEntry>();
  private readonly lastBorderEventByPair = new Map<string, number>();

  public readonly metrics: AISchedulerMetrics = {
    lightweightEvals: 0,
    advancedEvals: 0,
    classicTier2Evals: 0,
    urgentEventsHandled: 0,
    queuedJobsCount: 0,
    maxQueueDepth: 0,
    avgQueueWaitSec: 0,
    completedJobs: 0,
    agedPromotions: 0,
    stalePlanHits: 0,
    activeTier2Count: 0,
    survivingMajorPowers: 0,
  };

  private totalWaitAccumSec = 0;

  public reset(): void {
    this.jobs.clear();
    this.stateVersions.clear();
    this.planCache.clear();
    this.lastBorderEventByPair.clear();
    this.totalWaitAccumSec = 0;
    this.metrics.lightweightEvals = 0;
    this.metrics.advancedEvals = 0;
    this.metrics.classicTier2Evals = 0;
    this.metrics.urgentEventsHandled = 0;
    this.metrics.queuedJobsCount = 0;
    this.metrics.maxQueueDepth = 0;
    this.metrics.avgQueueWaitSec = 0;
    this.metrics.completedJobs = 0;
    this.metrics.agedPromotions = 0;
    this.metrics.stalePlanHits = 0;
    this.metrics.activeTier2Count = 0;
    this.metrics.survivingMajorPowers = 0;
  }

  public getStateVersion(nationId: number): number {
    return this.stateVersions.get(nationId) ?? 0;
  }

  public invalidatePlan(nationId: number): void {
    this.stateVersions.set(nationId, (this.stateVersions.get(nationId) ?? 0) + 1);
    this.planCache.delete(nationId);
  }

  public getCachedPlan<TPlan>(nationId: number, now: number): TPlan | null {
    const entry = this.planCache.get(nationId);
    if (!entry) return null;
    if (now > entry.validUntil || entry.stateVersion !== this.getStateVersion(nationId)) {
      return null;
    }
    this.metrics.stalePlanHits++;
    return entry.plan as TPlan;
  }

  public setCachedPlan<TPlan>(nationId: number, plan: TPlan, now: number, ttlSec: number): void {
    this.planCache.set(nationId, {
      plan,
      cachedAt: now,
      validUntil: now + ttlSec,
      stateVersion: this.getStateVersion(nationId),
    });
  }

  /**
   * Enqueue (or upgrade) an AI decision job without dropping existing valid work.
   */
  public enqueue(
    nationId: number,
    priority: AIPriority,
    reason: AIEventReason,
    now: number,
    delaySec = 0,
    invalidate = false
  ): void {
    if (nationId < 0) return;
    if (invalidate) {
      this.invalidatePlan(nationId);
    }
    const targetDue = now + Math.max(0, delaySec);
    const existing = this.jobs.get(nationId);
    if (existing) {
      if (priority < existing.priority) {
        existing.priority = priority;
        existing.reason = reason;
        existing.hasAged = false;
      }
      if (targetDue < existing.dueAt) {
        existing.dueAt = targetDue;
      }
    } else {
      this.jobs.set(nationId, {
        nationId,
        priority,
        reason,
        enqueuedAt: now,
        dueAt: targetDue,
      });
    }
    this.metrics.queuedJobsCount = this.jobs.size;
    if (this.jobs.size > this.metrics.maxQueueDepth) {
      this.metrics.maxQueueDepth = this.jobs.size;
    }
  }

  public removeNation(nationId: number): void {
    this.jobs.delete(nationId);
    this.planCache.delete(nationId);
    this.stateVersions.delete(nationId);
    this.metrics.queuedJobsCount = this.jobs.size;
  }

  /** Coalesced border capture notification: only notifies the two nations and their local neighbors. */
  public notifyBorderShift(
    attackerId: number,
    defenderId: number,
    defenderNeighbors: Iterable<number> | undefined,
    now: number,
    heavyLoss = false
  ): void {
    const key = `${attackerId}>${defenderId}`;
    const last = this.lastBorderEventByPair.get(key) ?? -999;
    if (!heavyLoss && now - last < 0.45) return;
    this.lastBorderEventByPair.set(key, now);

    if (defenderId >= 0) {
      this.enqueue(
        defenderId,
        heavyLoss ? AIPriority.CRITICAL_SURVIVAL : AIPriority.STRATEGIC_CHANGE,
        heavyLoss ? 'territory_loss_heavy' : 'border_shifted',
        now,
        heavyLoss ? 0 : 0.04,
        true
      );
    }
    if (attackerId >= 0) {
      this.enqueue(attackerId, AIPriority.STRATEGIC_CHANGE, 'border_shifted', now, 0.12, heavyLoss);
    }
    if (defenderNeighbors) {
      let step = 0;
      for (const nid of defenderNeighbors) {
        if (nid === attackerId || nid === defenderId || nid < 0) continue;
        // Stagger peripheral neighbor reactions slightly across ticks
        this.enqueue(nid, AIPriority.STRATEGIC_CHANGE, 'neighbor_weakened', now, 0.08 + (step % 5) * 0.04, heavyLoss);
        step++;
      }
    }
  }

  /**
   * Compute effective priority with deterministic aging so queued jobs never starve indefinitely.
   */
  public getEffectivePriority(job: AISchedulerJob, now: number): number {
    const wait = Math.max(0, now - job.enqueuedAt);
    if (job.priority === AIPriority.CRITICAL_SURVIVAL) return 1;
    let promoted: number | null = null;
    if (job.priority === AIPriority.STRATEGIC_CHANGE && wait >= 1.2) {
      promoted = 1;
    } else if (job.priority === AIPriority.ORDINARY) {
      if (wait >= 2.4) promoted = 1;
      else if (wait >= 0.9) promoted = 2;
    } else if (job.priority === AIPriority.MAINTENANCE && wait >= 3.2) {
      promoted = 2;
    }
    if (promoted !== null) {
      if (!job.hasAged) {
        job.hasAged = true;
        this.metrics.agedPromotions++;
      }
      return promoted;
    }
    return job.priority;
  }

  /**
   * Select due jobs deterministically under bounded Tier 1 & Tier 2 budgets.
   * Priority 1 survival jobs always go first; expensive Tier 2 evaluations are strictly budgeted per step.
   */
  public drainDueJobs(
    now: number,
    isTier2Nation: (nationId: number) => boolean,
    isAliveAI: (nationId: number) => boolean,
    maxLightweightPerStep: number,
    maxTier2PerStep: number,
    outJobs: AISchedulerJob[]
  ): AISchedulerJob[] {
    outJobs.length = 0;
    if (this.jobs.size === 0) {
      this.metrics.queuedJobsCount = 0;
      return outJobs;
    }

    const candidates: Array<{ job: AISchedulerJob; effPrio: number }> = [];
    for (const [nid, job] of this.jobs) {
      if (!isAliveAI(nid)) {
        this.jobs.delete(nid);
        continue;
      }
      if (job.dueAt > now) continue;
      candidates.push({ job, effPrio: this.getEffectivePriority(job, now) });
    }

    if (candidates.length === 0) {
      this.metrics.queuedJobsCount = this.jobs.size;
      return outJobs;
    }

    // Deterministic sort: effective priority -> dueAt -> enqueuedAt -> nationId
    candidates.sort(
      (a, b) =>
        a.effPrio - b.effPrio ||
        a.job.dueAt - b.job.dueAt ||
        a.job.enqueuedAt - b.job.enqueuedAt ||
        a.job.nationId - b.job.nationId
    );

    let tier1Used = 0;
    let tier2Used = 0;
    const totalUrgentCap = Math.max(maxLightweightPerStep + 4, 12);

    for (let i = 0; i < candidates.length; i++) {
      const { job, effPrio } = candidates[i];
      const isT2 = isTier2Nation(job.nationId);
      const isUrgent = effPrio === 1;

      if (isT2) {
        // Always allow urgent P1 for Tier 2, bounded at maxTier2PerStep (+1 urgent overflow guard)
        const cap = isUrgent ? maxTier2PerStep + 1 : maxTier2PerStep;
        if (tier2Used >= cap) continue;
        tier2Used++;
      } else {
        if (isUrgent) {
          if (outJobs.length >= totalUrgentCap) continue;
        } else if (tier1Used >= maxLightweightPerStep) {
          continue;
        }
        tier1Used++;
      }

      this.jobs.delete(job.nationId);
      const wait = Math.max(0, now - job.enqueuedAt);
      this.totalWaitAccumSec += wait;
      this.metrics.completedJobs++;
      this.metrics.avgQueueWaitSec = this.totalWaitAccumSec / this.metrics.completedJobs;
      if (isUrgent) this.metrics.urgentEventsHandled++;
      outJobs.push(job);
    }

    this.metrics.queuedJobsCount = this.jobs.size;
    return outJobs;
  }
}
