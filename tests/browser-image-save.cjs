const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const browser = spawn(process.argv[2], [
  "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
  "--disable-background-networking", "--no-first-run", "--no-default-browser-check", "--disable-sync",
  "--user-data-dir=/audit/profile", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
  "--disable-extensions-except=/src", "--load-extension=/src", "about:blank"
], { stdio: ["ignore", "ignore", "inherit", "pipe", "pipe"] });
browser.stdio[3].on("error", () => {});
browser.stdio[4].on("error", () => {});
const events = new Map();
let sequence = 0;
let remainder = "";
const pending = new Map();
browser.stdio[4].setEncoding("utf8");
browser.stdio[4].on("data", chunk => {
  const frames = (remainder + chunk).split("\0");
  remainder = frames.pop();
  for (const frame of frames) {
    if (!frame) continue;
    const msg = JSON.parse(frame);
    if (!msg.id) { events.get(msg.sessionId)?.(msg); continue; }
    if (!pending.has(msg.id)) continue;
    const { resolve, reject, timer } = pending.get(msg.id);
    pending.delete(msg.id);
    clearTimeout(timer);
    msg.error ? reject(Error(msg.error.message)) : resolve(msg.result);
  }
});
function call(method, params = {}, sessionId) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(Error("Timeout: " + method)); }, 6000);
    pending.set(id, {resolve,reject,timer});
    browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+"\0");
  });
}
async function until(fn) {
  for (let i = 0; i < 30; i++) {
    const value = await fn();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error("Expected browser state not found");
}


async function main() {
  const {product} = await call('Browser.getVersion');
  const {id} = await call('Extensions.loadUnpacked', {path:'/src'});
  const {targetId} = await call('Target.createTarget', {url:'chrome-extension://'+id+'/popup/popup.html'});
  const {sessionId} = await call('Target.attachToTarget', {targetId,flatten:true});
  const evaluate = async expression => {
    const r = await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
    if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const packagedVersion = require('../manifest.json').version;
  await until(()=>evaluate('document.querySelector("#extension-version")?.textContent === '+JSON.stringify(packagedVersion)+' && document.querySelector("img")?.naturalWidth > 0'));
  for (const width of [380, 460]) {
    await call('Emulation.setDeviceMetricsOverride', {
      width, height: 900, deviceScaleFactor: 1, mobile: false,
    }, sessionId);
    const layout = await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const viewport = document.documentElement.clientWidth;
      const scrollWidth = document.documentElement.scrollWidth;
      const clipped = ["#default-format", "#quality", "#filename-rule", "#clear-history"].flatMap(selector => {
        const el = document.querySelector(selector);
        if (!el || getComputedStyle(el).visibility !== 'visible') return [{ selector, hidden: true }];
        const { width, height, left, right, top, bottom } = el.getBoundingClientRect();
        return width > 0 && height > 0 && left >= 0 && right <= viewport + 1 &&
          top >= 0 && bottom <= window.innerHeight
          ? [] : [{ selector, width, height, left, right, top, bottom }];
      });
      resolve({ viewport, scrollWidth, clipped });
    })))`);
    assert.ok(layout.scrollWidth <= layout.viewport && layout.clipped.length === 0,
      'Popup at ' + width + 'px: ' + JSON.stringify(layout));
  }
  console.log(product + ': popup widths 380 and 460px fit without horizontal overflow; primary controls visible.');
  assert.equal(await evaluate('chrome.permissions.contains({origins:["https://pbs.twimg.com/*"]})'),false);
  assert.equal(await evaluate('fetch(chrome.runtime.getURL("about.css")).then(r=>r.ok)'),true);
  const results=await evaluate(`(async () => {
    const {convertImageInPage}=await import(chrome.runtime.getURL('shared/image-converter.js'));
    const c=document.createElement('canvas'); c.width=8;c.height=6;
    const ctx=c.getContext('2d');ctx.fillStyle='#fb5';ctx.fillRect(1,1,3,3);
    const data=c.toDataURL('image/png');
    const out={};
    for(const format of ['png','jpg','webp','avif']) out[format]=await convertImageInPage(data,format,0.9);
    out.tooBig=await convertImageInPage(data,'png',0.9,4);
    return out;
  })()`);
  const bytes=(format)=>Buffer.from(results[format].dataUrl.split(',')[1],'base64');
  assert.equal(bytes('png').subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(bytes('png').readUInt32BE(16),8);
  assert.equal(bytes('jpg').subarray(0,2).toString('hex'),'ffd8');
  assert.equal(bytes('webp').subarray(8,12).toString(),'WEBP');
  if(results.avif.ok) assert.match(bytes('avif').subarray(4,24).toString(),/ftypavif/);
  else assert.match(results.avif.message,/not available/);
  assert.match(results.tooBig.message,/too large/);
  console.log(product+': packaged popup, optional host default, natively encoded PNG/JPEG/WebP and AVIF handling passed.');
}
main().then(()=>browser.kill(),error=>{console.error(error);browser.kill();process.exitCode=1;});
