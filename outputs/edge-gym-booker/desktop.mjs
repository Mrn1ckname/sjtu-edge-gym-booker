// The desktop app sends only editable fields. Keep the rest of the configuration local.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateConfig } from './booker.mjs';
import { keys, forDay, enabledDays, dayLabels } from './weekly.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const student = 'd784ad7c-cb24-4282-afd6-a67aec68c675';
const air = '3b10ff47-7e83-4c21-816c-5edc257168c1';
const fok = '9096787a-bc53-430a-9405-57dc46bc9e83';
export const presets = [
  [student, '学生中心', '健身房'], [air, '气膜体育中心', '羽毛球'],
  [fok, '霍英东体育中心', '羽毛球'], [student, '学生中心', '台球'],
  [student, '学生中心', '钢琴'], [student, '学生中心', '排练厅'],
  [student, '学生中心', '交谊厅'], [student, '学生中心', '舞蹈']
].map(([id, venue, activityType]) => ({
  label: venue + ' · ' + activityType, activityType,
  bookingUrl: 'https://sports.sjtu.edu.cn/pc/#/apointmentDetails/1/' + id + '/%25E5%2585%25A8%25E9%2583%25A8/0'
}));

function snapshot(dir) {
  const file = path.join(dir, 'config.json');
  const fresh = !fs.existsSync(file);
  const raw = fs.readFileSync(fresh ? path.join(dir, 'config.example.json') : file, 'utf8');
  const config = JSON.parse(raw.replace(/^\uFEFF/, ''));
  if (fresh) config.dryRun = true;
  if (config.targetDate !== 'auto' || config.releaseAt !== 'auto') throw Error('当前为手动指定日期或开抢时间的配置。请先恢复自动日期与自动开抢。');
  const revision = createHash('sha256').update(String(fresh) + raw).digest('hex');
  return { file, fresh, config, revision };
}

const compact = list => (list ?? []).map(name => name.replace(/^场地(\d+)$/, '$1')).join('，');
function expand(text) {
  if (typeof text !== 'string' || text.length > 512) throw Error('场地列表过长。');
  return [...new Set(text.split(/[,，、]+/).map(s => s.trim()).filter(Boolean).map(name => {
    if (/^\d+$/.test(name)) {
      if (!/^[1-9]\d{0,2}$/.test(name)) throw Error('场地编号请填写 1 到 999 的整数。');
      return '场地' + name;
    }
    if (/^[\d\s.\-→]+$/.test(name)) throw Error('多个场地编号请用逗号分开。');
    return name;
  }))];
}
function checkWeek(config) {
  for (let i = 0; i < 7; i++) {
    const c = forDay(config, i);
    if (!enabledDays(config).includes(i)) continue;
    try {
      if (!c.activityType?.trim()) throw Error("请选择场馆与项目。");
      if (!c.timeSlots?.length) throw Error("请选择使用时段。");
      validateConfig(c);
      if (c.dryRun !== config.dryRun || c.releaseAt !== 'auto' || c.targetDate !== 'auto') {
        throw Error('单日设置与全局模式或自动日期冲突，请先检查原配置。');
      }
    } catch (err) { throw Error(dayLabels[i] + ' · ' + err.message); }
  }
}
function view({ fresh, revision, config }) {
  checkWeek(config);
  const days = enabledDays(config);
  const rows = [1,2,3,4,5,6,0].map(day => {
    const c = forDay(config, day);
    const preset = presets.findIndex(p => p.bookingUrl === c.bookingUrl && p.activityType === c.activityType);
    return { day, name: dayLabels[day], enabled: days.includes(day), preset, custom: c.activityType,
      slot: c.timeSlots.join('、'), preferred: compact(c.preferredCourts), excluded: compact(c.excludedCourts) };
  });
  return { fresh, revision, dryRun: config.dryRun, rows, choices: presets.map(p => p.label) };
}
export function loadPlan(dir = root) { return view(snapshot(dir)); }

export function savePlan(input, dir = root) {
  const state = snapshot(dir);
  const before = view(state);
  if (input.revision !== state.revision) throw Error('计划已经在别处改过，请关闭后重新打开再编辑。');
  if (typeof input.dryRun !== 'boolean' || !Array.isArray(input.rows) || input.rows.length !== 7) throw Error('计划不完整。');
  const { file, config } = state;
  config.dryRun = input.dryRun;
  config.enabledDays = [];
  for (const [i, row] of input.rows.entries()) {
    const old = before.rows[i];
    if (old.day !== row.day || typeof row.enabled !== 'boolean') throw Error('星期设置错误。');
    if (row.enabled) config.enabledDays.push(row.day);
    const key = keys[row.day];
    const changes = {};
    if (row.preset !== old.preset) {
      if (!Number.isInteger(row.preset) || !presets[row.preset]) throw Error('请选择场馆和项目。');
      const { bookingUrl, activityType } = presets[row.preset];
      Object.assign(changes, { bookingUrl, activityType });
    }
    if (row.slot !== old.slot) changes.timeSlots = [row.slot];
    if (row.preferred !== old.preferred) changes.preferredCourts = expand(row.preferred);
    if (row.excluded !== old.excluded) changes.excludedCourts = expand(row.excluded);
    if (Object.keys(changes).length) {
      config[key] = { ...config[key], ...changes };
      const updated = forDay(config, row.day);
      if (updated.preferredCourts.some(name => updated.excludedCourts?.includes(name))) {
        throw Error(old.name + ' 有场地同时填在优先和排除列表里。');
      }
    }
  }
  if (!config.enabledDays.length) throw Error("请至少启用一天。");
  checkWeek(config);
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(config, null, 2) + '\n', {flag:'wx'});
    if (snapshot(dir).revision !== input.revision) throw Error('计划已更新，请重新打开。');
    if (!state.fresh) fs.copyFileSync(file, file + '.bak');
    fs.renameSync(temp, file);
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  return loadPlan(dir);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const cmd = process.argv[2];
    if (cmd === 'load') console.log(JSON.stringify(loadPlan()));
    else if (cmd === 'save') console.log(JSON.stringify(savePlan(JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '')))));
    else throw Error('未知的设置操作。');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
