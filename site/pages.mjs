// The pages. Every page is complete in itself; nothing comes from the internet.
import { BAND, BANDS, colours, css, late, name, PARTS, products, rows, STEPS, table } from './data.mjs';

const safe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const page = (title, body, head = '') => `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" href="data:,">${head}</head><body>${body}</body></html>`;
const style = s => `<style>*{box-sizing:border-box}body{margin:0;font:16px/1.4 sans-serif}${s}</style>`;
const lines = list => list.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('\n');

export const pages = {
  start: t => page('Start', `<p id="ready">ready ${t}</p>`),

  products: t => page('Shop', `<h1>Shop</h1><main>${products(t).map(p => `
<article data-id="${p.id}"><h2><a href="/products/${t}#${p.id}">${safe(p.name)}</a></h2>
<p class="price">€ <b>${p.price.toFixed(2)}</b></p><p class="stars" title="${p.stars} of 5">${'★'.repeat(p.stars)}</p>
<p class="stock">${p.stock ? 'In stock' : 'Sold out'}</p></article>`).join('')}</main>`, style('main{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}article{border:1px solid #ccc;padding:8px}')),

  long: t => page('List', `<table><thead><tr><th>No</th><th>Article</th><th>Amount</th></tr></thead><tbody id="rows">${lines(rows(t, 10000))}</tbody></table>`),

  job: t => page('Job', `<h1 id="job">${t}</h1><table><tbody id="rows">${lines(rows(t, 300))}</tbody></table><script>document.getElementById('job').dataset.count = document.querySelectorAll('#rows tr').length</script>`),

  requests: t => page('Parts', `<ul id="list"></ul><script>
(async () => {
  const parts = await Promise.all(Array.from({ length: ${PARTS} }, (_, i) => fetch('/part/${t}/' + i).then(r => r.json())));
  const list = document.getElementById('list');
  for (const x of parts.flat()) if (x.value >= 700) { const li = document.createElement('li'); li.textContent = x.id + ':' + x.value; list.append(li) }
  list.dataset.state = 'done';
})();
</script>`),

  // Five ways in which pages build themselves, one waiting for the other: a module, a timer, a component, an observer, a template.
  late: t => page('Late', `<div id="app"></div><template id="row"><li><span></span></li></template><script type="module">
const wait = ms => new Promise(r => setTimeout(r, ms)), all = ${JSON.stringify(late(t))}, app = document.getElementById('app');
class LateList extends HTMLElement { connectedCallback() { this.innerHTML = '<ol></ol>'; this.dataset.ready = 'yes' } }
customElements.define('late-list', LateList);
const seen = new Promise(done => new MutationObserver((m, o) => { if (app.querySelector('late-list[data-ready]')) { o.disconnect(); done() } }).observe(app, { childList: true, subtree: true }));
await wait(20);
app.append(document.createElement('late-list'));
await seen;
const list = app.querySelector('ol'), form = document.getElementById('row');
for (let i = 0; i < all.length; i += 10) {
  await wait(20);
  for (const text of all.slice(i, i + 10)) { const li = form.content.cloneNode(true); li.querySelector('span').textContent = text; list.append(li) }
}
app.dataset.state = 'done';
</script>`),

  frame: t => page('Outside', `<h1>Outside</h1><iframe id="inside" src="/inside/${t}" width="600" height="300"></iframe>`),
  inside: t => page('Inside', `<ul id="list"></ul><script>for (const x of ${JSON.stringify(late(t))}) { const li = document.createElement('li'); li.textContent = x; document.getElementById('list').append(li) } document.getElementById('list').dataset.state = 'done'</script>`),

  contact: t => page('Contact', `<h1>Contact</h1><form method="post" action="/contact/${t}">
<p><label>Name <input id="name" name="name" required></label></p>
<p><label>Message <textarea id="message" name="message"></textarea></label></p>
<p><label><input type="checkbox" id="copy" name="copy" value="yes"> Send me a copy</label></p>
<p><button id="send">Send</button></p></form>`, style('body{padding:20px}')),
  sent: () => page('Sent', '<p id="sent">Thank you</p>'),

  login: t => page('Sign in', `<h1>Sign in</h1><form method="post" action="/login/${t}">
<p><label>User <input id="user" name="user"></label></p><p><label>Password <input id="password" name="password" type="password"></label></p>
<p><button id="enter">Enter</button></p></form>`, style('body{padding:20px}')),
  account: (t, known) => page('Account', known ? `<p id="who">Signed in as ${name(t)}</p>` : '<p id="who">Not signed in</p>'),

  // The table sorts and filters itself, as many pages do.
  table: t => page('Prices', `<p><button id="sort">Sort by price</button> <label><input type="checkbox" id="stock"> Only in stock</label></p>
<table><tbody id="rows"></tbody></table><script>
const all = ${JSON.stringify(table(t).map(r => [r.id, r.price, +r.stock]))}, box = document.getElementById('stock'), body = document.getElementById('rows');
let byPrice = false;
function draw() {
  const list = all.filter(r => !box.checked || r[2]);
  if (byPrice) list.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  body.replaceChildren(...list.map(r => { const tr = document.createElement('tr'); for (const v of r.slice(0, 2)) { const td = document.createElement('td'); td.textContent = v; tr.append(td) } return tr }));
}
document.getElementById('sort').addEventListener('click', () => { byPrice = true; draw() });
box.addEventListener('change', draw);
draw();
</script>`, style('body{padding:20px}')),

  // Ten things that pages are made of, each at a known place and in a colour that depends on the token.
  picture: t => {
    const c = colours(t).map(css);
    return page('Picture', `<div id="top"><i></i><i></i><i></i></div><div id="grid"><i></i><i></i><i></i><i></i></div>
<canvas id="bars" width="300" height="200"></canvas><svg id="round" width="200" height="200" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="${c[3]}"/></svg>
<img id="photo" src="/image/${t}" width="200" height="200" alt=""><div id="fade"></div><div id="text">Benchmark ${t}</div><div id="turned"></div><div id="over"></div><script>
const g = document.getElementById('bars').getContext('2d');
g.fillStyle = '#ffffff'; g.fillRect(0, 0, 300, 200);
[60, 120, 180].forEach((h, i) => { g.fillStyle = ${JSON.stringify([c[0], c[1], c[2]])}[i]; g.fillRect(20 + i * 90, 200 - h, 70, h) });
</script>`, style(`body{width:1280px;height:720px;background:#f4f1ea;position:relative;overflow:hidden}body>*{position:absolute}i{display:block}
#top{left:0;top:0;width:1280px;height:80px;background:#1f2937;display:flex;justify-content:space-between;align-items:center;padding:0 40px}#top i{width:200px;height:40px;background:${c[0]}}
#grid{left:40px;top:120px;width:420px;height:200px;display:grid;grid-template-columns:1fr 2fr;grid-template-rows:1fr 1fr;gap:20px}#grid i:nth-child(1){background:${c[1]}}#grid i:nth-child(2){background:${c[2]}}#grid i:nth-child(3){background:${c[4]}}#grid i:nth-child(4){background:${c[5]}}
#bars{left:500px;top:120px}#round{left:840px;top:120px}#photo{left:1060px;top:120px}
#fade{left:40px;top:360px;width:420px;height:60px;background:linear-gradient(to right,#000000,#ffffff)}
#text{left:500px;top:360px;width:540px;height:60px;font:bold 40px/60px sans-serif;color:#000;background:#fff;white-space:nowrap;overflow:hidden}
#turned{left:120px;top:500px;width:120px;height:120px;background:${c[6]};transform:rotate(45deg)}
#over{left:800px;top:480px;width:200px;height:160px;background:${c[7]};z-index:2}#over::after{content:"";position:absolute;left:50px;top:40px;width:100px;height:80px;background:${c[1]}}`));
  },

  tall: t => {
    const c = colours(t).map(css);
    return page('Tall', Array.from({ length: BANDS }, (_, i) => `<section style="background:${c[i % 8]}"><b style="background:${c[(i + 3) % 8]}"></b></section>`).join(''), style(`section{height:${BAND}px;padding:150px 0 0 100px}b{display:block;width:100px;height:100px}`));
  },

  film: t => page('Film', `<div id="mark"></div><script>const c = ${JSON.stringify(colours(t).map(css))}, m = document.getElementById('mark');
function show(k) { m.style.left = 40 + k * 50 + 'px'; m.style.background = c[k % 8]; return k } show(${STEPS});</script>`, style('body{background:#fff}#mark{position:absolute;top:300px;width:50px;height:120px}')),

  paper: t => page('Paper', [1, 2, 3].map(i => `<section><h1>Sheet ${i} of 3</h1><p>Order ${t}</p></section>`).join(''), style('section{break-after:page}section:last-child{break-after:auto}')),
};
