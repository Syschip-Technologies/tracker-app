import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import {
  STORY_EXTRACTION_CONTEXT_MAX_BYTES,
  STORY_EXTRACTION_PROMPT_VERSION,
  extractStoryDraft,
  readBoundedProviderJson,
  type ExtractorConfig,
  type StoryExtractionUsage
} from '../server/utils/storyExtraction';
import { STORY_EXTRACTION_MODEL_PROFILES } from '../lib/domain/storyIngestionConfig';
import { evaluateNormalized } from './life-setup-eval-scoring';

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
type Options = { runPaidEval: boolean; model: string; thinkingLevel?: ThinkingLevel; replayReport?: string; maxNarratives: number; maxSpendUsd: number; apiKey: string };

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
  --replay-report=<p>   Rescore a saved report.json without provider calls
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
    maxNarratives: 12,
    maxSpendUsd: 0.50,
    apiKey: process.env.NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY || process.env.GEMINI_API_KEY || ''
  };
  for (const arg of process.argv.slice(2)) {
    if (arg === '--run-paid-eval') options.runPaidEval = true;
    else if (arg === '--help' || arg === '-h') { printHelp(); process.exit(0); }
    else if (arg.startsWith('--model=')) options.model = arg.slice('--model='.length);
    else if (arg.startsWith('--replay-report=')) options.replayReport = arg.slice('--replay-report='.length);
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

function saveReport(directory: string, records: any[]) {
  writeFileSync(resolve(directory, 'report.json'), JSON.stringify(records, null, 2), { mode: 0o600 });
  const passed = records.filter(row => row.metrics?.success).length;
  writeFileSync(resolve(directory, 'report.md'), `# Synthetic Life Setup evaluation\n\n${passed}/${records.length} cases passed. Forbidden-phrase checks are not a complete hallucination assessment.\n\n` + records.map(row => `## ${row.id}\n\n${row.narrative}\n\n**${row.metrics?.success ? 'PASS' : 'FAIL'}**\n\n${(row.metrics?.failures ?? [row.error].filter(Boolean)).join('\n\n')}\n\n### Request, provider output, normalized draft and expectations\n\n\`\`\`json\n${JSON.stringify(row, null, 2)}\n\`\`\`\n`).join('\n'), { mode: 0o600 });
}

function maximumReservedCost(profile: { maxOutputTokens: number }, price: Price) {
  // Byte-for-token context reservation is conservative; source text is separately capped at 6k tokens.
  const maximumInputTokens = 6_000 + STORY_EXTRACTION_CONTEXT_MAX_BYTES;
  return maximumInputTokens / 1_000_000 * price.textInputPerMillion
    + profile.maxOutputTokens / 1_000_000 * price.outputPerMillion;
}

async function run() {
  const options = parseArgs();
  if (options.replayReport) {
    const corpus = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/life-setup-eval-corpus.json'), 'utf8'));
    const records = JSON.parse(readFileSync(options.replayReport, 'utf8'));
    for (const row of records) {
      const entry = corpus.narratives.find((candidate: any) => candidate.id === row.id);
      if (!entry) fail(`unknown corpus case ${row.id}`);
      row.expected = entry.expected;
      if (row.result) row.metrics = evaluateNormalized(entry, row.result);
    }
    const directory = mkdtempSync(resolve(tmpdir(), 'life-setup-rescore-'));
    saveReport(directory, records);
    console.log(`Rescored ${records.filter((row: any) => row.metrics?.success).length}/${records.length} passed; ${directory}/report.md`);
    return;
  }
  if (!options.runPaidEval) fail('paid evaluation is opt-in; pass --run-paid-eval when authorized');
  if (!options.apiKey) fail('Gemini API key required through an environment variable');

  const corpus = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/life-setup-eval-corpus.json'), 'utf8'));
  const narratives = corpus.narratives.slice(0, options.maxNarratives);
  const reportDirectory = mkdtempSync(resolve(tmpdir(), 'life-setup-report-'));
  const records: unknown[] = [];
  console.log(`Synthetic report: ${reportDirectory}/report.md`);
  const models = [options.model];
  let estimatedSpend = 0;
  let reservedSpend = 0;

  console.log(`Evaluating ${narratives.length} synthetic narratives; spend cap $${options.maxSpendUsd.toFixed(2)}.`);
  for (const model of models) {
    const profile = {
      ...STORY_EXTRACTION_MODEL_PROFILES[model]!,
      thinkingConfig: { thinkingLevel: options.thinkingLevel ?? STORY_EXTRACTION_MODEL_PROFILES[model]!.thinkingConfig?.thinkingLevel ?? 'low' }
    };
    const price = PRICING[model];
    if (!price) fail(`no verified pricing for ${model}`);
    const reserve = maximumReservedCost(profile, price);
    const totals = { attempted: 0, passed: 0, missedFacts: 0, inventedFacts: 0, invalidResults: 0, issueMisses: 0, latencyMs: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0 };

    console.log(`\n${model} (${profile.thinkingConfig.thinkingLevel} thinking; ${price.verifiedAt} prices; ${price.source}; maximum next-call reserve $${reserve.toFixed(4)})`);
    for (const [index, entry] of narratives.entries()) {
      if (reservedSpend + reserve > options.maxSpendUsd) {
        console.log(`  stopped before request ${index + 1}: the maximum next-call reserve would exceed the cap`);
        break;
      }
      reservedSpend += reserve;
      totals.attempted++;
      const birthDate = entry.birthDate;
      if (typeof birthDate !== 'string') fail(`missing synthetic birthDate for ${entry.id}`);
      let usage: StoryExtractionUsage = { promptTokenCount: 0, candidatesTokenCount: 0, thinkingTokenCount: 0 };
      let generationLatency = 0;
      const record: Record<string, unknown> = { id: entry.id, birthDate, narrative: entry.narrative, expected: entry.expected, model, profile, promptVersion: STORY_EXTRACTION_PROMPT_VERSION, corpusVersion: corpus.version, evaluatedAt: new Date().toISOString() };
      const requestFetch: typeof fetch = async (input, init) => {
        const started = Date.now();
        if (String(input).endsWith(':generateContent')) record.request = JSON.parse(String(init?.body));
        const response = await fetch(input, init);
        if (String(input).endsWith(':generateContent') && response.ok) {
          const raw = await readBoundedProviderJson(response);
          record.response = raw;
          generationLatency = Date.now() - started;
          return Response.json(raw);
        }
        return response;
      };
      const config: ExtractorConfig = {
        apiKey: options.apiKey, model, profile, timeoutMs: 90_000, requestFetch,
        onUsage: (reportedUsage) => { usage = reportedUsage; }
      };
      try {
        const result = await extractStoryDraft({
          source: { kind: 'life_setup_text', text: entry.narrative }, categories: [], existing: { phases: [], events: [] },
          birthDate, currentDate: '2026-09-07', locale: entry.language, config
        });
        const metrics = evaluateNormalized(entry, result);
        record.result = result;
        record.metrics = metrics;
        totals.passed += Number(metrics.success);
        totals.missedFacts += metrics.missedFacts;
        totals.inventedFacts += metrics.inventedFacts;
        totals.invalidResults += metrics.invalidResults;
        totals.issueMisses += metrics.issueMisses;
        totals.latencyMs += generationLatency;
        console.log(`  ${entry.id}: ${metrics.success ? 'PASS' : 'FAIL'}; unmatched expectations ${metrics.missedFacts}, forbidden phrases ${metrics.inventedFacts}, item-count mismatch ${metrics.invalidResults}`);
      } catch (error: any) {
        record.error = error?.data?.code ?? 'unknown';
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
        record.usage = usage;
        record.generationLatencyMs = generationLatency;
        records.push(record);
        saveReport(reportDirectory, records);
      }
    }
    console.log(`  summary: ${totals.passed}/${totals.attempted} attempted cases passed; ${narratives.length - totals.attempted} skipped; unmatched expectations ${totals.missedFacts}; forbidden phrases ${totals.inventedFacts}; item-count mismatches or request errors ${totals.invalidResults}; issue misses ${totals.issueMisses}; generation ${totals.latencyMs}ms; input/output/thinking ${totals.inputTokens}/${totals.outputTokens}/${totals.thinkingTokens}`);
  }
  console.log(`\nEstimated billed usage: $${estimatedSpend.toFixed(4)}. This is based on reported tokens, not an invoice.`);
}

void run().catch((error) => fail(error instanceof Error ? error.message : String(error)));
