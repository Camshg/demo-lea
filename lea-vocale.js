/*
 * Léa vocale : Léa lit ses réponses à voix haute, et le visiteur peut lui parler au lieu d'écrire.
 * Pour les personnes malvoyantes, âgées, ou qui ne savent ni lire ni écrire.
 *
 * Chargé par lea.js quand clients/ID.json contient "vocal": true, ou directement par une page :
 *   <script src="https://ADRESSE/lea-vocale.js" defer></script>
 *
 * Tout se passe dans le navigateur du visiteur (voix et reconnaissance vocale intégrées) :
 * aucun coût par message, rien n'est envoyé ailleurs que dans la conversation avec Léa.
 *
 * Page de démo : window.leaVocaleDisponible = false avant le chargement masque Léa vocale,
 * puis LeaVocale.disponible(true | false) l'affiche ou la masque.
 */
(function () {
  if (window.LeaVocale) return;

  var synth = window.speechSynthesis;
  var Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  var peutLire = !!synth && typeof window.SpeechSynthesisUtterance === 'function';
  if (!peutLire && !Reco) return; // navigateur sans voix ni micro : rien à proposer

  var script = document.currentScript;
  var couleur = (script && /^#[0-9a-fA-F]{3,8}$/.test(script.getAttribute('data-couleur') || '')) ? script.getAttribute('data-couleur') : '#14304b';
  var CLE = 'lea-vocale';
  var debutPage = Date.now();

  var dispo = window.leaVocaleDisponible !== false;
  var actif = false;
  try { actif = sessionStorage.getItem(CLE) === '1'; } catch (e) {}
  var ouvert = false, monId = null, dernier = '', ecoute = null, bp = null;

  // ---------- Apparence
  var st = document.createElement('style');
  st.textContent =
    '.lv-bar,.lv-lance{position:fixed;z-index:10001;font:600 15px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif}' +
    '.lv-bar{display:flex;flex-direction:column;gap:10px;align-items:center}' +
    '.lv-bar.lv-ligne{flex-direction:row;left:50%;transform:translateX(-50%);background:rgba(255,255,255,.96);padding:8px 12px;border-radius:40px;box-shadow:0 8px 24px rgba(0,0,0,.18)}' +
    '.lv-b{display:flex;flex-direction:column;align-items:center;gap:4px;background:none;border:0;padding:0;cursor:pointer;color:#14202c;font:inherit}' +
    '.lv-rond{width:60px;height:60px;border-radius:50%;display:grid;place-items:center;background:#fff;color:' + couleur + ';border:3px solid ' + couleur + ';box-shadow:0 6px 18px rgba(0,0,0,.18)}' +
    '.lv-b[aria-pressed=true] .lv-rond{background:' + couleur + ';color:#fff;box-shadow:0 0 0 3px #fff,0 6px 18px rgba(0,0,0,.25)}' +
    '.lv-b.lv-ecoute .lv-rond{background:#b3261e;border-color:#b3261e;color:#fff;animation:lv-pulse 1.2s ease-in-out infinite}' +
    '.lv-b svg{width:30px;height:30px}' +
    '.lv-b span.lv-t{background:rgba(255,255,255,.92);padding:2px 6px;border-radius:4px}' +
    '.lv-ligne .lv-b span.lv-t{background:none}' +
    '.lv-b:focus-visible .lv-rond,.lv-lance:focus-visible{outline:3px solid #f5b400;outline-offset:3px}' +
    '.lv-statut{max-width:220px;text-align:center;font-weight:400;font-size:14px;background:rgba(255,255,255,.95);padding:4px 8px;border-radius:6px;color:#14202c}' +
    '.lv-statut:empty{display:none}' +
    '.lv-ligne .lv-statut{position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:8px;width:max-content;max-width:80vw;box-shadow:0 4px 12px rgba(0,0,0,.15)}' +
    '.lv-ligne{gap:14px;padding:6px 14px}.lv-ligne .lv-rond{width:50px;height:50px}.lv-ligne .lv-b svg{width:26px;height:26px}.lv-ligne .lv-b{font-size:13px}' +
    '.lv-lance{right:24px;bottom:100px;display:flex;align-items:center;gap:8px;background:#fff;color:' + couleur + ';border:2px solid ' + couleur + ';border-radius:30px;padding:10px 16px 10px 12px;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,.16)}' +
    '.lv-lance svg{width:24px;height:24px}' +
    '@keyframes lv-pulse{0%,100%{box-shadow:0 0 0 0 rgba(179,38,30,.5)}50%{box-shadow:0 0 0 10px rgba(179,38,30,0)}}' +
    '@media(prefers-reduced-motion:reduce){.lv-b.lv-ecoute .lv-rond{animation:none}}' +
    '[hidden].lv-bar,[hidden].lv-lance{display:none!important}';
  document.head.appendChild(st);

  var ICONES = {
    hautParleur: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    micro: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    repeter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path fill="currentColor" d="M19 3v5h-5zM5 21v-5h5z"/></svg>'
  };

  function bouton(icone, texte, aide) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'lv-b';
    b.setAttribute('aria-label', aide);
    b.innerHTML = '<span class="lv-rond">' + ICONES[icone] + '</span><span class="lv-t">' + texte + '</span>';
    return b;
  }

  var barre = document.createElement('div');
  barre.className = 'lv-bar';
  barre.setAttribute('role', 'toolbar');
  barre.setAttribute('aria-label', 'Léa vocale');
  barre.hidden = true;
  var bEcouter = bouton('hautParleur', 'Écouter', 'Lecture à voix haute des réponses de Léa');
  var bParler = bouton('micro', 'Parler', 'Parler à Léa au lieu d’écrire');
  var bRepeter = bouton('repeter', 'Répéter', 'Réécouter la dernière réponse de Léa');
  var statut = document.createElement('div');
  statut.className = 'lv-statut';
  statut.setAttribute('aria-live', 'polite');
  if (peutLire) barre.appendChild(bEcouter);
  if (Reco) barre.appendChild(bParler);
  if (peutLire) barre.appendChild(bRepeter);
  barre.appendChild(statut);

  var lance = document.createElement('button');
  lance.type = 'button';
  lance.className = 'lv-lance';
  lance.hidden = true;
  lance.setAttribute('aria-label', 'Léa vocale : Léa vous parle et vous écoute. Ouvrir la conversation avec la voix.');
  lance.innerHTML = ICONES.hautParleur + '<span>Léa vocale</span>';

  // ---------- Texte à lire
  function texteDe(bloc) {
    if (!bloc || typeof bloc !== 'object') return '';
    if (bloc.type === 'text' || bloc.type === 'markdown') return String(bloc.text || bloc.markdown || '');
    if (bloc.type === 'bubble') return texteDe(bloc.block);
    if (bloc.type === 'image') return 'Une image est affichée.';
    if (bloc.type === 'column' || bloc.type === 'row') {
      var boutons = (bloc.blocks || []).filter(function (b) { return b && b.type === 'button'; });
      var autres = (bloc.blocks || []).filter(function (b) { return b && b.type !== 'button'; });
      var t = autres.map(texteDe).filter(Boolean).join(' ');
      if (boutons.length) {
        var noms = boutons.map(function (b) { return String(b.text || '').trim(); }).filter(Boolean);
        var liste = noms.length > 1 ? noms.slice(0, -1).join(', ') + ', ou ' + noms[noms.length - 1] : noms[0];
        t += (t ? ' ' : '') + 'Choix possibles : ' + liste + '.' + (Reco ? ' Dites votre choix ou appuyez dessus.' : '');
      }
      return t;
    }
    return '';
  }

  function nettoyer(t) {
    return t
      .replace(/https?:\/\/\S+/g, 'le lien affiché à l’écran')
      .replace(/[*_`#>]+/g, ' ')
      .replace(/:\s*\n\s*[-•]\s+/g, ' : ')
      .replace(/\n\s*[-•]\s+/g, ', ')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/(\d)\s?m²/g, '$1 mètres carrés')
      .replace(/\b(\d{1,2})\s?h\s?00\b/g, '$1 heures')
      .replace(/\b(\d{1,2})\s?h\s?(\d{2})\b/g, '$1 heures $2')
      .replace(/\b(\d{1,2})\s?h\b/g, '$1 heures')
      .replace(/\bT(\d)\b/g, 'T $1')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/([^.!?:;,])\s*\n\s*/g, '$1. ')
      .replace(/\s*\n\s*/g, ' ')
      .replace(/\.\s*\./g, '.')
      .replace(/([:;,!?])\s*\./g, '$1')
      .replace(/\s+([.,])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  // ---------- Voix
  // Voix féminine française la plus naturelle disponible sur l'appareil du visiteur
  var FEMININES = /audrey|aur[ée]lie|marie|am[ée]lie|c[ée]line|chantal|julie|hortense|denise|[ée]lo[ïi]se|vivienne|brigitte|coralie|jacqueline|jos[ée]phine|yvette|sylvie|virginie|charline|ariane|florence|juliette|manon|oc[ée]ane|google fran[çc]ais/i;
  var MASCULINES = /thomas|henri|paul|claude|r[ée]my|remi|nicolas|jacques|daniel|antoine|jean|alain|fabrice|g[ée]rard|maurice|yves|j[ée]r[ôo]me|guillaume|louis|maxime|gr[ée]goire|eddy|reed|rocko|grandpa|grand-p[èe]re/i;
  var GADGETS = /eddy|reed|rocko|grandpa|grandma|flo\b|sandy|shelley|bad news|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox|albert|fred|junior|kathy|ralph/i;
  var QUALITE = /premium|enhanced|am[ée]lior[ée]e|natural|neural|online|naturelle|google/i;
  function noteVoix(v) {
    if (!/^fr/i.test(v.lang) || GADGETS.test(v.name)) return -1;
    var n = 0;
    if (FEMININES.test(v.name)) n += 100;
    else if (MASCULINES.test(v.name)) n -= 100;
    if (/fr[-_]FR/i.test(v.lang)) n += 20;
    if (QUALITE.test(v.name)) n += 15;
    return n;
  }
  var voix = null, voixFeminine = false;
  function choisirVoix() {
    if (!peutLire) return;
    var meilleure = null, note = -1;
    synth.getVoices().forEach(function (v) { var x = noteVoix(v); if (x > note) { note = x; meilleure = v; } });
    voix = meilleure;
    voixFeminine = !!meilleure && FEMININES.test(meilleure.name);
  }
  if (peutLire) { choisirVoix(); synth.onvoiceschanged = choisirVoix; }

  var entretien = null;
  function dire(texte, garder) {
    if (!peutLire || !texte) return;
    if (!garder) synth.cancel();
    if (!voix) choisirVoix();
    // Une seule lecture par réponse, pour une voix fluide, sans pauses entre les morceaux
    var u = new SpeechSynthesisUtterance(nettoyer(texte));
    u.lang = voix ? voix.lang : 'fr-FR';
    if (voix) u.voice = voix;
    u.rate = 1.03;
    u.pitch = voixFeminine ? 1 : 1.12; // si l'appareil n'a aucune voix féminine, voix un peu plus aiguë
    u.onstart = entretenir;
    synth.speak(u);
  }
  // Chrome sur ordinateur arrête les voix en ligne au bout d'environ 15 secondes : on relance discrètement
  function entretenir() {
    if (entretien || !voix || voix.localService !== false) return;
    entretien = setInterval(function () {
      if (!synth.speaking) { clearInterval(entretien); entretien = null; return; }
      synth.pause(); synth.resume();
    }, 10000);
  }

  // Petit bip : « vous pouvez parler »
  function bip() {
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      var ctx = new C(), o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.08;
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.15);
      o.onended = function () { ctx.close(); };
    } catch (e) {}
  }

  // ---------- Micro
  function ecouter() {
    if (!Reco || !bp) return;
    if (ecoute) { ecoute.stop(); return; }
    if (peutLire) synth.cancel();
    var r = new Reco();
    r.lang = 'fr-FR';
    r.interimResults = true;
    r.maxAlternatives = 1;
    var final = '';
    r.onstart = function () { bParler.classList.add('lv-ecoute'); bParler.querySelector('.lv-t').textContent = 'J’écoute…'; statut.textContent = 'Parlez, je vous écoute.'; bip(); };
    r.onresult = function (e) {
      var t = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else t += e.results[i][0].transcript;
      }
      statut.textContent = (final + t).trim();
    };
    r.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        statut.textContent = 'Le micro est bloqué : autorisez-le dans votre navigateur.';
        dire('Le micro est bloqué. Autorisez le micro dans votre navigateur, puis réessayez.');
      } else if (e.error === 'no-speech') {
        statut.textContent = 'Je n’ai rien entendu. Appuyez sur Parler et réessayez.';
      }
    };
    r.onend = function () {
      ecoute = null;
      bParler.classList.remove('lv-ecoute');
      bParler.querySelector('.lv-t').textContent = 'Parler';
      var texte = final.trim();
      if (texte) {
        statut.textContent = '« ' + texte + ' »';
        setTimeout(function () { if (statut.textContent === '« ' + texte + ' »') statut.textContent = ''; }, 6000);
        if (!actif) activer(true, true); // qui parle veut entendre la réponse
        bp.sendMessage(texte);
      }
    };
    ecoute = r;
    try { r.start(); } catch (e) { ecoute = null; }
  }

  // ---------- États
  function activer(oui, silencieux) {
    actif = oui;
    try { sessionStorage.setItem(CLE, oui ? '1' : '0'); } catch (e) {}
    bEcouter.setAttribute('aria-pressed', String(oui));
    bEcouter.querySelector('.lv-t').textContent = oui ? 'Voix activée' : 'Écouter';
    if (!oui && peutLire) synth.cancel();
    if (oui && !silencieux) {
      dire('Mode vocal activé. Je lirai mes réponses à voix haute.' +
        (Reco ? ' Pour me parler, appuyez sur le bouton Parler, puis parlez après le bip.' : '') +
        (dernier ? ' Ma dernière réponse : ' + dernier : ''));
    }
  }

  function placer() {
    if (!ouvert) return;
    var fen = trouverFenetre();
    var vw = window.innerWidth, vh = window.innerHeight;
    barre.classList.remove('lv-ligne');
    barre.style.cssText = '';
    if (fen) {
      var r = fen.getBoundingClientRect();
      if (r.width > 0 && r.left >= 110) {
        // À gauche de la fenêtre de Léa, aligné sur son bas
        barre.style.right = (vw - r.left + 14) + 'px';
        barre.style.bottom = Math.max(vh - r.bottom, 12) + 'px';
        return;
      }
      // Fenêtre en plein écran (téléphone) : rangée de boutons en haut de la conversation, sous l'en-tête,
      // pour ne cacher ni les derniers messages, ni les boutons de choix, ni la zone de saisie
      barre.classList.add('lv-ligne');
      barre.style.top = Math.max(r.top, 0) + 92 + 'px';
      return;
    }
    barre.classList.add('lv-ligne');
    barre.style.top = '92px';
  }

  // La fenêtre Botpress est dans un shadow DOM ouvert
  function trouverFenetre() {
    var hotes = document.querySelectorAll('*');
    for (var i = 0; i < hotes.length; i++) {
      var sr = hotes[i].shadowRoot;
      if (!sr) continue;
      var f = sr.querySelector('.bpWebchat');
      if (f) return f;
    }
    return null;
  }

  function rafraichir() {
    barre.hidden = !(dispo && ouvert);
    lance.hidden = !(dispo && !ouvert);
    if (!barre.hidden) { placer(); setTimeout(placer, 350); }
    if (!dispo) {
      if (peutLire) synth.cancel();
      if (ecoute) ecoute.stop();
    }
  }

  // ---------- Branchement sur Léa
  function identifiantVisiteur() {
    if (!bp.getUser) return;
    Promise.resolve(bp.getUser()).then(function (u) {
      if (u && u.id) { monId = u.id; return; }
      // userKey : jeton dont la partie centrale contient l'identifiant du visiteur
      var p = u && u.userKey && u.userKey.split('.')[1];
      if (p) monId = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))).id || null;
    }).catch(function () {});
  }

  function brancher() {
    bp = window.botpress;
    if (!bp || !bp.on) return false;
    bp.on('webchat:ready', identifiantVisiteur);
    bp.on('webchat:opened', function () { ouvert = true; rafraichir(); });
    bp.on('webchat:closed', function () { ouvert = false; if (peutLire) synth.cancel(); if (ecoute) ecoute.stop(); rafraichir(); });
    bp.on('message', function (m) {
      if (!m || !monId || m.authorId === monId) return;
      if (m.timestamp && Date.parse(m.timestamp) < debutPage - 5000) return; // historique rechargé
      var t = texteDe(m.block);
      if (!t) return;
      // Les boutons de choix arrivent juste après le texte : on les enchaîne sans couper
      var suite = /^Choix possibles|^Choisissez|^Confirmez/.test(t) || (m.block && m.block.type === 'column');
      dernier = suite && dernier ? dernier + ' ' + t : t;
      if (actif && dispo) dire(t, suite);
    });
    identifiantVisiteur();
    return true;
  }

  bEcouter.addEventListener('click', function () { activer(!actif); });
  bParler.addEventListener('click', ecouter);
  bRepeter.addEventListener('click', function () {
    if (dernier) dire(dernier);
    else dire('Léa n’a pas encore répondu. Posez votre question en appuyant sur Parler.');
  });
  lance.addEventListener('click', function () {
    if (!bp) return;
    activer(true, true);
    bp.open();
    dire('Bonjour, je suis Léa.' + (Reco ? ' Appuyez sur le bouton Parler, puis posez votre question après le bip.' : ' Écrivez votre question, je vous lirai mes réponses.'));
  });
  window.addEventListener('resize', placer);

  function demarrer() {
    document.body.appendChild(barre);
    document.body.appendChild(lance);
    activer(actif, true);
    rafraichir();
    if (!brancher()) {
      var t = setInterval(function () { if (brancher()) { clearInterval(t); rafraichir(); } }, 200);
      setTimeout(function () { clearInterval(t); }, 20000);
    }
  }
  if (document.body) demarrer(); else document.addEventListener('DOMContentLoaded', demarrer);

  // Diagnostic : ajouter ?voix à l'adresse de la page pour voir et écouter les voix françaises de l'appareil
  if (peutLire && /[?&]voix\b/.test(location.search)) {
    var afficherVoix = function () {
      var vs = synth.getVoices().filter(function (v) { return /^fr/i.test(v.lang); });
      if (!vs.length) return;
      choisirVoix();
      var d = document.getElementById('lv-diag') || document.createElement('div');
      d.id = 'lv-diag';
      d.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;max-height:70vh;overflow:auto;z-index:10002;background:#fff;color:#14202c;border:2px solid ' + couleur + ';border-radius:10px;padding:12px;font:15px/1.35 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25)';
      d.innerHTML = '<b>Voix françaises de cet appareil (' + vs.length + ')</b><br><small>Version Léa vocale : 3. ★ = voix choisie par Léa</small>';
      vs.forEach(function (v) {
        var l = document.createElement('div');
        l.style.cssText = 'display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-top:1px solid #ddd';
        var nom = document.createElement('span');
        nom.textContent = (v === voix ? '★ ' : '') + v.name + ' (' + v.lang + (v.localService === false ? ', en ligne' : '') + ')';
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = 'Écouter';
        b.style.cssText = 'min-height:40px;padding:0 12px;border-radius:6px;border:1px solid ' + couleur + ';background:#fff;color:' + couleur + ';font-weight:600';
        b.onclick = function () { synth.cancel(); var u = new SpeechSynthesisUtterance('Bonjour, je suis Léa, l’assistante de l’agence. Je vous propose demain à 14 heures, ou à 16 heures 30.'); u.voice = v; u.lang = v.lang; u.rate = 1.03; synth.speak(u); };
        l.appendChild(nom); l.appendChild(b); d.appendChild(l);
      });
      var f = document.createElement('button');
      f.type = 'button'; f.textContent = 'Fermer';
      f.style.cssText = 'margin-top:8px;min-height:40px;width:100%;border-radius:6px;border:0;background:' + couleur + ';color:#fff;font-weight:600';
      f.onclick = function () { d.remove(); };
      d.appendChild(f);
      if (!d.parentNode) document.body.appendChild(d);
    };
    setTimeout(afficherVoix, 800);
    if (synth.addEventListener) synth.addEventListener('voiceschanged', afficherVoix);
  }

  window.LeaVocale = {
    disponible: function (oui) { dispo = !!oui; if (!dispo && actif) activer(false, true); rafraichir(); }
  };
})();
