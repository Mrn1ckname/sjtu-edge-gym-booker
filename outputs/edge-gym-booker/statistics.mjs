import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const day = 86400000;
const runPattern = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-run\.jsonl$/;
const labels = {
  'payment-ready': '到达支付页', booked: '个人订单预订成功', confirmed: '已下单，支付页未确认',
  conflict: '已有订单待核对', unknown: '提交结果未知', rejected: '提交被拒',
  captcha: '需要人工验证', 'dry-run': '演练完成', 'run-error': '运行异常',
  'run-cutoff': '截止未完成', interrupted: '记录中断或运行中', skipped: '跳过'
};
const seconds = ms => ms == null ? '—' : (ms / 1000).toFixed(2) + '秒';
const chinaTime = iso => new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0,19).replace('T',' ');

// 仅提取固定字段。按请求编号关联返回值，迟到的响应可能已被记到下一轮。
export function summarize(events) {
  const start = events.find(e => e.event === 'run-start');
  if (!start) return null;
  const started = Date.parse(start.at);
  const release = start.releaseAt ? Date.parse(start.releaseAt) :
    start.scheduled ? Date.parse(start.targetDate + 'T12:00:00+08:00') - 7 * day : started;
  const since = e => e ? Date.parse(e.at) - release : null;
  const first = type => events.find(e => e.event === type);
  const attempts = events.filter(e => e.event === 'attempt-start').length;
  const requests = new Map();
  const flags = new Set();
  const counts = { network: 0, throttle: 0, timeout: 0, unavailable: 0, missingDate: 0, auth: 0 };
  let authMs = 0, authStart, slowDefaultMs = 0, slowTargetMs = 0;
  for (const e of events) {
    if (e.event === 'request' && e.method === 'POST' && e.url === 'https://sports.sjtu.edu.cn/venue/personal/ConfirmOrder') {
      requests.set(e.id, { atMs: since(e), elapsedMs: null, code: null, http: null });
    }
    const item = requests.get(e.id);
    if (item && e.event === 'response') {
      item.http = e.status;
      item.elapsedMs = e.elapsedMs;
    }
    if (item && e.event === 'response-result' && /^-?\d{1,6}$/.test(e.code)) {
      item.code = String(e.code);
      item.elapsedMs = since(e) - item.atMs;
    }
    if (e.event === 'auth-recovery-start') { counts.auth++; authStart = Date.parse(e.at); }
    if (authStart && ['auth-recovery-complete','auth-recovery-error'].includes(e.event)) {
      authMs += Date.parse(e.at) - authStart;
      authStart = null;
    }
    if (e.event === 'grid-response' && e.attempt && e.courts?.some(c => c.slots?.length)) {
      if (e.date === start.targetDate) slowTargetMs = Math.max(slowTargetMs, e.elapsedMs);
      else slowDefaultMs = Math.max(slowDefaultMs, e.elapsedMs);
    }
    if (e.event === 'request-failed' && /NETWORK|CONNECTION|TIMED_OUT|INTERNET|NAME_NOT_RESOLVED/.test(e.error)) counts.network++;
    if (e.event === 'date-not-released') counts.missingDate++;
    if (e.event === 'attempt-error') {
      if (/点击速度过快|请求过快|操作过快|频繁|限流|HTTP 429/.test(e.message)) counts.throttle++;
      if (/Timeout|超时/.test(e.message)) counts.timeout++;
      if (/暂无可选|没有找到同时满足/.test(e.message)) counts.unavailable++;
    }
    if (e.event === 'late-default-grid') flags.add('当天数据晚到，已重查目标日期');
    if (e.event === 'order-lookup-error') flags.add('个人订单查询未完成');
  }
  const submissions = [...requests.values()];
  const outcome = first('run-result')?.outcome || events.findLast(e => e.event === 'submit-result')?.outcome;
  const accepted = submissions.find(s => s.code === '0' && s.http >= 200 && s.http < 300);
  const confirmation = events.find(e => e.event === 'order-api-result' && e.outcome === 'order-confirmed');
  const confirmed = accepted || confirmation;
  const conflict = submissions.some(s => s.code === '301') || ['order-review','order-conflict'].includes(outcome);
  const unknown = submissions.some(s => s.code == null && !(s.http >= 400));
  let result = first('run-skipped') ? 'skipped' : first('run-cutoff') ? 'run-cutoff' :
    first('run-error') ? 'run-error' : 'interrupted';
  if (['payment-ready', 'booked', 'captcha', 'dry-run'].includes(outcome)) result = outcome;
  else if (confirmed || outcome === 'payment-timeout') result = 'confirmed';
  else if (conflict) result = 'conflict';
  else if (unknown || outcome === 'submission-unknown') result = 'unknown';
  else if (submissions.length) result = 'rejected';
  if (accepted && submissions.indexOf(accepted) < submissions.length - 1) flags.add('下单成功后仍有重复提交');
  if (result === 'confirmed') flags.add('请到个人订单核对支付状态');
  if (counts.throttle) flags.add('网站提示操作过快');
  if (counts.network) flags.add('网络请求中断');
  if (counts.timeout) flags.add('页面或接口等待超时');
  if (counts.missingDate) flags.add('日期列表未出现目标日');
  if (counts.unavailable) flags.add('目标时段无可选场地');
  if (submissions.some(s => s.code === '888')) flags.add('网站返回人数已满');
  if (slowDefaultMs >= 3000) flags.add('当天网格响应慢，最长' + seconds(slowDefaultMs));
  if (slowTargetMs >= 3000) flags.add('目标网格响应慢，最长' + seconds(slowTargetMs));
  if (events.some(e => e.event === 'run-error' && e.stage === 'launch')) flags.add('浏览器启动失败');
  if (events.some(e => e.event === 'run-error' && /登录|密码|人工验证/.test(e.message))) flags.add('登录未完成，请检查校内登录状态');
  if (authStart || events.some(e => e.event === 'auth-recovery-error')) flags.add('登录恢复遇到异常');
  if (since(first('preload-ready')) > 0) flags.add('开抢后才完成预加载');
  if (submissions[0]?.atMs > 20000) flags.add('首次提交超过20秒');
  if (attempts && !submissions.length && !start.dryRun) flags.add('未发出下单请求');
  if (result === 'unknown') flags.add('下单响应缺失，请核对个人订单');
  if (result === 'conflict') flags.add('个人订单与本次预约可能冲突');
  if (first('run-error')) flags.add('脚本异常结束');
  if (first('run-cutoff')) flags.add('已到预约截止时间');
  const paymentMs = since(events.find(e => ['submit-result','run-result'].includes(e.event) && e.outcome === 'payment-ready'));
  const confirmedMs = accepted ? accepted.atMs + accepted.elapsedMs : since(confirmation);
  if (confirmedMs != null && paymentMs != null && paymentMs - confirmedMs > 10000) flags.add('下单后等待收银台' + seconds(paymentMs - confirmedMs));
  return {
    start: start.at, scheduled: !!start.scheduled, dryRun: !!start.dryRun,
    activity: start.activity, targetDate: start.targetDate, slots: start.timeSlots,
    result, attempts, counts, authMs, slowDefaultMs, slowTargetMs, preloadMs: since(first('preload-ready')),
    firstGridMs: since(first('grid-ready')), firstSubmitMs: submissions[0]?.atMs ?? null,
    confirmedMs, paymentMs, submissions, flags: [...flags]
  };
}

