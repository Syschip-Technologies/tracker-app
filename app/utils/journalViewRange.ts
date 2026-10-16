export const startOfMonthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`;
export const endOfMonthKey = (y: number, m: number) => {
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
};
export const minDateKey = (a: string, b: string) => (a <= b ? a : b);

/** The day range the Journal page shows for a period: one month (mobile list, web months) or one year, never past today. */
export function journalViewRange(input: { year: number; month: number; today: string; monthView: boolean }) {
  const { year, month, today, monthView } = input;
  return monthView
    ? { from: startOfMonthKey(year, month), to: minDateKey(endOfMonthKey(year, month), today) }
    : { from: `${year}-01-01`, to: minDateKey(`${year}-12-31`, today) };
}
