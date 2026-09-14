# T0028 extraction evaluation corrections

The earlier 4/12 low and 1/12 medium scores were not reliable model comparisons. Captured responses confirmed both extraction-contract failures and scorer failures.

## Findings and corrections

- The provider schema required only kind/title. Valid JSON could omit known dates/end states and most of the history. The versioned v2 prompt now explicitly requests complete coverage and field semantics; the schema requires nullable date/end-state fields and issues. Date descriptions specify YYYY / YYYY-MM / YYYY-MM-DD, preventing padded dates from being rejected downstream. Existing semantic validation remains authoritative.
- The scorer selected the first matching title. In the career example it matched an Austin move instead of the correctly dated Austin condo. Matching now checks all candidates and descriptions, with one-to-one assignments and exact date precision checks. Failures name the mismatched expectation.
- Added explicit null-date and approximate-date assertions. Restored the retirement case's original unconstrained start: its stated 34-year duration and retirement date provide an anchor, unlike unanchored childhood ages. Broadened only the dense-story and Spanish count ceilings after inspecting the additional supported phases/milestones (7 and 6 items respectively).
- Google returns thoughtsTokenCount, not thinkingTokenCount. Fixed mapping and regression coverage; previous cost estimates understated thinking usage. Thought-summary parts are excluded from response JSON parsing.
- The synthetic CLI saves private temporary Markdown/JSON reports after each case, including exact request/schema, response, normalized draft, expectations and reasons. Headers/keys are excluded. Offline replay permits rescoring without paid calls. Production content logging is unchanged.

## Evidence and limits

An instrumented original-contract low run scored 2/12. The v2 low run scored 11/12 with the old scorer; the correctly returned condo was its only unmatched expectation. After correcting scoring, both low and medium captured runs pass all 12 cases.

- Low: 6,570 input, 7,617 response, 586 thinking tokens; estimated $0.0357; 43.9 seconds total generation.
- Medium: 6,570 input, 6,680 response, 19,959 thinking tokens; estimated $0.1048; 98.5 seconds total generation.
- The focused suite passes 55 tests, including scorer matching/precision/uncertainty, required date fields, provider usage mapping and thought-part handling.

Retain low as the production default. These are single runs of a small, now-inspected synthetic text corpus, not proof of universal correctness or independent held-out evaluation. Forbidden-phrase matches do not measure all hallucinations. Physical-device/audio qualification remains separate. No deployment or production enablement was performed.

References: [Generate Content API and usage fields](https://ai.google.dev/api/generate-content), [structured output guidance](https://ai.google.dev/gemini-api/docs/generate-content/structured-output). Existing responseMimeType/responseSchema calls were accepted; replacing the API or SDK was not necessary to fix the observed failures.
