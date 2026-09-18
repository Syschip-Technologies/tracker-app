import { ref, type Ref } from 'vue';
import { isValidStoryDateValue, type StoryDateInput, type StoryDatePrecision } from '~~/lib/domain/storyDates';

/** State transitions used by the date editor. Kept outside the SFC so its exact interaction contract is testable. */
export function createStorySetupDateFieldController(model: Ref<StoryDateInput | null>) {
  const selectedPrecision = ref<StoryDatePrecision>(model.value?.precision ?? 'day');
  const localMonth = ref(model.value
    ? model.value.precision === 'month' ? model.value.value : model.value.value.slice(0, 7)
    : '');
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
    localMonth.value = next
      ? next.precision === 'month' ? next.value : next.value.slice(0, 7)
      : '';
    localDay.value = next?.precision === 'day' ? next.value : '';
    fieldIssue.value = null;
  };

  const onDateInput = (raw: unknown) => {
    const value = String(raw ?? '').trim();
    if (selectedPrecision.value === 'month') {
      localMonth.value = value;
      if (!value) {
        fieldIssue.value = null;
        emitModel(null, 'month');
      } else if (isValidStoryDateValue(value, 'month')) {
        fieldIssue.value = null;
        emitModel(value, 'month');
      } else {
        fieldIssue.value = 'Choose a valid month';
        emitModel(null, 'month');
      }
      return;
    }

    localDay.value = value;
    if (!value) {
      fieldIssue.value = null;
      emitModel(null, 'day');
    } else if (isValidStoryDateValue(value, 'day')) {
      localMonth.value = value.slice(0, 7);
      fieldIssue.value = null;
      emitModel(value, 'day');
    } else {
      fieldIssue.value = 'Choose a valid date';
      emitModel(null, 'day');
    }
  };

  const onPrecisionChange = (precision: StoryDatePrecision) => {
    const previous = selectedPrecision.value;
    selectedPrecision.value = precision;
    if (previous === precision) return;

    if (precision === 'month') {
      const candidate = localDay.value.slice(0, 7) || localMonth.value;
      localMonth.value = candidate;
      if (isValidStoryDateValue(candidate, 'month')) {
        fieldIssue.value = null;
        emitModel(candidate, 'month');
      } else {
        fieldIssue.value = 'Choose a month';
        emitModel(null, 'month');
      }
      return;
    }

    if (isValidStoryDateValue(localDay.value, 'day')) {
      fieldIssue.value = null;
      emitModel(localDay.value, 'day');
      return;
    }
    localDay.value = '';
    fieldIssue.value = 'Choose a day';
    emitModel(null, 'day');
  };

  const clearToUnknown = () => {
    localMonth.value = '';
    localDay.value = '';
    fieldIssue.value = null;
    emitModel(null, selectedPrecision.value);
  };

  return {
    selectedPrecision, localMonth, localDay, fieldIssue,
    syncFromModel, onDateInput, onPrecisionChange, clearToUnknown
  };
}
