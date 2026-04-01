const { chromium } = require('playwright');
(async()=>{
  const browser = await chromium.launch({headless:true, executablePath:'/usr/bin/chromium-browser'});
  const page = await browser.newPage({viewport:{width:1536,height:768}});
  await page.goto('http://127.0.0.1:3102/app/milestones', {waitUntil:'networkidle'});
  const result = await page.evaluate(() => {
    const svg = document.querySelector('svg');
    if (!svg) return { count: 0, paths: [] };
    const all = [...svg.querySelectorAll('g[mask] path')].map((el, i) => {
      const bbox = el.getBBox();
      return {
        i,
        id: el.getAttribute('data-path-id') || '',
        fill: el.getAttribute('fill') || '',
        bbox: { x: +bbox.x.toFixed(2), y: +bbox.y.toFixed(2), width: +bbox.width.toFixed(2), height: +bbox.height.toFixed(2) },
        d: (el.getAttribute('d') || '').slice(0, 260)
      };
    });
    return {
      count: all.length,
      paths: all.filter((p) => p.bbox.y > 160 && p.bbox.y < 310 && p.bbox.x > 680 && p.bbox.x < 1150)
    };
  });
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})();
