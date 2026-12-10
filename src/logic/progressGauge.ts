export interface GaugeMilestone {
  index: number;
  percent: number;
  reached: boolean;
  justReached: boolean;
}

export interface ProgressGaugeMetrics {
  ratio: number;
  fillPercent: number;
  glowLevel: 0 | 1 | 2 | 3 | 4;
  isComplete: boolean;
  milestones: GaugeMilestone[];
}

const MILESTONE_PERCENTS = [25, 50, 75, 100] as const;

export function computeProgressGaugeMetrics(params: {
  completedCount: number;
  totalCount: number;
  isPreview: boolean;
  celebratingMilestoneIdx: number | null;
}): ProgressGaugeMetrics {
  const { completedCount, totalCount, isPreview, celebratingMilestoneIdx } = params;
  const safeTotal = Math.max(1, totalCount);
  const clampedCompleted = Math.max(0, Math.min(safeTotal, completedCount));
  const ratio = clampedCompleted / safeTotal;
  const rawPercent = Math.round(ratio * 100);
  const fillPercent = isPreview ? 5 : Math.max(6, rawPercent);

  const glowLevel: 0 | 1 | 2 | 3 | 4 =
    ratio >= 1
      ? 4
      : ratio >= 0.75
      ? 3
      : ratio >= 0.5
      ? 2
      : ratio >= 0.25
      ? 1
      : 0;

  const milestones: GaugeMilestone[] = MILESTONE_PERCENTS.map((percent, idx) => ({
    index: idx + 1,
    percent,
    reached: rawPercent >= percent,
    justReached: celebratingMilestoneIdx === idx + 1,
  }));

  return {
    ratio,
    fillPercent,
    glowLevel,
    isComplete: rawPercent >= 100,
    milestones,
  };
}
