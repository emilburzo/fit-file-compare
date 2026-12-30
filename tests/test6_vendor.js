const { chromium } = require('playwright');
const { BASE_URL: PAGE } = require('./config');
let failures = 0;
const check = (n, c, d) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d != null ? '  (' + d + ')' : ''}`); if (!c) failures++; };

// GHSA-gjg8-qvmp-pvp2: developer fields named after field_description's two indexes make strings of them
function craftedFit() {
  const str = (s, size) => Buffer.from(s.padEnd(size, '\0'));
  const records = Buffer.concat([
    Buffer.from([0x40, 0, 0, 206, 0, 4, 0, 1, 2, 1, 1, 2, 2, 1, 2, 3, 24, 7]), // definition: field_description
    Buffer.from([0x00, 0, 0, 7]), str('developer_data_index', 24),
    Buffer.from([0x00, 0, 1, 7]), str('field_definition_number', 24),
    Buffer.from([0x61, 0, 0, 206, 0, 0, 2, 0, 10, 0, 1, 10, 0]), // definition: field_description with only those two
    Buffer.from([0x01]), str('__proto__', 10), str('polluted', 10),
  ]);
  const header = Buffer.from([14, 0x20, 0, 0, 0, 0, 0, 0, ...Buffer.from('.FIT'), 0, 0]);
  header.writeUInt32LE(records.length, 4);
  return Buffer.concat([header, records, Buffer.from([0, 0])]);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(PAGE, { waitUntil: 'load' });

  // nginx has browsers keep vendor/ for 30 days, so its URLs must change with the libraries
  const urls = await page.evaluate(() => [...document.querySelectorAll('script[src], link[href]')]
    .map(e => e.getAttribute('src') || e.getAttribute('href')).filter(u => u.startsWith('vendor/')));
  const bare = urls.filter(u => !/\?v=\d/.test(u));
  check('vendor/ URLs carry a version', urls.length > 0 && bare.length === 0, bare.join(', ') || urls.length);

  const polluted = await page.evaluate(async bytes => {
    await parseFit(new Uint8Array(bytes).buffer).catch(() => {});
    return 'polluted' in [];
  }, [...craftedFit()]);
  check('a crafted file cannot change Array.prototype', !polluted);

  await browser.close();
  console.log(`\n==== ${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' FAILED'} ====`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