function readEvents(file) {
  const events = [];
  for (const line of fs.readFileSync(file,'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { events.push(JSON.parse(line)); } catch { /* 进程被关闭时可能只写出半行 */ }
  }
  return events;
}

export function archiveRun(file, directory = path.join(root, 'statistics')) {
  const summary = summarize(readEvents(file));
  if (!summary) return null;
  fs.mkdirSync(directory, {recursive: true});
  if (fs.lstatSync(directory).isSymbolicLink()) throw Error('统计目录路径异常');
  const target = path.join(directory, path.basename(file, '.jsonl') + '.json');
  const temp = target + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(summary, null, 2) + '\n');
  fs.renameSync(temp, target);
  return summary;
}

// 每日清理原日志前补录中断的运行，保留期按实际启动时间计算。
export function maintainHistory(base = root, now = Date.now()) {
  const logs = path.join(base, 'logs'), directory = path.join(base, 'statistics');
  const cutoff = now - 90 * day;
  if (fs.existsSync(logs) && !fs.lstatSync(logs).isSymbolicLink()) {
    for (const name of fs.readdirSync(logs).filter(name => runPattern.test(name))) {
      const file = path.join(logs, name);
      if (fs.lstatSync(file).isFile()) archiveRun(file, directory);
    }
  }
  if (!fs.existsSync(directory)) return [];
  if (fs.lstatSync(directory).isSymbolicLink()) throw Error('统计目录路径异常');
  const history = [];
  for (const name of fs.readdirSync(directory).filter(name => name.endsWith('.json') && runPattern.test(name + 'l'))) {
    const file = path.join(directory, name);
    if (!fs.lstatSync(file).isFile()) continue;
    let summary;
    try { summary = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { console.error('跳过无法读取的统计文件', name); continue; }
    if (Date.parse(summary.start) < cutoff) fs.unlinkSync(file);
    else history.push(summary);
  }
  return history.sort((a,b) => b.start.localeCompare(a.start));
}

export function describe(s) {
  const times = '目标场地加载完成 ' + seconds(s.firstGridMs) + '，首次提交 ' + seconds(s.firstSubmitMs) +
    '，下单成功 ' + seconds(s.confirmedMs) + '，支付页 ' + seconds(s.paymentMs);
  return chinaTime(s.start) + ' ' + s.activity + ' ' + s.targetDate + ' ' + s.slots.join('、') +
    (s.dryRun ? ' [演练]' : '') + '  ' + labels[s.result] + '\n  ' + times +
    '\n  登录恢复 ' + s.counts.auth + ' 次（' + seconds(s.authMs) + '），查场 ' + s.attempts +
    ' 轮，提交 ' + s.submissions.length + ' 次' + (s.flags.length ? '\n  ' + s.flags.join('，') : '');
}

export function report(history) {
  const real = history.filter(s => !s.dryRun && s.scheduled && s.result !== 'skipped');
  const rows = ['近90天定时预约（北京时间，耗时从开抢算起，— 表示没有记录）'];
  for (const activity of new Set(real.map(s => s.activity))) {
    const runs = real.filter(s => s.activity === activity);
    const count = fn => runs.filter(fn).length;
    const accepted = count(s => s.confirmedMs != null);
    const median = key => {
      const values = runs.map(s => s[key]).filter(Number.isFinite).sort((a,b) => a-b);
      if (!values.length) return '—';
      const mid = Math.floor(values.length / 2);
      return seconds(values.length % 2 ? values[mid] : (values[mid-1] + values[mid]) / 2);
    };
    rows.push(activity + '共 ' + runs.length + ' 次，接口确认下单 ' + accepted + ' 次（' +
      Math.round(100 * accepted / runs.length) + '%），到支付页 ' + count(s => s.result === 'payment-ready') +
      ' 次，20秒内提交 ' + count(s => s.firstSubmitMs != null && s.firstSubmitMs <= 20000) + ' 次');
    rows.push('  耗时中位数（仅有记录的场次）  场地就绪 ' + median('firstGridMs') +
      '，首次提交 ' + median('firstSubmitMs') + '，确认下单 ' + median('confirmedMs'));
  }
  rows.push('支付页记录只表示已进入收银台。付款结果请查看个人订单。');
  for (const s of history) {
    rows.push('\n' + (s.scheduled ? '' : '[手动] ') + describe(s));
    if (s.submissions.length) rows.push('  每次提交（开抢后 / 响应耗时 / 业务码）\n  ' +
      s.submissions.map(r => [seconds(r.atMs), seconds(r.elapsedMs), r.code ?? '未知'].join(' / ')).join('\n  '));
  }
  if (!history.length) rows.push('暂无预约记录。');
  return rows.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(report(maintainHistory()));
}
