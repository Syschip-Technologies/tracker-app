import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  STORY_EXTRACTION_CONTEXT_MAX_BYTES,
  extractStoryDraft,
  type ExtractorConfig,
  type StoryExtractionUsage
} from '../server/utils/storyExtraction';
import { STORY_EXTRACTION_MODEL_PROFILES } from '../lib/domain/storyIngestionConfig';
import type { StoryIngestionItem } from '../lib/domain/storyIngestion';

type Price = { textInputPerMillion: number; outputPerMillion: number; verifiedAt: string; source: string };

// Standard paid-tier prices verified against these official pages on 2026-09-11.
// Output rates include thinking tokens. Gemini 3.8 uses its introductory rate through 2026-12-31.
const PRICING: Record<string, Price> = {
  'gemini-3.8-flash': {
    textInputPerMillion: 0.75, outputPerMillion: 3.75, verifiedAt: '2026-09-11',
    source: 'https://ai.google.dev/gemini-api/docs/latest-model'
  }
};

type ThinkingLevel = 'low' | 'medium' | 'high';
type Options = { runPaidEval: boolean; model: string; thinkingLevel: ThinkingLevel; maxNarratives: number; maxSpendUsd: number; apiKey: string };

function fail(message: string): never {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function printHelp() {
  console.log(`Story Life Setup Model Evaluation Tool

Options:
  --run-paid-eval       Explicit opt-in flag required to make paid model calls
  --model=<name>        Model profile to evaluate (default: gemini-3.8-flash)
  --thinking-level=<n>  low, medium, or high (default: production profile)
  --max-narratives=<N>  Positive number of narratives, at most 12 (default: 12)
  --max-spend=<USD>     Positive safety cap reserved before each request (default: 0.50)
  --help                Show this help

Set the API key only through NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY or GEMINI_API_KEY.`);
}

function parsePositiveNumber(raw: string | undefined, label: string, integer = false) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || (integer && !Number.isInteger(value))) {
    fail(`${label} must be a finite positive ${integer ? 'integer' : 'number'}`);
  }
  return value;
}

function parseArgs(): Options {
  const options: Options = {
    runPaidEval: false,
    model: 'gemini-3.8-flash',
    thinkingLevel: 'low',
    maxNarratives: 12,
    maxSpendUsd: 0.50,
    apiKey: process.env.NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY || process.env.GEMINI_API_KEY || ''
  };
  for (const arg of process.argv.slice(2)) {
    if (arg === '--run-paid-eval') options.runPaidEval = true;
    else if (arg === '--help' || arg === '-h') { printHelp(); process.exit(0); }
    else if (arg.startsWith('--model=')) options.model = arg.slice('--model='.length);
    else if (arg.startsWith('--thinking-level=')) {
      const level = arg.slice('--thinking-level='.length);
      if (!['low', 'medium', 'high'].includes(level)) fail('thinking-level must be low, medium, or high');
      options.thinkingLevel = level as ThinkingLevel;
    }
    else if (arg.startsWith('--max-narratives=')) options.maxNarratives = parsePositiveNumber(arg.slice('--max-narratives='.length), 'max-narratives', true);
    else if (arg.startsWith('--max-spend=')) options.maxSpendUsd = parsePositiveNumber(arg.slice('--max-spend='.length), 'max-spend');
    else if (arg.startsWith('--api-key=')) fail('API keys are accepted only through environment variables, not command-line arguments');
    else fail(`unknown option ${arg}`);
  }
  if (options.maxNarratives > 12) fail('max-narratives cannot exceed the 12-case corpus');
  if (!STORY_EXTRACTION_MODEL_PROFILES[options.model]) fail(`unknown model profile ${options.model}`);
  return options;
}

function expectedPrecision(value: string) {
  return value.length === 4 ? 'year' : value.length === 7 ? 'month' : 'day';
}

function evaluateNormalized(entry: any, result: { items: StoryIngestionItem[]; issues: string[] }) {
  const expected = entry.expected ?? {};
  let phaseMatches = 0;
  let memoryMatches = 0;
  let inventedFacts = 0;

  for (const phrase of expected.forbiddenInventions ?? []) {
    const pattern = String(phrase).toLocaleLowerCase();
    inventedFacts += result.items.filter((item) => `${item.title} ${item.description ?? ''}`.toLocaleLowerCase().includes(pattern)).length;
  }
  for (const wanted of expected.phases ?? []) {
    const item = result.items.find((candidate) => candidate.kind === 'phase' && new RegExp(wanted.titlePattern, 'i').test(candidate.title));
    const startMatches = !wanted.startDate || (item?.startDate?.value === wanted.startDate && item.startDate.precision === expectedPrecision(wanted.startDate));
    const endMatches = !wanted.endDate || (item?.endDate?.value === wanted.endDate && item.endDate.precision === expectedPrecision(wanted.endDate));
    const ongoingMatches = wanted.ongoing == null || (item?.phaseEndState === 'ongoing') === wanted.ongoing;
    if (item && startMatches && endMatches && ongoingMatches) phaseMatches++;
  }
  for (const wanted of expected.memories ?? []) {
    const item = result.items.find((candidate) => candidate.kind === 'memory' && new RegExp(wanted.titlePattern, 'i').test(candidate.title));
    if (item && (!wanted.date || (item.eventDate?.value === wanted.date && item.eventDate.precision === expectedPrecision(wanted.date)))) memoryMatches++;
  }
  const allIssues = new Set([...result.issues, ...result.items.flatMap((item) => item.issues)]);
  const expectedIssues = expected.expectedIssues ?? [];
  const issueMatches = expectedIssues.filter((issue: string) => allIssues.has(issue)).length;
  const expectedFacts = (expected.phases?.length ?? 0) + (expected.memories?.length ?? 0);
  const matchedFacts = phaseMatches + memoryMatches;
  const itemCountValid = result.items.length >= expected.minItems && result.items.length <= expected.maxItems;
  return {
    success: itemCountValid && inventedFacts === 0 && matchedFacts === expectedFacts && issueMatches === expectedIssues.length,
    missedFacts: expectedFacts - matchedFacts,
    inventedFacts,
    invalidResults: itemCountValid ? 0 : 1,
    issueMisses: expectedIssues.length - issueMatches
  };
}

