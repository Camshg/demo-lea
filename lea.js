/*
 * Léa : script d'installation unique pour les sites clients.
 *
 * Le client colle UNE ligne sur son site :
 *   <script src="https://ADRESSE/lea.js" data-client="identifiant-client" defer></script>
 *
 * Ce script lit clients/identifiant-client.json :
 *   - "actif": true  -> Léa s'affiche
 *   - "actif": false (ou fichier absent) -> rien ne s'affiche, aucune bulle
 *   - "vocal": true -> ajoute Léa vocale (option) : lecture à voix haute et dictée, voir lea-vocale.js
 * Pour couper Léa (impayé, fin de contrat) : passer "actif" à false. Effet en 10 minutes environ.
 */
(function () {
  var script = document.currentScript;
  if (!script || window.__leaCharge) return;
  window.__leaCharge = true;

  var id = (script.getAttribute('data-client') || '').trim();
  if (!/^[a-z0-9-]{1,60}$/.test(id)) return;
  var base = script.src.replace(/[^/]*$/, '');
  var WEBCHAT = 'https://cdn.botpress.cloud/webchat/v3.7/inject.js';

  function charger(src, ok) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    document.head.appendChild(s);
  }

  fetch(base + 'clients/' + id + '.json', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (c) {
      if (!c || c.actif !== true || !/^https:\/\/files\.bpcontent\.cloud\//.test(c.configBotpress || '')) return;
      charger(WEBCHAT, function () {
        charger(c.configBotpress, function () {
          messageBulle(c);
          // Option Léa vocale : lecture à voix haute des réponses et dictée
          if (c.vocal === true) {
            var v = document.createElement('script');
            v.src = base + 'lea-vocale.js?v=3'; // changer le numéro à chaque nouvelle version, pour ne pas garder l'ancienne en cache
            var coul = (c.messageBulle || {}).couleur;
            if (/^#[0-9a-fA-F]{3,8}$/.test(coul || '')) v.setAttribute('data-couleur', coul);
            document.head.appendChild(v);
          }
        });
      });
    })
    .catch(function () {});

  // Petit message à côté de la bulle, réglable par client
  function messageBulle(c) {
    var m = c.messageBulle || {};
    if (m.afficher === false || !window.botpress) return;
    var couleur = /^#[0-9a-fA-F]{3,8}$/.test(m.couleur || '') ? m.couleur : '#14304b';
    var st = document.createElement('style');
    st.textContent =
      '.lea-hint{position:fixed;right:96px;bottom:34px;z-index:2147483000;background:' + couleur + ';color:#fff;' +
      'font:15px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;border-radius:4px;padding:9px 14px;cursor:pointer;' +
      'max-width:calc(100vw - 110px);box-shadow:0 10px 24px rgba(0,0,0,.2);animation:lea-nudge 1.8s ease-in-out infinite}' +
      '.lea-hint::after{content:"";position:absolute;right:-7px;top:50%;margin-top:-7px;border:7px solid transparent;border-right:0;border-left-color:' + couleur + '}' +
      '@keyframes lea-nudge{0%,100%{transform:translateX(0)}50%{transform:translateX(-4px)}}' +
      '@media(max-width:600px){.lea-hint{right:84px;bottom:28px}}' +
      '@media(prefers-reduced-motion:reduce){.lea-hint{animation:none}}';
    document.head.appendChild(st);

    var h = document.createElement('div');
    h.className = 'lea-hint';
    h.setAttribute('role', 'button');
    h.tabIndex = 0;
    h.textContent = String(m.texte || 'Une question ? Demandez à Léa !').slice(0, 80);
    var ouvert = false;
    function ouvrir() { h.remove(); window.botpress.open(); }
    h.addEventListener('click', ouvrir);
    h.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrir(); } });
    window.botpress.on('webchat:opened', function () { ouvert = true; h.remove(); });
    var delai = Math.min(Math.max(Number(m.delaiSecondes) || 3, 0), 60);
    setTimeout(function () { if (!ouvert) document.body.appendChild(h); }, delai * 1000);
  }
})();
