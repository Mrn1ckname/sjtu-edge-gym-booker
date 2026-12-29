import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { dayLabels, enabledDays, forDay } from './weekly.mjs';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const ui = createInterface({ input: process.stdin, output: process.stdout });
async function choice(prompt, options) {
  for (;;) {
    const answer = (await ui.question(prompt)).trim();
    if (options.includes(answer)) return answer;
    console.log('请输入提示中的选项。');
  }
}
function run(program, args) {
  const result = spawnSync(program, args, { stdio: 'inherit' });
  if (result.error || result.status !== 0) throw Error('上一步未完成，请查看上方提示，解决后重新运行设置。');
}
try {
  const exists = fs.existsSync('config.json');
  const config = JSON.parse(fs.readFileSync(exists ? 'config.json' : 'config.example.json', 'utf8').replace(/^\uFEFF/, ''));
  const expected = JSON.parse(fs.readFileSync('package.json','utf8')).dependencies['playwright-core'];
  const installed = 'node_modules/playwright-core/package.json';
  if (!fs.existsSync(installed) || JSON.parse(fs.readFileSync(installed,'utf8')).version !== expected) {
    run('powershell.exe',['-NoProfile','-Command','npm.cmd ci; exit $LASTEXITCODE']);
  }
  if (!enabledDays(config).length) {
    const { presets } = await import('./desktop.mjs');
    const days = (await ui.question('输入要预约的星期数字，周一至周日用 1 至 7 表示，例如 25 表示周二和周五：')).trim();
    if (!/^[1-7]+$/.test(days)) throw Error('请先选择星期。');
    config.enabledDays = [...new Set([...days].map(d=>Number(d)%7))];
    presets.forEach((v,i)=>console.log(i+1,v.label));
    const id = await choice('请选择场馆编号：', presets.map((_,i)=>String(i+1)));
    const { bookingUrl, activityType } = presets[Number(id)-1];
    Object.assign(config,{bookingUrl,activityType});
  }
  const days = enabledDays(config);
  console.log('默认时段为 ' + config.timeSlots.join('、') + '。单独设置的日期沿用自己的时段。');
  for (;;) {
    const hour = (await ui.question('输入开始小时（7 至 21，例如 17 表示17到18点），直接回车保留：')).trim();
    if (!hour && config.timeSlots.length) break;
    if (/^(?:[789]|1\d|2[01])$/.test(hour)) {
      config.timeSlots = [hour.padStart(2,'0') + ':00-' + String(Number(hour)+1).padStart(2,'0') + ':00'];
      break;
    }
  }
  const mode = await choice('选择 1 演练（只选场）或 2 真实提交订单：', ['1','2']);
  config.dryRun = mode === '1';
  console.log('默认时段 ' + config.timeSlots.join('、') + '，模式 ' + (config.dryRun ? '演练' : '真实预约'));
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const c = forDay(config, day);
    console.log(dayLabels[day] + ' ' + (days.includes(day) ? c.activityType + ' ' + c.timeSlots.join('、') : '休息'));
  }
  if (await choice('输入 1 保存并继续，或 0 退出：',['1','0']) === '1') {
    fs.writeFileSync('config.json.tmp', JSON.stringify(config,null,2)+'\n');
    fs.renameSync('config.json.tmp','config.json');
    run(process.execPath,['booker.mjs','--check-config']);
    const login = await choice('输入 1 打开 Edge 登录（首次使用请选择），或 0 使用已有登录：',['1','0']);
    if (login === '1') {
      ui.pause();
      run(process.execPath,['booker.mjs','--login']);
      ui.resume();
    }
    if (await choice('输入 1 安装或更新定时任务，或 0 跳过：',['1','0']) === '1') {
      run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File','install-schedule.ps1']);
    }
    console.log('设置完成。');
  }
} catch (err) { console.error(err.message); process.exitCode = 1; }
finally { ui.close(); }
