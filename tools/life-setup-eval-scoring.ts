import type { StoryIngestionItem } from '../lib/domain/storyIngestion';

type ExpectedFact = {
  titlePattern: string;
  startDate?: string | null;
  endDate?: string | null;
  date?: string | null;
  startApproximate?: boolean;
  endApproximate?: boolean;
  approximate?: boolean;
  ongoing?: boolean;
};
type EvaluationEntry = { expected: {
  minItems: number; maxItems: number;
  phases?: ExpectedFact[]; memories?: ExpectedFact[];
  forbiddenInventions?: string[]; expectedIssues?: string[];
} };

export function evaluateNormalized(entry: EvaluationEntry, result: { items: StoryIngestionItem[]; issues: string[] }) {
  const expected = entry.expected;
  const failures: string[] = [];
  const used = new Set<string>();
  let missedFacts = 0;
  const matchesDate = (actual: StoryIngestionItem['eventDate'], value?: string | null) => value === undefined || (value === null ? actual === null : (
    actual?.value === value && actual.precision === (value.length === 4 ? 'year' : value.length === 7 ? 'month' : 'day')
  ));
  for (const kind of ['phase', 'memory'] as const) {
    for (const fact of (kind === 'phase' ? expected.phases : expected.memories) ?? []) {
      // Titles may paraphrase facts. Descriptions count as evidence, but a source
      // excerpt alone must not make a missing structured fact pass.
      const candidates = result.items.filter(item => item.kind === kind && !used.has(item.id)
        && new RegExp(fact.titlePattern, 'iu').test(`${item.title} ${item.description ?? ''}`));
      const match = candidates.find(item => matchesDate(item.eventDate, fact.date)
        && matchesDate(item.startDate, fact.startDate) && matchesDate(item.endDate, fact.endDate)
        && (fact.approximate === undefined || item.eventDate?.approximate === fact.approximate)
        && (fact.startApproximate === undefined || item.startDate?.approximate === fact.startApproximate)
        && (fact.endApproximate === undefined || item.endDate?.approximate === fact.endApproximate)
        && (fact.ongoing === undefined || item.phaseEndState === (fact.ongoing ? 'ongoing' : 'ended')));
      if (match) used.add(match.id);
      else {
        missedFacts++;
        failures.push(`${kind}: ${fact.titlePattern}: ${candidates.length ? 'date, precision or end-state mismatch' : 'no matching title/description'}; expected ${JSON.stringify(fact)}`);
      }
    }
  }
  const inventedFacts = (expected.forbiddenInventions ?? []).reduce((count, phrase) => count + result.items.filter(item =>
    `${item.title} ${item.description ?? ''}`.toLocaleLowerCase().includes(phrase.toLocaleLowerCase())).length, 0);
  const issues = new Set([...result.issues, ...result.items.flatMap(item => item.issues)]);
  const missingIssues = (expected.expectedIssues ?? []).filter(issue => !issues.has(issue));
  const itemCountMismatch = result.items.length < expected.minItems || result.items.length > expected.maxItems;
  if (itemCountMismatch) failures.push(`Expected ${expected.minItems}–${expected.maxItems} items; received ${result.items.length}`);
  failures.push(...missingIssues.map(issue => `Missing issue: ${issue}`));
  if (inventedFacts) failures.push(`Forbidden-phrase matches: ${inventedFacts}`);
  return { success: failures.length === 0, missedFacts, inventedFacts, invalidResults: Number(itemCountMismatch), issueMisses: missingIssues.length, failures };
}
