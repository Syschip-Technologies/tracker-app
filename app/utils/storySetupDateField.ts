import { ref, type Ref } from 'vue';
import { isValidStoryDateValue, type StoryDateInput, type StoryDatePrecision } from '~~/lib/domain/storyDates';

/** State transitions used by the date editor. Kept outside the SFC so its exact interaction contract is testable. */
export function createStorySetupDateFieldController(model: Ref<StoryDateInput | null>) {
  const selectedPrecision = ref<StoryDatePrecision>(model.value?.precision ?? 'year');
  const localYear = ref(model.value?.precision === 'year' ? model.value.value : '');
  const localMonth = ref(model.value?.precision === 'month' ? model.value.value : '');
  const localDay = ref(model.value?.precision === 'day' ? model.value.value : '');
  const fieldIssue = ref<string | null>(null);
  let internalSync = false;

  const emitModel = (value: string | null, precision: StoryDatePrecision) => {
    internalSync = true;
    model.value = value && isValidStoryDateValue(value, precision)
      ? { value, precision }
      : null;
    queueMicrotask(() => { internalSync = false; });
  };

  const syncFromModel = (next: StoryDateInput | null) => {
    if (internalSync) return;
    selectedPrecision.value = next?.precision ?? selectedPrecision.value;
    localYear.value = next?.precision === 'year' ? next.value : '';
    localMonth.value = next?.precision === 'month' ? next.value : '';
    localDay.value = next?.precision === 'day' ? next.value : '';
    fieldIssue.value = null;
  };

  const onYearInput = (raw: unknown) => {
    const value = String(raw ?? '').trim();
    localYear.value = value;
    if (!value) {
      fieldIssue.value = null;
      emitModel(null, 'year');
    } else if (isValidStoryDateValue(value, 'year')) {
      fieldIssue.value = null;
      emitModel(value, 'year');
    } else {
      fieldIssue.value = value.length < 4 ? 'Enter a 4-digit year' : 'Invalid year';
      emitModel(null, 'year');
    }
  };

  const onMonthInput = (raw: unknown) => {
    const value = String(raw ?? '').trim();
    localMonth.value = value;
    if (!value) {
      fieldIssue.value = null;
      emitModel(null, 'month');
    } else if (isValidStoryDateValue(value, 'month')) {
      fieldIssue.value = null;
      emitModel(value, 'month');
    } else {
      fieldIssue.value = 'Incomplete month';
      emitModel(null, 'month');
    }
  };

  const onDayInput = (raw: unknown) => {
    const value = String(raw ?? '').trim();
    localDay.value = value;
    if (!value) {
      fieldIssue.value = null;
      emitModel(null, 'day');
    } else if (isValidStoryDateValue(value, 'day')) {
      fieldIssue.value = null;
      emitModel(value, 'day');
    } else {
      fieldIssue.value = 'Incomplete date';
      emitModel(null, 'day');
    }
  };

  const onPrecisionChange = (precision: StoryDatePrecision) => {
    const previous = selectedPrecision.value;
    selectedPrecision.value = precision;
    if (previous === precision) return;

    if (precision === 'year') {
      const candidate = (localDay.value || localMonth.value || localYear.value).slice(0, 4);
      localYear.value = candidate;
      if (isValidStoryDateValue(candidate, 'year')) {
        fieldIssue.value = null;
        emitModel(candidate, 'year');
      } else {
        fieldIssue.value = 'Enter a 4-digit year';
        emitModel(null, 'year');
      }
      return;
    }

    if (precision === 'month' && previous === 'day') {
      const candidate = localDay.value.slice(0, 7);
      localMonth.value = candidate;
      if (isValidStoryDateValue(candidate, 'month')) {
        fieldIssue.value = null;
        emitModel(candidate, 'month');
      } else {
        fieldIssue.value = 'Incomplete month';
        emitModel(null, 'month');
      }
      return;
    }

    if (precision === 'month') {
      localMonth.value = '';
      fieldIssue.value = 'Choose a month';
      emitModel(null, 'month');
      return;
    }

    localDay.value = '';
    fieldIssue.value = 'Choose a date';
    emitModel(null, 'day');
  };

  const clearToUnknown = () => {
    localYear.value = '';
    localMonth.value = '';
    localDay.value = '';
    fieldIssue.value = null;
    emitModel(null, selectedPrecision.value);
  };

  return {
    selectedPrecision, localYear, localMonth, localDay, fieldIssue,
    syncFromModel, onYearInput, onMonthInput, onDayInput, onPrecisionChange, clearToUnknown
  };
}
