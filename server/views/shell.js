// Minimal server-rendered page frame that matches the single-page app's design.
// Body markup is inserted as-is by callers.
function shell(title, body) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — HELLCORP</title>
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Mono:wght@300;400;500&family=Syne:wght@600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/hellcorp.css"></head>
<body><div class="app">
<header class="topbar"><a class="brand" href="/"><span class="wm">HELL<em>CORP</em></span><small>ENTERPRISE SOLUTIONS</small></a><div class="top-right"><a class="btn btn-ghost btn-sm" href="/catalog">Catalog</a><a class="btn btn-red btn-sm" href="/login">Sign in</a></div></header>
<main class="view"><div class="doc">${body}</div></main>
<footer class="footer"><div class="brand"><span class="wm">HELL<em>CORP</em></span></div><small>© 2026 HELLCORP — ALL RIGHTS RESERVED</small></footer>
</div></body></html>`;
}
module.exports = { shell };
