import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { lookupOrder } from './order-recovery.mjs';
import { submitOrder, dismissBookingNotice, waitForPaymentInterface, isRetryableBeforeSubmission } from './booker.mjs';

// 所有网络请求均在本地拦截；不使用个人配置或登录文件。
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext();
let code = 888, message = '场地预定人数已满', submitted = 0;
await context.route('**/*', async route => {
  if (new URL(route.request().url()).pathname === '/venue/personal/ConfirmOrder') {
    submitted++;
    if (code === 0) await new Promise(resolve => setTimeout(resolve, 800));
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code, msg: message }) });
  } else await route.fulfill({ contentType: 'text/html', body: '<body></body>' });
});
const page = await context.newPage();
const config = { targetDate: '2026-11-09', activityType: '健身房', dryRun: false, paymentTimeoutMs: 18000 };
const picks = [{ courtName: '场地1', slot: '17:00-18:00' }];
async function fixture(checked = true) {
  await page.goto('https://sports.sjtu.edu.cn/fixture');
  await page.setContent(`<div class="topDiv"><div class="texts"><h3>学生中心</h3></div></div>
    <button id="orders">我的订单</button><div role="tab" aria-selected="true" id="tab-2026-11-09">11月9日</div>
    <div>2026-11-09 场地1 17:00-18:00</div><button id="order">立即下单</button>
    <div class="el-dialog" style="display:none;position:fixed;inset:0;background:white">
    本人已认真阅读<label class="el-checkbox"><input type="checkbox" ${checked ? 'checked' : ''}>同意</label>
    <button id="back">上一步</button><button id="submit">提交订单</button></div>`);
  await page.evaluate(() => {
    const dialog = document.querySelector('.el-dialog');
    document.querySelector('#order').onclick = () => dialog.style.display = 'block';
    document.querySelector('#back').onclick = () => dialog.style.display = 'none';
    document.querySelector('#submit').onclick = async () => {
      if (!document.querySelector('input').checked) return;
      const body = await fetch('/venue/personal/ConfirmOrder', { method: 'POST' }).then(r => r.json());
      // 模拟不显示错误提示、弹窗仍保留，后端拒绝只能靠响应判断。
      if (body.code === 0) {
        document.body.innerHTML = `<h1>订单详情</h1><div>学生中心</div><p>健身房场地</p><div>2026-11-09 星期一</div>
          <p>场地1：17:00-18:00</p><button id="open">立即支付</button>
          <div role="dialog" style="position:fixed;inset:0;background:white">需签退提醒<button id="ack">我知道了</button></div>`;
        document.querySelector('#ack').onclick = () => document.querySelector('[role=dialog]').remove();
        document.querySelector('#open').onclick = () => document.body.innerHTML = '<div>收银台 微信支付</div><button id="pay">确认付款</button>';
      }
    };
  });
}
try {
  for (const [nextCode, nextMessage, checked] of [[888, '场地预定人数已满', true], [500, '场地1 已被预定，请重新选择时段。', false]]) {
    code = nextCode; message = nextMessage;
    await fixture(checked);
    const started = Date.now();
    const before = page.listenerCount('response');
    await assert.rejects(() => submitOrder(context, page, config, picks), e => isRetryableBeforeSubmission(e) && e.message.includes(nextMessage));
    assert.ok(Date.now() - started < 5000, '明确拒绝不应等待90秒');
    assert.equal(page.listenerCount('response'), before, '监听器必须清理');
    assert.equal(await page.locator('input').isChecked(), true);
    await dismissBookingNotice(page);
    assert.equal(await page.locator('.el-dialog').isVisible(), false);
    await page.getByRole('tab').click();
  }
  code = 0; message = '操作成功';
  await fixture();
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div class="el-message">场地预定人数已满</div>'));
  assert.equal((await submitOrder(context, page, config, picks)).outcome, 'payment-ready');
  assert.equal(submitted, 3);
  assert.equal(await page.locator('#pay').count(), 1);
  const target = { venue: '学生中心', date: config.targetDate, activity: config.activityType, slots: [picks[0].slot] };
  const card = '<div class="card"><div>学生中心</div><div>待支付</div><div>2026-11-09</div><p>健身房 场地1 (17:00-18:00)</p><button>去支付</button></div>';
  const list = '<div>个人订单</div><div class="el-tab-pane">' + card.replace('17:00-18:00','16:00-17:00') + card.replace('学生中心','其他中心') + card + '</div>';
  code = 301; message = '您已有个人预约订单';
  await fixture();
  await page.evaluate(html => {
    document.querySelector('#orders').onclick = () => {
      document.body.innerHTML = html;
      document.querySelectorAll('button')[2].onclick = () => document.body.innerHTML = '收银台 微信支付';
    };
    document.querySelector('#submit').addEventListener('click', () => document.querySelector('.el-dialog').remove());
  }, list);
  assert.equal((await submitOrder(context, page, config, picks)).outcome, 'payment-ready');
  assert.equal(submitted, 4);
  await page.setContent(list.replaceAll('待支付', '预订成功'));
  assert.equal(await lookupOrder(page, target), 'booked');
  await page.setContent(list.replace('</div><div class="el-tab-pane">','</div><div class="el-tab-pane">' + card));
  assert.equal(await lookupOrder(page, target), 'ambiguous');
  assert.equal(await lookupOrder(page, {...target, activity: '羽毛球'}), 'unmatched');
  // 模拟接口确认后前端停留原地，个人订单中也暂未出现目标。
  code = 0; message = '操作成功';
  await fixture();
  await page.evaluate(html => {
    document.querySelector('#submit').onclick = () => fetch('/venue/personal/ConfirmOrder', {method: 'POST'});
    document.querySelector('#orders').onclick = () => document.body.innerHTML = html;
  }, list.replaceAll('17:00-18:00','15:00-16:00'));
  assert.equal((await submitOrder(context, page, {...config, paymentTimeoutMs: 3200}, picks)).outcome, 'payment-timeout');
  assert.equal(submitted, 5);
  assert.equal(await page.getByText('个人订单', {exact:true}).isVisible(), true);
  await page.setContent('<div>只有预约页面，无订单证据</div>');
  assert.equal((await waitForPaymentInterface(context, page, 100)).outcome, 'submission-unknown');
  console.log('通过：残留旧失败提示、签退提醒、冲突找回、重复和错场过滤、888/500快速重试、已勾选与未勾选、弹窗清理、成功到支付页、未知结果分类、监听器清理。');
} finally { await browser.close(); }
