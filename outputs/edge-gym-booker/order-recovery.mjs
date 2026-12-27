// 限定到同一张订单卡，避免把相邻订单的日期、项目和按钮拼在一起。
const compact = value => value.replace(/\s+/g, '').replace(/[~～—–至]/g, '-');

export function matchesOrder(text, target) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!target.venue || !target.activity || !lines.includes(target.venue) ||
      !lines.some(line => line.startsWith(target.date))) return false;
  const slots = lines.filter(line => /\d{2}:\d{2}-\d{2}:\d{2}/.test(compact(line)));
  return slots.length === target.slots.length && target.slots.every(slot =>
    slots.some(line => (line.startsWith(target.activity + ' ') || line.startsWith(target.activity + '场地')) &&
      compact(line).includes(slot)));
}

export function matchesDetail(text, target) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  return lines.includes(target.venue) && lines.some(line => line.startsWith(target.date)) &&
    lines.some(line => compact(line).startsWith(target.activity + '场地')) &&
    target.slots.every(slot => compact(text).includes(slot));
}

export async function lookupOrder(page, target, timeoutMs = 9000) {
  const deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(1, deadline - Date.now());
  const personal = page.getByText('个人订单', { exact: true }).first();
  if (!(await personal.isVisible())) {
    await page.getByText('我的订单', { exact: true }).first().click({ timeout: remaining() });
    await personal.waitFor({ timeout: remaining() });
  }
  const cards = page.locator('.el-tab-pane:visible .card:visible');
  await cards.first().waitFor({ timeout: remaining() });
  await page.locator('.el-tab-pane:visible .el-loading-mask:visible').first()
    .waitFor({ state: 'hidden', timeout: remaining() });
  const texts = await cards.allInnerTexts();
  const indices = texts.flatMap((text, index) => matchesOrder(text, target) &&
    !/已取消|已关闭|已退款|已过期|已失效/.test(text) ? [index] : []);
  if (indices.length !== 1) return indices.length ? 'ambiguous' : 'unmatched';
  const card = await cards.nth(indices[0]).elementHandle({ timeout: remaining() });
  const text = await card.innerText();
  if (text !== texts[indices[0]]) return 'ambiguous';
  if (/预订成功|预约成功|已支付|已完成/.test(text)) return 'booked';
  const pay = await card.$$('text=/^(立即支付|去支付|在线支付|支付|继续支付)$/');
  if (pay.length === 1 && await pay[0].isVisible()) {
    await pay[0].click({ timeout: remaining(), noWaitAfter: true });
    return 'opened';
  }
  if (/待支付|未支付|待付款/.test(text)) {
    const detail = await card.$$('text=/^(查看详情|订单详情|详情)$/');
    if (detail.length === 1 && await detail[0].isVisible()) {
      await detail[0].click({ timeout: remaining() });
      return 'opened';
    }
    return 'pending';
  }
  return 'unknown-status';
}
