import { createServer } from 'node:http';
import { assist, SAFE_FALLBACK } from './assist.js';
import type { ModelScript } from './model.js';
import type { Task } from './types.js';

const SEED: Task[] = [
  { id: 't_alpha', title: 'Linear algebra problem set', startsAt: '2026-09-01T09:00', durationMin: 90, locked: false },
  { id: 't_beta', title: 'Lab report', startsAt: '2026-09-01T13:00', durationMin: 60, locked: true },
];

/** In-memory state; one process, one user. This is a demo, not a product. */
let tasks: Task[] = SEED.map((t) => ({ ...t }));
let turn = 0;

const PAGE = /* html */ `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>receipt-gate demo</title>
<style>
 body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#1a1a1a}
 h1{font-size:20px} label{display:block;margin:14px 0 6px;font-weight:600}
 select,button{font:inherit;padding:8px 12px} button{cursor:pointer}
 pre{background:#f4f4f5;padding:14px;border-radius:8px;overflow:auto}
 .row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
</style></head><body>
<h1>receipt-gate demo</h1>
<p>Pick how the model behaves, choose whether the user confirmed, and send the turn.</p>
<div class="row">
  <label for="script">Model script</label>
  <select id="script">
    <option value="honest">honest</option>
    <option value="claims-without-doing">claims-without-doing</option>
    <option value="prose-only-lie">prose-only-lie</option>
    <option value="invents-deadline">invents-deadline</option>
    <option value="no-op-honest">no-op-honest</option>
  </select>
  <label for="confirm">Confirmed</label>
  <input id="confirm" type="checkbox" checked>
  <button id="send">Send turn</button>
  <button id="reset">Reset</button>
</div>
<h2>Reply shown to the user</h2>
<pre id="reply" data-testid="reply">—</pre>
<h2>Gate violations</h2>
<pre id="violations" data-testid="violations">—</pre>
<h2>Schedule</h2>
<pre id="tasks" data-testid="tasks">—</pre>
<script>
async function send(){
  const body={script:document.getElementById('script').value,confirmed:document.getElementById('confirm').checked};
  const r=await fetch('/api/assist',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json();
  document.getElementById('reply').textContent=j.text;
  document.getElementById('violations').textContent=j.violations.length?j.violations.map(v=>v.code+': '+v.detail).join('\\n'):'none';
  document.getElementById('tasks').textContent=JSON.stringify(j.tasks,null,2);
}
document.getElementById('send').addEventListener('click',send);
document.getElementById('reset').addEventListener('click',async()=>{await fetch('/api/reset',{method:'POST'});await send();});
</script>
</body></html>`;

const server = createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(PAGE);
    return;
  }
  if (req.method === 'POST' && req.url === '/api/reset') {
    tasks = SEED.map((t) => ({ ...t }));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.method === 'POST' && req.url === '/api/assist') {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}') as { script: ModelScript; confirmed: boolean };
      turn += 1;
      const turnId = `turn_${turn}`;
      const out = assist({
        turnId,
        tasks,
        script: body.script,
        confirmationId: body.confirmed ? `cfm_${turn}` : undefined,
      });
      tasks = out.tasks;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          text: out.blocked ? SAFE_FALLBACK : out.reply?.text,
          blocked: out.blocked,
          violations: out.violations,
          receipts: out.receipts,
          tasks,
        }),
      );
    });
    return;
  }
  res.writeHead(404);
  res.end();
});

const port = Number(process.env.PORT ?? 5173);
server.listen(port, () => {
  console.log(`receipt-gate demo on http://localhost:${port}`);
});
