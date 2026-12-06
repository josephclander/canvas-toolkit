// apps/qa-uat-demo/report.js
// Write results.json, summary.md (paste into a ticket) and report.html/.pdf
// (attach to a ticket) for one run.
import fs from 'node:fs/promises';
import path from 'node:path';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function writeReports(browser, dir, run) {
  await fs.writeFile(path.join(dir, 'results.json'), JSON.stringify(run, null, 2));

  const md = [`# QA evidence: ${run.canvasUrl}`, '', `Run ${run.startedAt} · ${run.users.filter((u) => u.pass).length}/${run.users.length} test users passed`, ''];
  for (const u of run.users) {
    md.push(`## ${u.pass ? 'PASS' : 'FAIL'}: ${u.name}${u.ticket ? ` (${u.ticket})` : ''}`, '');
    if (u.error) md.push(`**Error:** ${u.error}`, '');
    md.push('| Check | Result | Detail |', '|---|---|---|');
    for (const c of u.checks) md.push(`| ${c.name} | ${c.pass ? 'PASS' : 'FAIL'} | ${c.detail.replace(/\|/g, '\\|')} |`);
    md.push('', 'Screenshots: ' + (u.screenshots.map((s) => `\`${path.basename(s.file)}\``).join(', ') || 'none'), '');
  }
  await fs.writeFile(path.join(dir, 'summary.md'), md.join('\n'));

  const html = `<!doctype html><meta charset="utf-8"><title>QA evidence ${esc(run.startedAt)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;max-width:1000px;margin:24px auto;padding:0 16px;color:#222}
h2{margin-top:32px;border-top:1px solid #ddd;padding-top:16px}.PASS{color:#137333}.FAIL{color:#b3261e}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:4px 8px;text-align:left;vertical-align:top}
figure{margin:16px 0;break-inside:avoid}img{max-width:100%;border:1px solid #ccc}figcaption{font-size:12px;color:#555}</style>
<h1>QA evidence</h1><p>${esc(run.canvasUrl)} · run ${esc(run.startedAt)} · ${run.users.filter((u) => u.pass).length}/${run.users.length} passed</p>
${run.users.map((u) => `<h2><span class="${u.pass ? 'PASS' : 'FAIL'}">${u.pass ? 'PASS' : 'FAIL'}</span> ${esc(u.name)}${u.ticket ? ` · ${esc(u.ticket)}` : ''}</h2>
${u.error ? `<p class="FAIL"><b>Error:</b> ${esc(u.error)}</p>` : ''}
<p>SSO via: ${esc(u.idpHosts?.join(', ') || 'none recorded')}</p>
<table><tr><th>Check</th><th>Result</th><th>Detail</th></tr>${u.checks.map((c) => `<tr><td>${esc(c.name)}</td><td class="${c.pass ? 'PASS' : 'FAIL'}">${c.pass ? 'PASS' : 'FAIL'}</td><td>${esc(c.detail)}</td></tr>`).join('')}</table>
${u.screenshots.map((s) => `<figure><img src="${esc(path.basename(s.file))}"><figcaption>${esc(s.label)} · ${esc(s.takenAt)} · ${esc(s.url.split("?")[0])}</figcaption></figure>`).join('')}`).join('\n')}`;
  const htmlPath = path.join(dir, 'report.html');
  await fs.writeFile(htmlPath, html);

  // PDF needs headless Chromium; the HTML report is enough without it.
  try {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.goto('file://' + path.resolve(htmlPath));
    await p.pdf({ path: path.join(dir, 'report.pdf'), format: 'A4', printBackground: true, margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' } });
    await ctx.close();
  } catch { /* no PDF support in this browser */ }
}
