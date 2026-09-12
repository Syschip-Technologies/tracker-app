export function evaluateStorySetupQuota(
  selected: number,
  usage: number | null | undefined,
  limit: number | null | undefined
) {
  const ready = Number.isSafeInteger(usage) && Number.isSafeInteger(limit)
    && Number(usage) >= 0 && Number(limit) >= 0;
  const remaining = ready ? Math.max(0, Number(limit) - Number(usage)) : null;
  const overage = remaining == null ? 0 : Math.max(0, selected - remaining);
  return { ready, remaining, overage, blocksCommit: overage > 0 };
}
