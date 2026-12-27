import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { summarize, maintainHistory, report } from './statistics.mjs';

const noon = Date.parse('2026-12-25T04:00:00Z');
const event = (ms, type, fields = {}) => ({ at: new Date(noon + ms).toISOString(), event: type, ...fields });
const start = event(-12000, 'run-start', { scheduled: true, targetDate: '2027-01-01', activity: '健身房',
  timeSlots: ['17:00-18:00'], dryRun: false, bookingUrl: 'secret' });
const request = { method: 'POST', url: 'https://sports.sjtu.edu.cn/venue/personal/ConfirmOrder' };
test('跨轮迟到的成功响应按请求编号统计，冲突拒绝不能覆盖已创建订单', () => {
  const s = summarize([start, event(0,'attempt-start'), event(4000,'grid-ready'),
    event(6100,'request',{ ...request, id: 1 }), event(6200,'submit-result',{outcome:'submit-error'}),
    event(6500,'attempt-start'), event(6900,'response',{id:1,status:200}),
    event(7000,'response-result',{id:1,code:'0',message:'secret'}),
    event(9000,'request',{...request,id:2}),event(9300,'response-result',{id:2,code:'301'}),
    event(9400,'attempt-error',{message:'点击速度过快'}),event(9500,'request-failed',{error:'net::ERR_NETWORK_CHANGED'})]);
  assert.equal(s.result, 'confirmed');
  assert.equal(s.firstGridMs,4000);
  assert.equal(s.firstSubmitMs,6100);
  assert.equal(s.confirmedMs,7000);
  assert.equal(s.submissions[0].elapsedMs,900);
  assert.equal(s.counts.throttle,1);
  assert.equal(s.counts.network,1);
  assert.ok(s.flags.includes('下单成功后仍有重复提交'));
  assert.ok(!JSON.stringify(s).includes('secret'));
  assert.match(report([s, {...s,dryRun:true},{...s,scheduled:false}]), /健身房共 1 次/);
});
test('同一运行重复导入、末行残缺、原日志清理和90天过期', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'sjtu-stats-'));
  t.after(() => fs.rmSync(base,{ recursive:true, force:true }));
  fs.mkdirSync(path.join(base,'logs'));
  const file = path.join(base,'logs','2026-12-25T03-59-48-000Z-run.jsonl');
  fs.writeFileSync(file,JSON.stringify(start)+'\n{"partial":');
  assert.equal(maintainHistory(base,noon).length,1);
  assert.equal(maintainHistory(base,noon).length,1);
  fs.unlinkSync(file);
  const expires = Date.parse(start.at) + 90 * 86400000;
  assert.equal(maintainHistory(base,expires).length,1);
  assert.equal(maintainHistory(base,expires+1).length,0);
  assert.deepEqual(fs.readdirSync(path.join(base,'statistics')),[]);
});
test('无名额、演练和提交结果未知可区分', () => {
  const none = summarize([start,event(0,'attempt-start'),event(2000,'attempt-error',{message:'暂无可选场地'}),event(180000,'run-cutoff')]);
  assert.equal(none.counts.unavailable,1);
  assert.equal(none.result,'run-cutoff');
  assert.equal(summarize([start,event(100,'request',{id:1,...request})]).result,'unknown');
  assert.equal(summarize([{...start,dryRun:true},event(200,'run-result',{outcome:'dry-run'})]).result,'dry-run');
});
