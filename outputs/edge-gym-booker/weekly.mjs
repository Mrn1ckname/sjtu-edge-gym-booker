export const dayLabels = ['周日','周一','周二','周三','周四','周五','周六'];
export const keys = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].map(s => s+'Booking');
export function enabledDays(config) {
  const days = config.enabledDays === undefined ? [0,1,2,4,5,6] : config.enabledDays;
  if (!Array.isArray(days) || !days.length || days.some(d => !Number.isInteger(d) || d < 0 || d > 6)
      || new Set(days).size !== days.length) throw Error('请至少选择一天，星期不能重复。');
  return days;
}

export function forDay(config, day) {
  const overrides = config[keys[day]];
  if (!overrides) return config;
  return { ...config, ...overrides, enabledDays: config.enabledDays };
}

export function applyWeekdayBooking(config, now = new Date()) {
  return forDay(config, new Date(now.getTime() + 8 * 3600000).getUTCDay());
}
