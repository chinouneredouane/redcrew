// RedCrew eCrew sync – runs in GitHub Actions.
// Logs in to the crew member's own AIMS eCrew account (credentials from GitHub Secrets),
// reads the schedule data eCrew already shows on "My Schedule", encrypts it with the
// user's passphrase (AES-256-GCM, PBKDF2-SHA256) and writes web/data/roster.enc.
// The public repo only ever contains the encrypted file. Logs print counts only, never roster data.
import { chromium } from 'playwright';
import crypto from 'node:crypto';
import fs from 'node:fs';

const BASE = 'https://nwecrew.tassiliairlines.com';
const OUT = 'web/data/roster.enc';
const { ECREW_USER, ECREW_PASS, RC_PASSPHRASE } = process.env;
const haveSecrets = !!(ECREW_USER && ECREW_PASS && RC_PASSPHRASE);

const browser = await chromium.launch();
const page = await browser.newPage({ timezoneId: 'UTC', locale: 'en-GB' });
page.setDefaultTimeout(45000);

try {
  let formFound = false;
  for (const path of ['/eCrew/Login?=%2FeCrew%2FDashboard', '/eCrew/Dashboard', '/eCrew/']) {
    const res = await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 60000 }).catch(e => ({ status: () => e.message.split('\n')[0] }));
    formFound = await page.locator('input[type=password]').first().waitFor({ timeout: 15000 }).then(() => true, () => false);
    console.log(`GET ${path.split('?')[0]} → HTTP ${res?.status()} · login form ${formFound ? 'found' : 'not found'}`);
    if (formFound) break;
  }
  if (!formFound) throw new Error('eCrew login form not reachable from GitHub (server error or blocked).');
  if (!haveSecrets) {
    console.log('Secrets ECREW_USER / ECREW_PASS / RC_PASSPHRASE not set yet – reachability check only.');
    process.exit(0);
  }

  // 1. Log in through the real login form (eCrew hashes the password itself).
  const pass = page.locator('input[type=password]:visible').first();
  await pass.waitFor();
  await page.locator('input:visible:not([type=password]):not([type=hidden]):not([type=checkbox]):not([type=button]):not([type=submit])').first().fill(ECREW_USER);
  await pass.fill(ECREW_PASS);
  await pass.press('Enter');
  try { await page.getByText('Log in', { exact: true }).first().click({ timeout: 2500 }); } catch { /* Enter was enough */ }
  try {
    await page.waitForURL(/\/eCrew\/(Dashboard|Home|CrewSchedule)/i, { timeout: 45000 });
  } catch {
    throw new Error('Login failed – check ECREW_USER / ECREW_PASS (still on the login page).');
  }
  console.log('Logged in.');
  await page.waitForTimeout(2500);
  const header = (await page.locator('body').innerText()).slice(0, 400);

  // 2. Open My Schedule and read the scheduler data (current period + next period).
  await page.goto(`${BASE}/eCrew/CrewSchedule`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.dp?.events?.list?.length > 0);
  const grab = () => page.evaluate(() => window.dp.events.list.map(e => ({
    t: e.type, s: e.start, e: e.end, x: e.text, l: (e.location || '').trim(), r: e.report || '', d: e.debrief || '', h: e.IsDeadhead ? 1 : 0,
  })));
  let ev = await grab();
  console.log(`Current period: ${ev.length} entries`);
  try {
    const lastStart = await page.evaluate(() => window.dp.events.list.at(-1)?.start);
    await page.getByText('Next Period', { exact: true }).first().click({ timeout: 5000 });
    await page.waitForFunction(s => window.dp?.events?.list?.length && window.dp.events.list.at(-1).start !== s, lastStart, { timeout: 20000 });
    await page.waitForTimeout(1500);
    const next = await grab();
    const seen = new Set(ev.map(e => `${e.t}|${e.s}|${e.x}`));
    const add = next.filter(e => !seen.has(`${e.t}|${e.s}|${e.x}`));
    ev = ev.concat(add);
    console.log(`Next period: +${add.length} entries`);
  } catch { console.log('Next period not available (not published yet).'); }
  if (!ev.length) throw new Error('No schedule entries found.');

  // 3. Encrypt and write only if the roster changed.
  const payload = JSON.stringify(ev);
  const keyCheck = crypto.createHmac('sha256', RC_PASSPHRASE).update(payload + header.slice(0, 120)).digest('hex');
  let old = null;
  try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* first run */ }
  if (old?.h === keyCheck) {
    console.log('Roster unchanged – nothing to publish.');
  } else {
    const plain = 'RCECREW1:' + JSON.stringify({ v: 2, at: Date.now(), p: header, ev });
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), iter = 310000;
    const key = crypto.pbkdf2Sync(RC_PASSPHRASE, salt, iter, 32, 'sha256');
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([c.update(plain, 'utf8'), c.final(), c.getAuthTag()]);
    fs.mkdirSync('web/data', { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify({ v: 1, updated: Date.now(), iter, salt: salt.toString('base64'), iv: iv.toString('base64'), ct: ct.toString('base64'), h: keyCheck }));
    console.log(`Roster changed – encrypted file written (${ev.length} entries).`);
  }
} catch (e) {
  console.error(`Sync failed: ${e.message.split('\n')[0]}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