function maximumReservedCost(profile: { maxOutputTokens: number }, price: Price) {
  // Byte-for-token context reservation is conservative; source text is separately capped at 6k tokens.
  const maximumInputTokens = 6_000 + STORY_EXTRACTION_CONTEXT_MAX_BYTES;
  return maximumInputTokens / 1_000_000 * price.textInputPerMillion
    + profile.maxOutputTokens / 1_000_000 * price.outputPerMillion;
}

async function run() {
  const options = parseArgs();
  if (!options.runPaidEval) fail('paid evaluation is opt-in; pass --run-paid-eval when authorized');
  if (!options.apiKey) fail('Gemini API key required through an environment variable');

  const corpus = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/life-setup-eval-corpus.json'), 'utf8'));
  const narratives = corpus.narratives.slice(0, options.maxNarratives);
  const models = [options.model];
  let estimatedSpend = 0;
  let reservedSpend = 0;

  console.log(`Evaluating ${narratives.length} synthetic narratives; spend cap $${options.maxSpendUsd.toFixed(2)}.`);
  for (const model of models) {
    const profile = {
      ...STORY_EXTRACTION_MODEL_PROFILES[model]!,
      thinkingConfig: { thinkingLevel: options.thinkingLevel }
    };
    const price = PRICING[model];
    if (!price) fail(`no verified pricing for ${model}`);
    const reserve = maximumReservedCost(profile, price);
    const totals = { passed: 0, missedFacts: 0, inventedFacts: 0, invalidResults: 0, issueMisses: 0, latencyMs: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0 };

    console.log(`\n${model} (${options.thinkingLevel} thinking; ${price.verifiedAt} prices; ${price.source}; maximum next-call reserve $${reserve.toFixed(4)})`);
    for (const [index, entry] of narratives.entries()) {
      if (reservedSpend + reserve > options.maxSpendUsd) {
        console.log(`  stopped before request ${index + 1}: the maximum next-call reserve would exceed the cap`);
        break;
      }
      reservedSpend += reserve;
      let usage: StoryExtractionUsage = { promptTokenCount: 0, candidatesTokenCount: 0, thinkingTokenCount: 0 };
      let generationLatency = 0;
      const requestFetch: typeof fetch = async (input, init) => {
        const started = Date.now();
        const response = await fetch(input, init);
        if (String(input).endsWith(':generateContent')) generationLatency = Date.now() - started;
        return response;
      };
      const config: ExtractorConfig = {
        apiKey: options.apiKey, model, profile, timeoutMs: 90_000, requestFetch,
        onUsage: (reportedUsage) => { usage = reportedUsage; }
      };
      try {
        const result = await extractStoryDraft({
          source: { kind: 'life_setup_text', text: entry.narrative }, categories: [], existing: { phases: [], events: [] },
          currentDate: '2026-09-07', locale: entry.language, config
        });
        const metrics = evaluateNormalized(entry, result);
        totals.passed += Number(metrics.success);
        totals.missedFacts += metrics.missedFacts;
        totals.inventedFacts += metrics.inventedFacts;
        totals.invalidResults += metrics.invalidResults;
        totals.issueMisses += metrics.issueMisses;
        totals.latencyMs += generationLatency;
        console.log(`  ${entry.id}: ${metrics.success ? 'PASS' : 'FAIL'}; missed ${metrics.missedFacts}, invented ${metrics.inventedFacts}, invalid ${metrics.invalidResults}`);
      } catch (error: any) {
        totals.invalidResults++;
        console.log(`  ${entry.id}: ERROR ${error?.data?.code ?? error?.statusMessage ?? error?.message ?? 'unknown'}`);
      } finally {
        const inputTokens = Number(usage.promptTokenCount ?? 0);
        const outputTokens = Number(usage.candidatesTokenCount ?? 0);
        const thinkingTokens = Number(usage.thinkingTokenCount ?? 0);
        estimatedSpend += inputTokens / 1_000_000 * price.textInputPerMillion
          + (outputTokens + thinkingTokens) / 1_000_000 * price.outputPerMillion;
        totals.inputTokens += inputTokens;
        totals.outputTokens += outputTokens;
        totals.thinkingTokens += thinkingTokens;
      }
    }
    console.log(`  summary: ${totals.passed}/${narratives.length} passed; missed ${totals.missedFacts}; invented ${totals.inventedFacts}; invalid ${totals.invalidResults}; issue misses ${totals.issueMisses}; generation ${totals.latencyMs}ms; input/output/thinking ${totals.inputTokens}/${totals.outputTokens}/${totals.thinkingTokens}`);
  }
  console.log(`\nEstimated billed usage: $${estimatedSpend.toFixed(4)}. This is based on reported tokens, not an invoice.`);
}

void run().catch((error) => fail(error instanceof Error ? error.message : String(error)));
