// Tiny fake vMix for testing camera switching without a vMix PC:  node tools/mock-vmix.js [port]
const http = require('http');
const port = Number(process.argv[2]) || 8088;
const inputs = ['Game Feed', 'Cam Spinx', 'Cam torzsi', 'Cam xertioN', 'Cam xelex', 'Cam Brollan',
  'Cam tN1R', 'Cam donk', 'Cam magixx', 'Cam zont1x', 'Cam sh1ro', 'Player Cams', 'Host Cam'];
let active = 1, preview = 2;
const overlays = { 5: 13 };   // something (a camera box) already on overlay 5
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const fn = u.searchParams.get('Function');
  if (fn) {
    console.log('vMix call:', Object.fromEntries(u.searchParams));
    const inp = u.searchParams.get('Input');
    const n = inputs.findIndex(t => t === inp) + 1 || Number(inp);
    if (['Cut', 'Fade', 'Merge', 'CutDirect', 'ActiveInput'].includes(fn) && !u.searchParams.get('Mix') && n) active = n;
    if (fn === 'PreviewInput' && n) preview = n;
    const ov = /^OverlayInput(\d)(In|Out)$/.exec(fn || '');
    if (ov) { if (ov[2] === 'In' && n) overlays[ov[1]] = n; else if (ov[2] === 'Out') delete overlays[ov[1]]; }
    res.end('Function completed successfully.');
    return;
  }
  res.setHeader('Content-Type', 'text/xml');
  res.end(`<vmix><version>27.0.0.49</version><inputs>${inputs.map((t, i) =>
    `<input key="key-${i + 1}" number="${i + 1}" type="Capture" title="${t}">${t}</input>`).join('')}</inputs>` +
    `<active>${active}</active><preview>${preview}</preview><overlays>${[1,2,3,4,5,6,7,8].map(i => overlays[i] ? `<overlay number="${i}">${overlays[i]}</overlay>` : `<overlay number="${i}" />`).join('')}</overlays></vmix>`);
}).listen(port, () => console.log(`Mock vMix on http://127.0.0.1:${port}/api`));
