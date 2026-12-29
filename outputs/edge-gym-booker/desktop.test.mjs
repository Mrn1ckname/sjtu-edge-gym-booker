import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlan, savePlan } from './desktop.mjs';
import { applyWeekdayBooking, enabledDays, forDay } from './weekly.mjs';
import { scheduledSkipReason, courtOrder } from './booker.mjs';

const base = path.dirname(fileURLToPath(import.meta.url));
function project(t, overrides) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'weekly-plan-'));
  t.after(() => {
    for (const file of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir,file));
    fs.rmdirSync(dir);
  });
  const example = fs.readFileSync(path.join(base,'config.example.json'),'utf8');
  const file = path.join(dir,'config.json');
  fs.writeFileSync(path.join(dir,'config.example.json'), example);
  if (overrides) fs.writeFileSync(file, JSON.stringify({...JSON.parse(example), enabledDays:[1,2], bookingUrl:'https://sports.sjtu.edu.cn/test',activityType:'测试',timeSlots:['12:00-13:00'], ...overrides}));
  return { dir, file, read: () => JSON.parse(fs.readFileSync(file,'utf8')) };
}
test('免安装版首次打开为演练，不写文件，保存后才创建配置', t => {
  const {dir,file,read} = project(t);
  const p = loadPlan(dir);
  assert.equal(p.dryRun, true);
  assert.equal(fs.existsSync(file),false);
  assert.ok(p.rows.every(r=>!r.enabled && r.preset===-1 && !r.slot && !r.preferred && !r.excluded && !r.custom));
  assert.throws(()=>savePlan(p,dir));
  p.rows[0].enabled=true;
  assert.throws(()=>savePlan(p,dir));
  p.rows[0].preset=3;
  assert.throws(()=>savePlan(p,dir));
  p.rows[0].slot='13:00-14:00';
  const saved = savePlan(p,dir);
  assert.equal(saved.fresh,false);
  assert.equal(read().dryRun,true);
  assert.equal(saved.rows[0].slot,p.rows[0].slot);
  assert.equal(saved.rows[0].preset,3);
});
test('保留原周一、周四、自定义地址、多时段与进阶选项，防止两窗口覆盖',t=>{
  const {dir,file,read}=project(t,{
    mondayBooking:{timeSlots:['09:00-10:00']}, thursdayBooking:{timeSlots:['11:00-12:00']},
    sundayBooking:{bookingUrl:'https://sports.sjtu.edu.cn/special', activityType:'测试', timeSlots:['07:00-08:00','08:00-09:00']},
    sameCourt:false, flag:100
  });
  const old=read();
  const p=loadPlan(dir);
  assert.equal(p.rows[6].preset,-1);
  assert.equal(p.rows[0].slot,'09:00-10:00');
  assert.equal(p.rows[3].slot,'11:00-12:00');
  p.rows[1].slot='19:00-20:00';
  savePlan(p,dir);
  const c = read();
  for(const key of Object.keys(old)) assert.deepEqual(c[key],old[key]);
  assert.deepEqual(c.tuesdayBooking.timeSlots,['19:00-20:00']);
  assert.deepEqual(JSON.parse(fs.readFileSync(file+'.bak')),old);
  assert.throws(()=>savePlan(p,dir), /别处/);
});
test('周六切换羽毛球和场地偏好，启用周三，关闭周日，开抢时间仍保持北京时间',t=>{
  const {dir,read} = project(t);
  const p=loadPlan(dir);
  p.rows[5].enabled=true;
  p.rows[5].slot='13:00-14:00';
  p.rows[5].preset=2;
  p.rows[5].preferred='10，9、8, 10';
  p.rows[5].excluded='1,2';
  p.rows[2].enabled=true;
  p.rows[2].slot='12:00-13:00';
  p.rows[2].preset=0;
  p.rows[6].enabled=false;
  savePlan(p,dir);
  const c=read();
  const sat=applyWeekdayBooking(c,new Date('2026-11-06T16:00Z'));
  assert.equal(sat.activityType,'羽毛球');
  assert.match(sat.bookingUrl,/9096787a/);
  assert.deepEqual(sat.preferredCourts,['场地10','场地9','场地8']);
  assert.deepEqual(sat.excludedCourts,['场地1','场地2']);
  assert.equal(forDay(c,1).activityType,'');
  const at = (now,targetDate) => scheduledSkipReason({...c,targetDateMode:'auto',targetDate},new Date(now));
  assert.equal(at('2026-11-04T04:00:00Z','2026-11-11'),null);
  assert.match(at('2026-11-08T04:00:00Z','2026-11-15'),/周日/);
  assert.match(at('2026-11-04T04:03:00Z','2026-11-11'),/截止/);
  assert.match(at('2026-11-04T03:59:44Z','2026-11-11'),/尚未/);
});
test('错误配置均不写入原计划',t=>{
  const {dir,read}=project(t,{dryRun:true});
  const before=read();
  for (const change of [p=>p.rows.forEach(r=>r.enabled=false), p=>p.rows[0].slot='08:30-09:30',
    p=>p.rows[2].preset=99, p=>{p.rows[6].preferred='3';p.rows[6].excluded='3'}, p=>p.rows[1].preferred='1 2',
    p=>p.rows[6].day=6, p=>p.dryRun='false']) {
    const p=loadPlan(dir);
    change(p);
    assert.throws(()=>savePlan(p,dir));
    assert.deepEqual(read(),before);
  }
  assert.throws(()=>enabledDays({enabledDays:[1,1]}));
});
test('场地1不匹配10和11，排除名称关键词仍生效',()=>{
  const list=['场地10','场地1（有窗）','场地11','场地2（无钢琴）'];
  assert.deepEqual(courtOrder(list,['场地1'],['无钢琴']),[1,0,2]);
  assert.deepEqual(courtOrder(list,['场地11'],['场地1']),[2,0,3]);
});
test('Windows 安装脚本只预览，按所选星期安排并优先使用随包环境',{skip:process.platform!=='win32'},t=>{
  const {dir}=project(t,{enabledDays:[3,6]});
  const script=path.join(dir,'install-schedule.ps1');
  fs.copyFileSync(path.join(base,'install-schedule.ps1'),script);
  fs.writeFileSync(path.join(dir,'node.exe'),'');
  const result=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',script,'-Preview'],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const preview=JSON.parse(result.stdout);
  assert.equal(preview.Days,'Wednesday,Saturday');
  assert.equal(preview.Time,'11:59:45');
  assert.match(preview.Node,/weekly-plan-.*node.exe$/);
  assert.match(preview.Arguments,/booker.mjs" --scheduled$/);
});
