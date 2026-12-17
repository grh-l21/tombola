// Stand-App: Verkauf, Ziehung, Einstellungen. Alles liegt im Speicher dieses Geräts.
(function () {
  // Die Stand-App läuft nie eingebettet in einer fremden Seite – dort könnte jemand Tipper auf ihre Knöpfe lenken.
  if (window.top !== window.self) {
    document.body.textContent = 'Die VTR Lose-App lässt sich nicht in andere Seiten einbetten. Bitte direkt öffnen.';
    return;
  }
  const T = window.Tombola;
  const DATEN = window.TOMBOLA_DATEN;
  const PREISE = DATEN.preise;
  const LS_CONFIG = 'tombola.config.v1';
  const LS_STAND = 'tombola.stand.v1';
  const LS_SYNC = 'tombola.sync.v1';
  const LS_ADMIN = 'tombola.admin.v1';

  const $ = (id) => document.getElementById(id);
  const el = (tag, klasse, text) => {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const zahl = (n) => Number(n).toLocaleString('de-AT');
  const preisVon = (id) => PREISE.find((p) => p.id === id);
  // Sofortgewinn: ein Teil eines Preises wird gleich aufgerubbelt (daten.js "sofort"). Bei der Ziehung gilt für
  // diesen Preis nur noch, was niemand aufgerubbelt hat – deshalb fragt die Ziehung immer nach preiseJetzt().
  const SOFORT = DATEN.sofort && preisVon(DATEN.sofort.preis) ? DATEN.sofort : null;
  const SOFORT_NAME = SOFORT ? preisVon(SOFORT.preis).name : 'Sofortgewinn';
  // Hat der Preis ein Foto (daten.js "bild"), steht es überall dort, wo der Stand einen Sofortgewinn vor sich hat:
  // als kleine helle Kachel wie am Los des Kunden, mit dem Vermerk aus den Daten (z. B. dass es nur ein Beispielbild ist).
  const SOFORT_FOTO = SOFORT && preisVon(SOFORT.preis).bild ? { bild: preisVon(SOFORT.preis).bild, hinweis: preisVon(SOFORT.preis).bildHinweis || '' } : null;
  const sofortKachel = () => {
    if (!SOFORT_FOTO) return [];
    const kachel = el('span', 'foto-kachel');
    const bild = el('img');
    bild.src = SOFORT_FOTO.bild;
    bild.alt = '';   // der Name des Gewinns steht daneben
    kachel.append(bild);
    if (SOFORT_FOTO.hinweis) kachel.append(el('small', 'vermerk', SOFORT_FOTO.hinweis));
    return [kachel];
  };
  const preiseJetzt = () => T.preiseZurZiehung(PREISE, SOFORT, stand);

  // ---------- Speicher ----------
  // "kaputt" merkt sich, was sich zuletzt nicht speichern ließ (Speicher voll, privater Modus).
  // Solange etwas darin steht, gilt, was dieses Fenster im Kopf hat – der ältere Stand im Gerät würde neue Lose überschreiben.
  const kaputt = new Set();
  try {
    localStorage.setItem('tombola.test', '1');
    localStorage.removeItem('tombola.test');
  } catch (e) { kaputt.add('tombola.test'); }
  const speicherOk = () => kaputt.size === 0;

  function lesen(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function schreiben(key, wert) {
    const vorher = speicherOk();
    let ok = true;
    try {
      localStorage.setItem(key, JSON.stringify(wert));
      kaputt.delete(key);
      kaputt.delete('tombola.test');
    } catch (e) {
      ok = false;
      kaputt.add(key);
    }
    $('speicherWarnung').hidden = speicherOk();
    if (vorher && !ok) speicherAlarm();
    return ok;
  }
  // Einmal deutlich sagen, sobald das Speichern ausfällt – die Leiste oben übersieht man im Verkauf leicht.
  function speicherAlarm() {
    setTimeout(() => {
      if ($('frageDialog').open) return;
      frage('Achtung: Dieses Gerät kann gerade nicht speichern (Speicher voll oder privater Modus). '
        + 'Was ab jetzt verkauft wird, geht beim Schließen der App verloren'
        + (sync ? ', sobald es nicht in der gemeinsamen Liste angekommen ist' : '')
        + '. Bitte jetzt oben auf „Jetzt sichern“ tippen und an diesem Gerät nicht weiterverkaufen.', 'OK');
    }, 0);
  }

  let config = T.configPruefen(lesen(LS_CONFIG));
  let stand = T.standPruefen(lesen(LS_STAND));
  const standSpeichern = () => schreiben(LS_STAND, stand);
  const configSpeichern = () => schreiben(LS_CONFIG, config);

  // Merkzettel für die gemeinsame Liste mehrerer Geräte; null = dieses Gerät verkauft nur für sich.
  function syncLesen() {
    const s = lesen(LS_SYNC);
    if (!s || typeof s !== 'object' || !s.code || !s.geraet || !s.offen) return null;
    if (!Array.isArray(s.offen.aus)) s.offen.aus = [];   // Merkzettel aus einer älteren Fassung der App
    if (!Array.isArray(s.offen.gew)) s.offen.gew = [];
    return s;
  }
  let sync = syncLesen();
  // Merker "eingerichtet": An diesem Gerät hat jemand "Tombola einrichten" gewählt (oder es hat schon allein verkauft).
  // Ohne ihn und ohne gemeinsame Liste zeigt das Gerät nur die Startseite.
  let eingerichtet = lesen(LS_ADMIN) === true;
  function eingerichtetSetzen(an) {
    eingerichtet = an;
    if (an) { schreiben(LS_ADMIN, true); return; }
    try { localStorage.removeItem(LS_ADMIN); kaputt.delete(LS_ADMIN); } catch (e) { /* privater Modus */ }
  }
  // Lose und Merkzettel gehören zusammen: Der Merkzettel sagt, was die gemeinsame Liste schon geliefert hat.
  // Lässt sich die Liste nicht speichern, bleibt auch der alte Merkzettel im Gerät stehen – sonst würden nach einem
  // Neustart Lose der anderen Geräte fehlen, ohne dass die App sie noch einmal holt.
  function syncSpeichern() {
    if (kaputt.has(LS_STAND)) { kaputt.add(LS_SYNC); return false; }
    if (sync) return schreiben(LS_SYNC, sync);
    try { localStorage.removeItem(LS_SYNC); kaputt.delete(LS_SYNC); } catch (e) { /* privater Modus */ }
    $('speicherWarnung').hidden = speicherOk();
    return true;
  }
  function standUndSyncSpeichern() {
    standSpeichern();
    return syncSpeichern();
  }

  // Maßgeblich ist der Speicher des Geräts, nicht dieses Fenster. Ist die App ein zweites Mal offen
  // (zweiter Tab, ein Fenster von gestern), hat das andere Fenster vielleicht inzwischen verkauft.
  // Darum vor jeder Änderung neu lesen – sonst überschreibt ein altes Fenster die Lose des anderen.
  function nachladen() {
    if (kaputt.has('tombola.test')) return;   // dieses Gerät speichert gar nichts
    if (!kaputt.has(LS_STAND)) {
      const s = lesen(LS_STAND);
      if (s) stand = T.standPruefen(s);
    }
    if (!kaputt.has(LS_CONFIG)) {
      const c = lesen(LS_CONFIG);
      if (c) config = T.configPruefen(c);
    }
    if (!kaputt.has(LS_SYNC) && !kaputt.has(LS_STAND)) sync = syncLesen();
    if (!kaputt.has(LS_ADMIN)) eingerichtet = lesen(LS_ADMIN) === true;
  }
  // Hinter einem offenen Los wird nicht neu gezeichnet – die Listen würden das Ergebnis verraten.
  const losOffen = () => $('losDialog').open || $('paketDialog').open;
  function auffrischen() {
    nachladen();
    if (!losOffen()) zeichnen();
  }
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === LS_STAND || e.key === LS_CONFIG || e.key === LS_SYNC || e.key === LS_ADMIN) auffrischen();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { auffrischen(); abgleichen(); } });
  window.addEventListener('pageshow', (e) => { if (e.persisted) auffrischen(); });

  function rand01() {
    const b = new Uint32Array(1);
    crypto.getRandomValues(b);
    return b[0] / 4294967296;
  }

  // ---------- Warten ----------
  // Braucht eine Anfrage an die gemeinsame Liste länger als einen Augenblick, sagt ein Fenster, worauf gewartet wird –
  // sonst sähe es aus, als wäre der Tipper nicht angekommen. Solange es offen ist, lässt sich nichts doppelt antippen.
  // Geht es schnell (unter 0,4 Sekunden), erscheint gar nichts – länger soll ein Tipper aber nie ohne Antwort bleiben.
  async function warten(text, versprechen) {
    const d = $('warteDialog');
    const spaeter = setTimeout(() => {
      $('warteText').textContent = text;
      if (!d.open) d.showModal();
    }, 400);
    try {
      return await versprechen;
    } finally {
      clearTimeout(spaeter);
      if (d.open) d.close();
    }
  }
  $('warteDialog').addEventListener('cancel', (e) => e.preventDefault());   // "Esc" bricht die Anfrage nicht ab

  // ---------- Rückfrage ----------
  function frage(text, ja) {
    return new Promise((fertig) => {
      const d = $('frageDialog');
      $('frageText').textContent = text;
      $('frageJa').textContent = ja || 'Ja';
      d.returnValue = 'nein';
      d.addEventListener('close', () => fertig(d.returnValue === 'ja'), { once: true });
      // Reine Mitteilungen ("OK") brauchen kein "Abbrechen".
      const nurOk = ja === 'OK';
      $('frageNein').hidden = nurOk;
      d.showModal();
      (nurOk ? $('frageJa') : $('frageNein')).focus();
    });
  }

  function herunterladen(name, inhalt) {
    const blob = new Blob([JSON.stringify(inhalt, null, 2)], { type: 'application/json' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- Texte ----------
  const GETRAENK_TEXT = 'Glühwein oder Schnaitl Bier';
  function ergebnisText(erg) {
    if (erg === T.GETRAENK) return 'Getränk';
    if (erg === T.TOPF) return 'Preistopf';
    if (erg === T.SOFORT) return 'Sofortgewinn';
    return 'Altes Los';   // aus einem Testlauf vor der Umstellung auf zwei Los-Arten
  }
  // Der Zusatz in den Listen: Bei einem Getränke-Los ist mit „ausgegeben“ alles gesagt, sonst steht dabei, was ausgegeben ist.
  // Eintrag in den Listen: Art des Loses und – fett – ob das Getränk schon ausgegeben ist.
  function ergFeld(los) {
    const feld = el('span', 'erg' + (los.erg === T.GETRAENK && !los.storno ? ' marke-g' : ''), ergebnisText(los.erg) + (los.storno ? ' (storniert)' : ''));
    if (los.aus && !los.storno) feld.append(los.erg === T.GETRAENK ? ' · ' : ' · Getränk ', el('b', '', 'ausgegeben'));
    return feld;
  }
  const uhrzeit = (t) => new Date(t).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });

  function losSeite() {
    // Auf der echten Adresse ohne ".html" – sonst leitet der Server um, und ältere iPhones und iPads verlieren dabei das Los (logik.js).
    return T.losSeite(config.losSeite || new URL('los.html', location.href).href, DATEN.adresse);
  }
  const nurDiesesGeraet = () => !config.losSeite && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

  // ---------- Reiter ----------
  const reiter = Array.from(document.querySelectorAll('.reiter button'));
  function zeige(ansicht) {
    reiter.forEach((b) => {
      const an = b.dataset.ansicht === ansicht;
      b.setAttribute('aria-selected', String(an));
      b.tabIndex = an ? 0 : -1;
    });
    ['verkauf', 'pruefen', 'board', 'ziehung', 'einstellungen'].forEach((id) => { $(id).hidden = id !== ansicht; });
    zeichnen();
  }
  reiter.forEach((b) => b.addEventListener('click', () => zeige(b.dataset.ansicht)));

  // Admin oder Verkäufer: Ein Gerät, das einer gemeinsamen Liste nur beigetreten ist, sieht Verkauf, Prüfen und Einstellungen –
  // dort nur das, was es selbst betrifft, und die Preise.
  // Alles andere (Ziehung, Preis, Quote, Adressen, Löschen für alle) bleibt beim Admin. Was dazugehört, trägt die Klasse "nur-admin".
  // Ein Gerät ohne gemeinsame Liste zeigt nur die Startseite, bis dort jemand "Tombola einrichten" wählt.
  // Gibt es gar keine gemeinsame Liste zum Beitreten, wäre die Startseite eine Sackgasse – dann sieht das Gerät alles.
  const rolle = () => T.rolle(sync, eingerichtet || !ABLAGE);
  const verkaeufer = () => rolle() === 'verkauf';
  function ansichtAnwenden() {
    // Ein Gerät, das schon für sich allein verkauft hat, gilt als eingerichtet – seine Lose bleiben sichtbar.
    if (!sync && !eingerichtet && stand.lose.length) eingerichtetSetzen(true);
    const r = rolle();
    const v = r === 'verkauf';
    document.body.classList.toggle('verkaeufer', v);
    document.body.classList.toggle('start', r === 'start');
    // Steht das Gerät gerade auf der Ziehung (eben erst beigetreten), geht es zurück zum Verkauf.
    // Auch von der Startseite aus beginnt ein Gerät nach dem Beitreten beim Verkauf.
    if ((v && !$('ziehung').hidden) || (r === 'start' && $('verkauf').hidden)) zeige('verkauf');
  }

  // Mit den Pfeiltasten von Reiter zu Reiter, wie bei Reitern üblich.
  document.querySelector('.reiter').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const sichtbar = reiter.filter((b) => !(verkaeufer() && b.classList.contains('nur-admin')));
    const i = sichtbar.indexOf(document.activeElement);
    if (i < 0) return;
    const ziel = sichtbar[(i + (e.key === 'ArrowRight' ? 1 : sichtbar.length - 1)) % sichtbar.length];
    ziel.focus();
    zeige(ziel.dataset.ansicht);
    e.preventDefault();
  });

  // ---------- Verkauf ----------
  let offenesLos = null;

  $('verkaufen').addEventListener('click', () => {
    nachladen();
    let los;
    try {
      los = T.verkaufen(stand, config, rand01, Date.now(), sync ? sync.geraet : 1, T.sofortGut(sync, stand));
    } catch (e) {
      frage(e.message, 'OK');
      return;
    }
    // Erst auf dem Gerät speichern, dann an die gemeinsame Liste schicken – so geht kein Los verloren, auch ohne Empfang.
    if (sync) T.abgleichVormerken(sync, { los: los.nr });
    standUndSyncSpeichern();
    zeigeLos(los);   // Die Listen dahinter werden erst nach dem Schließen neu gezeichnet – sonst verraten sie das Ergebnis.
    abgleichen();
  });

  // Im Verkaufsfenster ist rot, was als Nächstes zu tun ist: erst „Getränk ausgegeben“, danach „Fertig“.
  // Sonst tippt man nach dem Ausschenken auf das rote „Fertig“, und das Los ließe sich noch einmal einlösen.
  function hauptknopf(aus, fertig) {
    const offen = !aus.hidden;
    aus.classList.toggle('rot', offen);
    fertig.classList.toggle('rot', !offen);
  }

  function zeigeLos(los) {
    offenesLos = los;
    const link = T.losLink(losSeite(), los);
    $('qr').innerHTML = QR.svg(link);
    // Die Adresse selbst liest am Stand niemand – sie steckt im QR-Code. Die Zeile erscheint nur als Warnung.
    $('linkZeile').textContent = nurDiesesGeraet()
      ? 'Achtung: Dieser QR-Code führt auf „localhost“ und ist von Handys aus nicht erreichbar. Adresse in den Einstellungen eintragen.'
      : '';
    $('linkZeile').hidden = !nurDiesesGeraet();
    $('dNr').textContent = 'Nr. ' + T.nrText(los.nr);
    $('dCode').textContent = '';
    const feld = $('dErgebnis');
    feld.className = 'verdeckt';
    delete feld.dataset.art;
    feld.replaceChildren(el('span', '', 'Ergebnis zeigen'), el('small', '', 'für den Ausschank oder wenn kein Handy da ist'));
    $('dAus').hidden = true;
    hauptknopf($('dAus'), $('dFertig'));
    $('losDialog').showModal();
    $('dFertig').focus();
  }

  $('dErgebnis').addEventListener('click', () => {
    const los = offenesLos;
    const feld = $('dErgebnis');
    if (!los || feld.classList.contains('offen')) return;
    const bekannt = los.erg === T.GETRAENK || los.erg === T.TOPF || los.erg === T.SOFORT;
    feld.className = 'verdeckt offen' + (bekannt ? ' gewinn' : '');
    // Dieselben Farben wie am Handy: Getränk rot, Preistopf und Sofortgewinn nachtblau.
    feld.dataset.art = los.erg === T.GETRAENK ? 'getraenk' : los.erg === T.TOPF ? 'topf' : los.erg === T.SOFORT ? 'sofort' : 'alt';
    // Ein Getränk gibt es zu jedem Los – auch zum Los im Preistopf.
    const getraenk = los.aus ? 'Schon ausgegeben um ' + uhrzeit(los.aus) + '.' : GETRAENK_TEXT + ' – jetzt ausgeben.';
    if (los.erg === T.GETRAENK) {
      feld.replaceChildren(el('span', 'block', 'Ein Getränk'), el('small', 'aus-text', getraenk));
    } else if (los.erg === T.TOPF) {
      const dazu = el('span', 'dazu');
      dazu.append(el('b', '', 'Dazu ein Getränk'), el('small', 'aus-text', getraenk));
      feld.replaceChildren(el('small', '', 'Dieses Los liegt im'), el('span', 'block', 'Preistopf'),
        el('small', '', 'Losnummer und Prüfcode mitgeben.'), dazu);
    } else if (los.erg === T.SOFORT) {
      const dazu = el('span', 'dazu');
      dazu.append(el('b', '', 'Dazu ein Getränk'), el('small', 'aus-text', getraenk));
      feld.replaceChildren(...sofortKachel(), el('small', '', 'Sofortgewinn'), el('span', 'block', SOFORT_NAME),
        el('small', '', los.gew ? 'Schon übergeben um ' + uhrzeit(los.gew) + '.' : 'Abholung am Stand – unter „Prüfen“ wird die Übergabe vermerkt.'), dazu);
    } else {
      feld.replaceChildren(el('span', 'block', 'Altes Los'), el('small', '', 'Aus einem Testlauf vor der Umstellung – gilt nicht mehr.'));
    }
    $('dCode').textContent = 'Prüfcode ' + los.pruef;
    // Nach dem Ausschenken vermerken – dann fällt auf, wenn dasselbe Los später noch einmal gezeigt wird.
    $('dAus').hidden = !(bekannt && !los.aus && !los.storno);
    hauptknopf($('dAus'), $('dFertig'));
    // Am Handy steht die Knopfzeile fest am unteren Rand des Fensters. Das aufgedeckte Ergebnis rückt so weit herauf,
    // dass es ganz über den Knöpfen zu sehen ist – der QR-Code darf dafür nach oben wegrutschen.
    requestAnimationFrame(() => {
      const fenster = $('losDialog');
      const leiste = $('dFertig').parentElement;
      const fest = getComputedStyle(leiste).position === 'sticky' ? leiste.getBoundingClientRect().height : 0;
      const verdeckt = feld.getBoundingClientRect().bottom - (fenster.getBoundingClientRect().bottom - fest) + 6;
      if (verdeckt > 0) fenster.scrollTop += verdeckt;
    });
  });

  // Vermerkt die Ausgabe auf diesem Gerät und schickt sie an die gemeinsame Liste. Gibt das Los zurück.
  // was = 'gewinn': der Gewinn aus der Ziehung wurde übergeben; sonst das Getränk zum Los.
  function ausgegeben(nr, was) {
    nachladen();
    if (T.ausgeben(stand, nr, Date.now(), was) && sync) T.abgleichVormerken(sync, was === 'gewinn' ? { gew: nr } : { aus: nr });
    standUndSyncSpeichern();
    abgleichen();
    return stand.lose.find((l) => l.nr === nr);
  }
  $('dAus').addEventListener('click', () => {
    if (!offenesLos) return;
    const los = ausgegeben(offenesLos.nr);
    if (!los) return;
    offenesLos = los;
    $('dAus').hidden = true;
    hauptknopf($('dAus'), $('dFertig'));
    const klein = $('dErgebnis').querySelector('.aus-text');
    if (klein && los.aus) klein.textContent = 'Ausgegeben um ' + uhrzeit(los.aus) + '.';
    $('dFertig').focus();
  });

  $('dFertig').addEventListener('click', () => $('losDialog').close());
  // Storniert ein einzelnes Los nach Rückfrage – aus dem Verkaufsfenster und unter „Prüfen“, auch Tage nach dem Verkauf.
  // Liefert true, wenn storniert wurde.
  async function losStornieren(nr) {
    const vorher = stand.lose.find((l) => l.nr === nr);
    const schon = [];
    if (vorher && vorher.aus) schon.push('das Getränk');
    if (vorher && vorher.gew) schon.push('der Gewinn');
    const hinweis = schon.length ? ' Achtung: ' + schon.join(' und ') + (schon.length > 1 ? ' wurden' : ' wurde') + ' dazu schon ausgegeben.' : '';
    if (!await frage('Los Nr. ' + T.nrText(nr) + ' stornieren? Es zählt dann nicht mehr und nimmt an keiner Ziehung teil.' + hinweis, 'Stornieren')) return false;
    nachladen();
    if (PREISE.some((p) => T.gezogene(stand, p.id).includes(nr))) {
      await frage('Los Nr. ' + T.nrText(nr) + ' wurde schon gezogen und lässt sich nicht mehr stornieren. '
        + 'Soll der Preis neu vergeben werden, unter „Ziehung“ auf „Neu ziehen“ tippen.', 'OK');
      return false;
    }
    if (!T.stornieren(stand, nr)) return false;
    if (sync) T.abgleichVormerken(sync, { storno: nr });
    standUndSyncSpeichern();
    zeichnen();
    abgleichen();
    return true;
  }
  $('dStorno').addEventListener('click', async () => {
    const los = offenesLos;
    if (!los) return;
    if (await losStornieren(los.nr)) $('losDialog').close();
  });
  $('losDialog').addEventListener('close', () => { offenesLos = null; zeichnen(); $('verkaufen').focus(); });

  // ---------- Mehrere Lose auf einmal ----------
  // Der Kunde bekommt einen QR-Code für alle Lose. Jedes Los bleibt ein eigenes Los mit Nummer und Prüfcode.
  let offenesPaket = null;
  let menge = T.PAKET_MIN;
  const loseText = (n) => zahl(n) + (n === 1 ? ' Los' : ' Lose');

  // richtung 'auf' oder 'ab': Die Zahl rollt wie ein Zählwerk – die alte hinaus, die neue herein. Ohne Richtung steht sie gleich da.
  function mengeZeigen(richtung) {
    const feld = $('mengeZahl');
    const neu = el('span', 'rolle', String(menge));
    const alt = richtung ? feld.querySelector('.rolle:not(.raus)') : null;
    feld.replaceChildren(neu);
    if (alt) {
      alt.className = 'rolle raus ' + richtung;
      alt.setAttribute('aria-hidden', 'true');
      neu.classList.add('rein', richtung);
      feld.prepend(alt);
      setTimeout(() => alt.remove(), 260);
    }
    $('mengeMinus').disabled = menge <= T.PAKET_MIN;
    $('mengePlus').disabled = menge >= T.PAKET_MAX;
    $('mengeSumme').textContent = config.preis ? loseText(menge) + ' = ' + zahl(menge * config.preis) + ' €' : loseText(menge);
    $('mengeJa').textContent = loseText(menge) + ' verkaufen';
  }
  // Liefert true, solange es in dieselbe Richtung noch weitergeht.
  function mengeAendern(schritt) {
    const s = T.mengeSchritt(menge, schritt);
    if (!s.richtung) return false;
    menge = s.menge;
    mengeZeigen(s.richtung);
    // Ein kurzes Tippen im Handy, wo der Browser das erlaubt (Android). iPhones lassen Webseiten nicht vibrieren.
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* ohne Vibration geht es auch */ }
    return !!T.mengeSchritt(menge, schritt).richtung;
  }
  // Tippen zählt einen Schritt. Finger halten zählt nach einer kurzen Pause von selbst weiter, bis zur Grenze oder zum Loslassen.
  function mengeKnopf(id, schritt) {
    const knopf = $(id);
    let warte = null;
    let takt = null;
    let zuletztGehalten = 0;
    const stopp = () => { clearTimeout(warte); clearInterval(takt); warte = takt = null; };
    knopf.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      stopp();
      warte = setTimeout(() => {
        takt = setInterval(() => {
          zuletztGehalten = Date.now();
          if (!mengeAendern(schritt)) stopp();
        }, 130);
      }, 420);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => knopf.addEventListener(n, stopp));
    $('mengeDialog').addEventListener('close', stopp);
    knopf.addEventListener('contextmenu', (e) => e.preventDefault());
    // Nach dem Halten meldet der Browser beim Loslassen noch ein Tippen – das zählt nicht noch einmal.
    knopf.addEventListener('click', () => { if (Date.now() - zuletztGehalten > 400) mengeAendern(schritt); });
  }
  mengeKnopf('mengeMinus', -1);
  mengeKnopf('mengePlus', 1);

  $('mehrere').addEventListener('click', () => {
    const d = $('mengeDialog');
    menge = T.PAKET_MIN;
    mengeZeigen();
    d.returnValue = 'nein';
    d.addEventListener('close', () => { if (d.returnValue === 'ja') mehrereVerkaufen(menge); else $('mehrere').focus(); }, { once: true });
    d.showModal();
    $('mengePlus').focus();
  });

  function mehrereVerkaufen(anzahl) {
    nachladen();
    // Erst auf einer Kopie: Verkauft wird nur, wenn alle Nummern frei sind und alle Lose in einen QR-Code passen.
    const probe = { lose: stand.lose.slice() };
    let lose;
    try {
      lose = T.verkaufenMehrere(probe, config, rand01, Date.now(), sync ? sync.geraet : 1, anzahl, T.sofortGut(sync, stand));
      QR.svg(T.paketLink(losSeite(), lose));
    } catch (e) {
      frage(/QR-Code/.test(e.message) ? 'So viele Lose passen nicht in einen QR-Code. Bitte weniger Lose auf einmal verkaufen.' : e.message, 'OK');
      return;
    }
    stand.lose.push(...lose);
    if (sync) lose.forEach((los) => T.abgleichVormerken(sync, { los: los.nr }));
    standUndSyncSpeichern();
    zeigePaket(lose);
    abgleichen();
  }

  function zeigePaket(lose) {
    offenesPaket = { lose, offen: false };
    $('paketQr').innerHTML = QR.svg(T.paketLink(losSeite(), lose));
    $('paketLinkZeile').textContent = nurDiesesGeraet()
      ? 'Achtung: Dieser QR-Code führt auf „localhost“ und ist von Handys aus nicht erreichbar. Adresse in den Einstellungen eintragen.'
      : '';
    $('paketLinkZeile').hidden = !nurDiesesGeraet();
    $('pAnzahl').textContent = loseText(lose.length);
    const summe = lose.reduce((s, l) => s + (l.preis || 0), 0);
    $('pSumme').textContent = 'Nr. ' + T.nrText(lose[0].nr) + ' bis ' + T.nrText(lose[lose.length - 1].nr) + (summe ? ' · ' + zahl(summe) + ' €' : '');
    const feld = $('pErgebnis');
    feld.className = 'verdeckt';
    delete feld.dataset.art;
    feld.replaceChildren(el('span', '', 'Ergebnisse zeigen'), el('small', '', 'für den Ausschank oder wenn kein Handy da ist'));
    $('pAus').hidden = true;
    hauptknopf($('pAus'), $('pFertig'));
    $('paketDialog').showModal();
    $('paketDialog').scrollTop = 0;   // beim Wieder-Öffnen steht der QR-Code oben, nicht die Stelle von vorhin
    $('pFertig').focus();
  }

  // Das Fenster zeigt die Lose nicht einzeln: Der Kunde hat sie am Handy, und unter „Zuletzt verkauft“ stehen sie auch.
  // Nach „Ergebnisse zeigen“ steht nur da, was ein Kunde ohne Handy auf einem Zettel mitbekommt.
  function paketErgebnis() {
    const p = offenesPaket;
    const feld = $('pErgebnis');
    const n = p.lose.length;
    const topf = p.lose.filter((l) => l.erg === T.TOPF).length;
    const sofortZahl = p.lose.filter((l) => l.erg === T.SOFORT).length;
    const offen = p.lose.filter((l) => !l.aus).length;
    feld.className = 'verdeckt offen gewinn';
    feld.dataset.art = 'paket';
    const mitgeben = T.paketMitgeben(p.lose);
    const zettel = el('span', 'zettel');
    zettel.append(...mitgeben.map((los) => {
      const zeile = el('span', 'ziffern');
      zeile.append(el('b', '', 'Nr. ' + T.nrText(los.nr)), el('span', '', 'Prüfcode ' + los.pruef));
      // Dass die Lose im Preistopf liegen, steht schon darüber – eigens benannt wird nur der Sofortgewinn.
      if (los.erg === T.SOFORT) zeile.append(el('span', 'art', 'Sofortgewinn'));
      return zeile;
    }));
    const getraenk = !offen ? 'Alle Getränke sind ausgegeben.'
      : offen < n ? 'Noch ' + zahl(offen) + (offen === 1 ? ' Getränk' : ' Getränke') + ' auszugeben.'
      : GETRAENK_TEXT + ' – jetzt ausgeben.';
    feld.replaceChildren(
      el('span', 'block', zahl(n) + ' Getränke'),
      ...(sofortZahl ? [...sofortKachel(), el('small', 'sofort-zeile', (sofortZahl === 1 ? 'Ein Los ist ein Sofortgewinn: ' : zahl(sofortZahl) + ' Lose sind Sofortgewinne: ') + SOFORT_NAME + '.')] : []),
      el('small', '', topf ? zahl(topf) + (topf === 1 ? ' Los liegt' : ' Lose liegen') + ' im Preistopf – Losnummer und Prüfcode mitgeben.' : 'Kein Los im Preistopf.'),
      ...(mitgeben.length ? [zettel] : []),
      el('small', 'aus-text', getraenk)
    );
    $('pAus').hidden = !offen;
    hauptknopf($('pAus'), $('pFertig'));
    $('pAus').textContent = offen === n ? 'Getränke ausgegeben' : zahl(offen) + (offen === 1 ? ' Getränk ausgegeben' : ' Getränke ausgegeben');
  }

  $('pErgebnis').addEventListener('click', () => {
    if (!offenesPaket || offenesPaket.offen) return;
    offenesPaket.offen = true;
    paketErgebnis();
    // Wie beim einzelnen Los: Das aufgedeckte Ergebnis rückt so weit herauf, dass es ganz über den Knöpfen zu sehen ist.
    requestAnimationFrame(() => {
      const fenster = $('paketDialog');
      const feld = $('pErgebnis');
      const leiste = $('pFertig').parentElement;
      const fest = getComputedStyle(leiste).position === 'sticky' ? leiste.getBoundingClientRect().height : 0;
      const verdeckt = feld.getBoundingClientRect().bottom - (fenster.getBoundingClientRect().bottom - fest) + 6;
      if (verdeckt > 0) fenster.scrollTop += verdeckt;
    });
  });

  // Alle Getränke des Pakets auf einmal vermerken. Wer nur einen Teil holt: „Fertig“ – der Rest wird beim Prüfen vermerkt.
  $('pAus').addEventListener('click', () => {
    if (!offenesPaket) return;
    nachladen();
    const jetzt = Date.now();
    offenesPaket.lose.forEach((los) => {
      if (T.ausgeben(stand, los.nr, jetzt) && sync) T.abgleichVormerken(sync, { aus: los.nr });
    });
    standUndSyncSpeichern();
    abgleichen();
    offenesPaket.lose = offenesPaket.lose.map((los) => stand.lose.find((l) => l.nr === los.nr) || los);
    paketErgebnis();
    $('pFertig').focus();
  });

  $('pFertig').addEventListener('click', () => $('paketDialog').close());
  $('pStorno').addEventListener('click', async () => {
    const p = offenesPaket;
    if (!p) return;
    const n = p.lose.length;
    if (!await frage('Alle ' + loseText(n) + ' stornieren (Nr. ' + T.nrText(p.lose[0].nr) + ' bis ' + T.nrText(p.lose[n - 1].nr) + ')? '
      + 'Sie zählen dann nicht mehr und nehmen an keiner Ziehung teil.', 'Alle stornieren')) return;
    nachladen();
    const gezogen = p.lose.filter((los) => PREISE.some((preis) => T.gezogene(stand, preis.id).includes(los.nr)));
    if (gezogen.length) {
      await frage('Los Nr. ' + gezogen.map((l) => T.nrText(l.nr)).join(', ') + ' wurde schon gezogen und lässt sich nicht mehr stornieren. '
        + 'Es wurde kein Los storniert.', 'OK');
      return;
    }
    p.lose.forEach((los) => { if (T.stornieren(stand, los.nr) && sync) T.abgleichVormerken(sync, { storno: los.nr }); });
    standUndSyncSpeichern();
    $('paketDialog').close();
    zeichnen();
    abgleichen();
  });
  $('paketDialog').addEventListener('close', () => {
    offenesPaket = null;
    zeichnen();
    $('mehrere').focus();
  });

  // „Zuletzt verkauft“ zeigt zuerst die letzten 6 Lose. Darunter lassen sich ältere nachladen – zum Öffnen oder Stornieren.
  const LETZTE_START = 6;
  const LETZTE_SCHRITT = 30;
  let letzteZeigt = LETZTE_START;
  $('letzteMehr').addEventListener('click', () => { letzteZeigt += LETZTE_SCHRITT; zeichnen(); });

  function zeichneVerkauf() {
    const st = T.statistik(stand, Date.now());
    $('preisText').textContent = config.preis ? zahl(config.preis) + ' € pro Los' : '';
    $('zHeute').textContent = zahl(st.heute);
    $('zGesamt').textContent = zahl(st.gesamt);
    $('zEinnahmen').textContent = zahl(st.einnahmen);
    $('zGetraenk').textContent = zahl(st.getraenk);
    $('zTopf').textContent = zahl(st.topf);
    $('zSofortFeld').hidden = !SOFORT;
    if (SOFORT) {
      $('zSofort').textContent = zahl(st.sofort);
      $('zSofortText').textContent = SOFORT_NAME + ' aufgerubbelt (von ' + SOFORT.anzahl + ')';
    }

    const letzte = stand.lose.slice(-letzteZeigt).reverse();
    const rest = stand.lose.length - letzte.length;
    $('letzteMehr').hidden = rest <= 0;
    $('letzteMehr').textContent = 'Ältere Lose anzeigen (noch ' + zahl(Math.max(rest, 0)) + ')';
    const liste = $('letzte');
    $('letzteHinweis').hidden = !letzte.some((los) => !los.storno);
    if (!letzte.length) {
      liste.replaceChildren(el('li', 'leer', 'Noch kein Los verkauft.'));
      return;
    }
    liste.replaceChildren(...letzte.map((los) => {
      const li = el('li', los.storno ? 'storno' : '');
      const teile = [
        el('span', 'nr ziffern', 'Nr. ' + T.nrText(los.nr)),
        el('span', 'zeit ziffern', uhrzeit(los.t)),
        ergFeld(los)
      ];
      if (los.storno) {
        li.append(...teile);
      } else {
        // Antippen zeigt QR-Code und Storno noch einmal – falls der Kunde nicht gescannt hat oder das Fenster zu früh zu war.
        const knopf = el('button', 'eintrag');
        knopf.type = 'button';
        knopf.setAttribute('aria-label', 'Los Nr. ' + T.nrText(los.nr) + ' noch einmal zeigen');
        knopf.append(...teile);
        // Wurde es mit anderen zusammen verkauft, erscheint wieder der QR-Code für alle diese Lose.
        knopf.addEventListener('click', () => {
          const paket = T.paketVon(stand, los);
          if (paket.length > 1) zeigePaket(paket); else zeigeLos(los);
        });
        li.append(knopf);
      }
      return li;
    }));
  }

  // ---------- Board ----------
  // Wer wie viele Lose verkauft hat, und darunter alle verkauften Lose. Das Board soll anspornen – es ist nur zum Ansehen:
  // Die Zeilen sind keine Knöpfe, hier lässt sich kein Los öffnen oder stornieren.
  // Die Namen sind die Gerätenamen der gemeinsamen Liste (Vorname des Verkäufers); von Kunden steht nirgends etwas.
  const BOARD_SCHRITT = 30;
  let boardZeigt = BOARD_SCHRITT;
  $('boardMehr').addEventListener('click', () => { boardZeigt += 2 * BOARD_SCHRITT; zeichnen(); });
  function zeichneBoard() {
    const jetzt = Date.now();
    const geraete = !sync ? [{ nr: 1, name: 'Dieses Gerät' }]
      : sync.geraete && sync.geraete.length ? sync.geraete : [{ nr: sync.geraet, name: sync.name }];
    const rang = T.rangliste(stand, geraete, jetzt, sync ? sync.geraet : 1);
    const st = T.statistik(stand, jetzt);
    const lose = (n) => zahl(n) + (n === 1 ? ' Los' : ' Lose');
    $('boardSumme').textContent = !st.gesamt ? 'Noch kein Los verkauft. Wer macht den Anfang?'
      : (sync ? 'Zusammen verkauft: ' : 'Verkauft: ') + lose(st.gesamt) + ', davon heute ' + zahl(st.heute) + '.';
    const meiste = rang.length ? rang[0].lose : 0;
    $('boardRang').replaceChildren(...rang.map((z) => {
      const li = el('li', [z.ich ? 'ich' : '', z.lose && z.platz === 1 ? 'erster' : ''].join(' ').trim());
      const balken = el('span', 'balken');
      balken.style.width = (meiste ? Math.round(z.lose / meiste * 100) : 0) + '%';
      const name = el('span', 'name', z.name);
      if (z.ich && sync) name.append(el('b', 'du', 'Du'));
      name.append(el('small', '', z.heute ? 'heute ' + zahl(z.heute) : 'heute noch keines'));
      li.append(balken, el('span', 'platz ziffern', z.lose ? z.platz + '.' : '–'), name, el('span', 'anzahl ziffern', lose(z.lose)));
      return li;
    }));
    const alle = T.boardLose(stand, geraete);
    const heute = new Date(jetzt).toDateString();
    $('boardHinweis').hidden = !alle.length;
    $('boardLose').replaceChildren(...(alle.length ? alle.slice(0, boardZeigt).map((l) => {
      const li = el('li');
      li.append(
        el('span', 'nr ziffern', 'Nr. ' + T.nrText(l.nr)),
        el('span', 'zeit ziffern', new Date(l.t).toDateString() === heute ? uhrzeit(l.t) : wann(l.t)),
        el('span', 'erg', l.name)
      );
      return li;
    }) : [el('li', 'leer', 'Noch kein Los verkauft.')]));
    const rest = alle.length - boardZeigt;
    $('boardMehr').hidden = rest <= 0;
    $('boardMehr').textContent = 'Mehr anzeigen (noch ' + zahl(Math.max(rest, 0)) + ')';
  }

  // ---------- Ton für die Ziehung ----------
  // Trommelwirbel und Tusch entstehen im Gerät selbst (Web Audio) – es braucht keine Tondatei.
  // Am iPhone bleibt es still, solange der Stummschalter an der Seite an ist.
  const ton = (() => {
    let ac = null;
    let aus = null;
    let rauschen = null;
    let wirbel = null;        // { gain, takt }

    // Muss direkt auf einen Fingertipp hin aufgerufen werden, sonst gibt der Browser den Ton nicht frei.
    function bereit() {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ac = new AC();
        const druck = ac.createDynamicsCompressor();
        druck.threshold.value = -12;
        druck.ratio.value = 6;
        aus = ac.createGain();
        aus.gain.value = 0.9;
        aus.connect(druck);
        druck.connect(ac.destination);
        rauschen = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = rauschen.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended') ac.resume();
      return true;
    }

    // Ein Schlag auf die kleine Trommel: kurzes Rauschen für das Fell, ein tiefer Ton für den Kessel.
    function schlag(t, staerke, ziel) {
      const q = ac.createBufferSource();
      q.buffer = rauschen;
      q.playbackRate.value = 0.9 + Math.random() * 0.3;
      const f = ac.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2300;
      f.Q.value = 0.6;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(staerke, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      q.connect(f);
      f.connect(g);
      g.connect(ziel);
      q.start(t, Math.random() * 0.5, 0.12);
      const o = ac.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(215, t);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.05);
      const og = ac.createGain();
      og.gain.setValueAtTime(staerke * 0.45, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      o.connect(og);
      og.connect(ziel);
      o.start(t);
      o.stop(t + 0.08);
    }

    // Der Wirbel wird in den ersten Sekunden lauter und hält dann an, bis wirbelStopp() kommt.
    function wirbelStart() {
      if (!bereit()) return;
      wirbelStopp();
      const gain = ac.createGain();
      const jetzt = ac.currentTime;
      gain.gain.setValueAtTime(0.38, jetzt);
      gain.gain.linearRampToValueAtTime(1, jetzt + 6);
      gain.connect(aus);
      let naechster = jetzt + 0.05;
      let n = 0;
      const planen = () => {
        while (naechster < ac.currentTime + 0.18) {
          schlag(naechster, (n % 4 === 0 ? 0.9 : 0.55) + Math.random() * 0.1, gain);
          naechster += (1 / 27) * (0.92 + Math.random() * 0.16);
          n++;
        }
      };
      planen();
      wirbel = { gain, takt: setInterval(planen, 40) };
    }

    function wirbelStopp() {
      if (!wirbel) return;
      clearInterval(wirbel.takt);
      const g = wirbel.gain;
      g.gain.cancelScheduledValues(ac.currentTime);
      g.gain.setValueAtTime(g.gain.value, ac.currentTime);
      g.gain.linearRampToValueAtTime(0, ac.currentTime + 0.04);
      setTimeout(() => g.disconnect(), 400);
      wirbel = null;
    }

    // Tusch: Paukenschlag, Becken und ein kurzer, dann ein langer Bläser-Akkord ("Ta-daa").
    function tusch() {
      if (!bereit()) return;
      const t = ac.currentTime + 0.02;
      schlag(t, 0.8, aus);
      const pauke = ac.createOscillator();
      pauke.frequency.setValueAtTime(150, t);
      pauke.frequency.exponentialRampToValueAtTime(45, t + 0.3);
      const pg = ac.createGain();
      pg.gain.setValueAtTime(0.75, t);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      pauke.connect(pg);
      pg.connect(aus);
      pauke.start(t);
      pauke.stop(t + 0.5);

      const becken = ac.createBufferSource();
      becken.buffer = rauschen;
      becken.loop = true;
      const hoch = ac.createBiquadFilter();
      hoch.type = 'highpass';
      hoch.frequency.value = 5200;
      const bg = ac.createGain();
      bg.gain.setValueAtTime(0.0001, t);
      bg.gain.exponentialRampToValueAtTime(0.55, t + 0.01);
      bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
      becken.connect(hoch);
      hoch.connect(bg);
      bg.connect(aus);
      becken.start(t);
      becken.stop(t + 2);

      const akkord = (start, dauer, laut) => {
        const tief = ac.createBiquadFilter();
        tief.type = 'lowpass';
        tief.frequency.setValueAtTime(2600, start);
        tief.frequency.exponentialRampToValueAtTime(1200, start + dauer);
        const ag = ac.createGain();
        ag.gain.setValueAtTime(0.0001, start);
        ag.gain.exponentialRampToValueAtTime(laut, start + 0.025);
        ag.gain.setValueAtTime(laut, start + dauer * 0.55);
        ag.gain.exponentialRampToValueAtTime(0.0001, start + dauer);
        tief.connect(ag);
        ag.connect(aus);
        [261.63, 329.63, 392.0, 523.25].forEach((hz, i) => {
          const o = ac.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = hz;
          o.detune.value = (i % 2 ? 6 : -6);
          o.connect(tief);
          o.start(start);
          o.stop(start + dauer + 0.05);
        });
      };
      akkord(t, 0.14, 0.1);
      akkord(t + 0.19, 1.25, 0.13);
    }

    return { bereit, wirbelStart, wirbelStopp, tusch };
  })();

  $('tonTest').addEventListener('click', () => {
    if (!ton.bereit()) {
      frage('Dieses Gerät kann den Ton für die Ziehung nicht abspielen.', 'OK');
      return;
    }
    ton.wirbelStart();
    setTimeout(() => { ton.wirbelStopp(); ton.tusch(); }, 2500);
  });

  // ---------- Ziehung als Auftritt ----------
  // Das Los ist da schon gezogen und gespeichert. Die Zahlen rollen nur für die Spannung,
  // bis jemand "Aufdecken" antippt – dann steht die gezogene Nummer da.
  let ziehRollen = null;
  function ziehShow(p, nr, imTopf, wievielte) {
    const d = $('ziehDialog');
    const zahlFeld = $('ziehZahl');
    $('ziehDach').textContent = p.ziehungen > 1 ? 'Ziehung ' + wievielte + ' von ' + p.ziehungen : 'Ziehung';
    $('ziehPreis').textContent = p.name;
    $('ziehUnter').textContent = zahl(imTopf) + (imTopf === 1 ? ' Los' : ' Lose') + ' im Topf';
    $('ziehAufdecken').hidden = false;
    $('ziehFertig').hidden = true;
    // Gezeigt werden beim Rollen echte Losnummern aus dem Verkauf – bei wenigen Losen aufgefüllt, damit es nichts verrät.
    const vorrat = stand.lose.filter((l) => !l.storno).map((l) => l.nr);
    const hoechste = vorrat.reduce((m, n) => Math.max(m, n), 30);
    while (vorrat.length < 12) vorrat.push(1 + Math.floor(Math.random() * hoechste));
    // Mit mehreren Geräten sind die Losnummern fünf- oder sechsstellig (Gerät 15 zählt ab 150001): Dann wird die Zahl kleiner gesetzt.
    const lang = String(Math.max(nr, hoechste)).length > 4 ? ' lang' : '';
    zahlFeld.className = 'zieh-zahl ziffern rollt' + lang;
    clearInterval(ziehRollen);
    ziehRollen = setInterval(() => {
      zahlFeld.textContent = T.nrText(vorrat[Math.floor(Math.random() * vorrat.length)]);
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 450 : 70);   // „Bewegung reduzieren“: Die Zahlen wechseln ruhig statt zu flimmern
    zahlFeld.textContent = T.nrText(vorrat[0]);
    d.dataset.nr = String(nr);
    if (!d.open) d.showModal();
    $('ziehAufdecken').focus();
    ton.wirbelStart();
  }
  $('ziehAufdecken').addEventListener('click', () => {
    clearInterval(ziehRollen);
    ziehRollen = null;
    ton.wirbelStopp();
    ton.tusch();
    const zahlFeld = $('ziehZahl');
    zahlFeld.textContent = T.nrText(Number($('ziehDialog').dataset.nr));
    zahlFeld.className = 'zieh-zahl ziffern steht' + (zahlFeld.classList.contains('lang') ? ' lang' : '');
    $('ziehUnter').textContent = 'Herzlichen Glückwunsch!';
    $('ziehAufdecken').hidden = true;
    $('ziehFertig').hidden = false;
    $('ziehFertig').focus();
  });
  $('ziehFertig').addEventListener('click', () => $('ziehDialog').close());
  // Solange die Zahlen rollen, lässt sich der Auftritt nicht mit "Esc" wegdrücken.
  $('ziehDialog').addEventListener('cancel', (e) => { if (ziehRollen) e.preventDefault(); });
  $('ziehDialog').addEventListener('close', () => { clearInterval(ziehRollen); ziehRollen = null; ton.wirbelStopp(); });

  // ---------- Ziehung ----------
  // Mit gemeinsamer Liste wird nur gezogen, wenn dieses Gerät gerade alle Lose der anderen geholt hat.
  async function vorZiehung() {
    if (!sync) return true;
    if (await warten('Die Lose aller Geräte werden geholt …', abgleichen())) return true;
    await frage('Für die Ziehung braucht dieses Gerät Verbindung zur gemeinsamen Liste – sonst könnten Lose anderer Geräte fehlen. Bitte Empfang prüfen und noch einmal versuchen.', 'OK');
    return false;
  }
  function nachZiehung() {
    if (sync) T.abgleichVormerken(sync, { ziehung: true });
    standUndSyncSpeichern();
    zeichnen();
    abgleichen();
  }

  function zeichneGeraete() {
    $('geraeteKasten').hidden = !sync;
    if (!sync) return;
    const jetzt = Date.now();
    const liste = sync.geraete || [];
    $('geraeteListe').replaceChildren(...(liste.length ? liste : [{ nr: sync.geraet, name: sync.name, lose: 0, kontakt: 0 }]).map((g) => {
      const li = el('li');
      const spaet = g.nr !== sync.geraet && !g.weg && jetzt - g.kontakt > 5 * 60 * 1000;
      li.append(
        el('span', 'geraet', 'Gerät ' + g.nr + (g.name && g.name !== 'Gerät ' + g.nr ? ' · ' + g.name : '') + (g.nr === sync.geraet ? ' (dieses Gerät)' : '')),
        el('span', 'ziffern', zahl(g.lose) + (g.lose === 1 ? ' Los' : ' Lose')),
        el('span', spaet || g.weg ? 'spaet' : 'matt', g.weg ? 'entfernt' : g.kontakt ? (spaet ? 'zuletzt gemeldet ' : 'gemeldet ') + uhrzeit(g.kontakt) : 'noch nicht gemeldet')
      );
      return li;
    }));
  }

  function zeichneZiehung() {
    zeichneGeraete();
    // Ein Topf für alle Preise: Die Zahl der Lose darin gilt für jeden Preis.
    const rest = T.imTopf(stand).length;
    const preise = preiseJetzt();
    const offen = preise.reduce((n, p) => n + Math.max(0, p.ziehungen - T.gueltigGezogene(stand, p.id).length), 0);
    $('topfStand').textContent = (rest ? zahl(rest) + (rest === 1 ? ' Los liegt' : ' Lose liegen') + ' im Preistopf. ' : 'Im Preistopf liegt kein Los. ')
      + (!offen ? 'Alle Preise sind gezogen.'
        : rest ? 'Noch ' + offen + (offen === 1 ? ' Preis' : ' Preise') + ' zu ziehen.'
          : (offen === 1 ? 'Ein Preis ist' : offen + ' Preise sind') + ' noch nicht gezogen.');
    $('toepfe').replaceChildren(...preise.map((p) => {
      const karte = el('article', 'topf');
      const gezogen = T.gezogene(stand, p.id);
      const sofort = SOFORT && p.id === SOFORT.preis;
      // Ein gezogenes Los kann storniert sein, wenn ein Gerät storniert hat, bevor es von der Ziehung wusste. Es zählt dann nicht.
      const storniert = T.stornoGezogen(stand, p.id);
      const gueltig = gezogen.length - storniert.length;
      karte.append(el('h3', '', p.name));
      if (sofort) {
        // Gezogen wird nur, was niemand aufgerubbelt hat. Die Zahl steht erst fest, wenn alle Geräte ihre Lose abgegeben haben.
        const aufZahl = T.sofortGewonnen(stand);
        const auf = zahl(aufZahl) + ' von ' + SOFORT.anzahl;
        karte.append(el('div', 'matt', p.ziehungen
          ? gueltig + ' von ' + p.ziehungen + ' gezogen – ' + auf + (aufZahl === 1 ? ' wurde' : ' wurden') + ' schon als Sofortgewinn aufgerubbelt'
          : auf + ' als Sofortgewinn aufgerubbelt – nichts mehr zu ziehen'));
        if (p.ziehungen && !gezogen.length && sync) {
          karte.append(el('div', 'klein-text', 'Vor dem Ziehen sollten alle Verkaufsgeräte noch einmal Empfang gehabt haben – sonst fehlt hier vielleicht ein aufgerubbeltes Los.'));
        }
      } else {
        karte.append(el('div', 'matt', gueltig + ' von ' + p.ziehungen + ' gezogen'));
      }
      if (storniert.length) {
        karte.append(el('div', 'ergebnis-zeile schlecht', (storniert.length === 1 ? 'Ein gezogenes Los wurde' : storniert.length + ' gezogene Lose wurden')
          + ' storniert und ' + (storniert.length === 1 ? 'zählt' : 'zählen') + ' nicht als Gewinn.'
          + (rest ? ' Bitte noch einmal ziehen.' : ' Im Topf liegt kein weiteres Los.')));
      }

      if (gezogen.length) {
        const ul = el('ul', 'gezogen');
        gezogen.forEach((nr) => {
          const li = el('li');
          if (storniert.includes(nr)) {
            li.append(el('span', 'nummer ziffern', 'Nr. ' + T.nrText(nr)), el('span', 'spaet', 'storniert – zählt nicht'));
            ul.append(li);
            return;
          }
          const neu = el('button', 'knopf leise', 'Neu ziehen');
          neu.addEventListener('click', async () => {
            ton.bereit();   // direkt auf den Fingertipp, sonst bleibt das Gerät später stumm
            const text = 'Los Nr. ' + T.nrText(nr) + ' verfällt und es wird ein anderes gezogen. Nur verwenden, wenn der Preis nicht abgeholt wurde.';
            if (!await frage(text, 'Neu ziehen')) return;
            if (!await vorZiehung()) return;
            nachladen();
            const imTopf = T.imTopf(stand).length;
            // Mit den eben geholten Losen kann sich geändert haben, wie viele Stück zu ziehen sind (Sofortgewinn).
            const pj = preiseJetzt().find((e) => e.id === p.id) || p;
            const neueNr = T.neuZiehen(stand, pj, nr, rand01);
            nachZiehung();
            if (neueNr !== null) ziehShow(pj, neueNr, imTopf, T.gezogene(stand, p.id).length);
          });
          li.append(el('span', 'nummer ziffern', 'Nr. ' + T.nrText(nr)), neu);
          ul.append(li);
        });
        karte.append(ul);
      }

      const knopf = el('button', 'knopf rot');
      if (T.topfFertig(stand, p)) {
        knopf.textContent = sofort && !p.ziehungen ? 'Alle aufgerubbelt' : 'Fertig gezogen';
        knopf.disabled = true;
      } else if (!rest) {
        knopf.textContent = 'Kein Los im Topf';
        knopf.disabled = true;
      } else {
        knopf.textContent = p.ziehungen > 1 ? 'Ziehen (' + (gueltig + 1) + ' von ' + p.ziehungen + ')' : 'Ziehen';
        knopf.addEventListener('click', async () => {
          ton.bereit();   // direkt auf den Fingertipp, sonst bleibt das Gerät später stumm
          if (!await frage('Jetzt für „' + p.name + '“ ziehen?', 'Ziehen')) return;
          if (!await vorZiehung()) return;
          nachladen();
          const imTopf = T.imTopf(stand).length;
          const pj = preiseJetzt().find((e) => e.id === p.id) || p;
          const gezogeneNr = T.ziehen(stand, pj, rand01);
          nachZiehung();
          if (gezogeneNr !== null) ziehShow(pj, gezogeneNr, imTopf, T.gezogene(stand, p.id).length);
        });
      }
      karte.append(knopf);
      return karte;
    }));
    if (document.activeElement !== $('abholfrist')) $('abholfrist').value = config.abholfrist;
  }

  $('abholfrist').addEventListener('change', (e) => {
    nachladen();
    config = T.configPruefen({ ...config, abholfrist: e.target.value });
    configGeaendert();
  });
  $('gewinnerLaden').addEventListener('click', () => {
    nachladen();
    herunterladen('gewinner.json', T.gewinnerDatei(stand, config, preiseJetzt(), Date.now()));
  });

  // Vor dem Prüfen die gemeinsame Liste holen: So ist auch ein Los bekannt, das ein anderes Gerät eben erst verkauft hat,
  // und es fällt auf, wenn ein anderes Gerät dafür schon ausgegeben hat.
  let pruefLauf = 0;
  let geprueft = null;   // das Los, für das gerade ein Vermerk angeboten wird: { nr, pruef }
  let stornierbar = null;   // das geprüfte Los, das sich stornieren lässt: { nr, pruef }
  // Solange die gemeinsame Liste gefragt wird: neutrale Zeile ohne Urteil, die Vermerk-Knöpfe sind weg.
  function zeigePruefLauf(nr) {
    geprueft = null;
    stornierbar = null;
    $('pruefStorno').hidden = true;
    $('pruefErgebnis').textContent = 'Los Nr. ' + T.nrText(nr) + ' wird geprüft …';
    $('pruefErgebnis').className = 'ergebnis-zeile';
    $('pruefErgebnis').hidden = false;
    $('pruefAus').hidden = true;
    $('pruefGew').hidden = true;
  }
  async function pruefeLos() {
    const lauf = ++pruefLauf;
    const nr = $('pruefNr').value.trim();
    const code = $('pruefCode').value;
    // Mit gemeinsamer Liste kann die Antwort bei schlechtem Empfang dauern: Bis dahin steht da, dass geprüft wird.
    if (sync && /^\d+$/.test(nr)) zeigePruefLauf(Number(nr));
    const frisch = sync ? await abgleichen() : true;
    if (lauf !== pruefLauf) return;   // inzwischen wurde etwas anderes eingetippt oder gescannt
    nachladen();
    zeigePruefung(T.losPruefen(stand, nr, code), !frisch);
  }
  $('pruefForm').addEventListener('submit', (e) => {
    e.preventDefault();
    pruefeLos();
  });

  // Gegencheck mit der Handy-Kamera: Der QR-Code am Los des Kunden öffnet die Los-Seite. Auf einem Gerät des Stands
  // führt von dort ein Knopf hierher – die Adresse endet dann auf #pruefen=Nummer-Prüfcode.
  function pruefenAusAdresse() {
    const los = T.pruefLinkLesen(location.hash);
    if (!los) return;
    history.replaceState(null, '', location.pathname + location.search);   // beim Neuladen nicht noch einmal prüfen
    zeige('pruefen');
    $('pruefNr').value = String(los.nr);
    $('pruefCode').value = los.pruef;
    zeigePruefLauf(los.nr);
    $('pruefen').scrollIntoView({ block: 'start' });
    pruefeLos();
  }

  const wann = (t) => new Date(t).toLocaleString('de-AT', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

  // Zu jedem Los gibt es ein Getränk; ein Los aus dem Preistopf kann zusätzlich einen Gewinn haben,
  // und ein Sofortgewinn-Los hat seinen Gewinn von Anfang an. Beides wird getrennt vermerkt. eben = 'getraenk' oder 'gewinn': Das wurde gerade auf diesem Gerät vermerkt.
  function zeigePruefung(r, ohneListe, eben) {
    const feld = $('pruefErgebnis');
    const zeilen = [];
    let gut = false;
    let getraenkOffen = false;
    let gewinnOffen = false;
    geprueft = null;
    stornierbar = null;
    if (r.status === 'unbekannt') zeilen.push('Diese Losnummer wurde hier nicht verkauft.');
    else if (r.status === 'falscherCode') zeilen.push('Der Prüfcode passt nicht zu dieser Losnummer.');
    else if (r.status === 'storno') zeilen.push('Dieses Los wurde storniert.');
    else if (r.los.erg !== T.GETRAENK && r.los.erg !== T.TOPF && r.los.erg !== T.SOFORT) zeilen.push('Los aus einem Testlauf vor der Umstellung – gilt nicht mehr.');
    else {
      const gewinn = r.sofort || !!r.gewinn;
      getraenkOffen = !r.los.aus;
      gewinnOffen = gewinn && !r.los.gew;
      // Der Gewinn steht oben: Wer nach der Ziehung kommt, hat sein Getränk meist längst geholt.
      if (gewinn) {
        const p = preisVon(r.gewinn);
        const name = r.sofort ? SOFORT_NAME : p ? p.name : r.gewinn;
        const art = r.sofort ? 'Sofortgewinn' : 'Gewinn';
        if (gewinnOffen) zeilen.push((r.sofort ? 'Sofortgewinn: ' : 'Gewinn aus der Ziehung: ') + name + '. Noch nicht übergeben.');
        else if (eben === 'gewinn') zeilen.push('Vermerkt: ' + art + ' übergeben um ' + uhrzeit(r.los.gew) + ' Uhr (' + name + ').');
        else zeilen.push('Achtung: Der ' + art + ' (' + name + ') wurde schon übergeben, am ' + wann(r.los.gew) + ' Uhr.');
        // Beim Sofortgewinn steht das Foto neben der Zeile – nur solange er zu übergeben ist oder eben übergeben wurde.
        // Bei „Nicht hergeben“ bleibt es weg: Dort soll nichts nach einem Gewinn aussehen.
        const kachel = r.sofort && (gewinnOffen || eben === 'gewinn') ? sofortKachel() : [];
        if (kachel.length) {
          const zeile = el('p', 'mit-foto');
          zeile.append(...kachel, el('span', '', zeilen.pop()));
          zeilen.push(zeile);
        }
      }
      if (getraenkOffen) zeilen.push((gewinn ? 'Dazu ein' : 'Ein') + ' Getränk (' + GETRAENK_TEXT + '). Noch nicht ausgegeben.');
      else if (eben === 'getraenk') zeilen.push('Vermerkt: Getränk ausgegeben um ' + uhrzeit(r.los.aus) + ' Uhr (Los Nr. ' + T.nrText(r.los.nr) + ').');
      else zeilen.push((gewinnOffen || eben ? 'Das' : 'Achtung: Das') + ' Getränk zu diesem Los wurde schon ausgegeben, am ' + wann(r.los.aus) + ' Uhr.');
      if (!r.gewinn && r.los.erg === T.TOPF) zeilen.push('Das Los liegt auch im Preistopf. Es wurde nicht gezogen.');
      gut = getraenkOffen || gewinnOffen || !!eben;
      if (getraenkOffen || gewinnOffen) geprueft = { nr: r.los.nr, pruef: r.los.pruef };
      // Ein gezogenes Los lässt sich nicht stornieren (siehe losStornieren) – dann gibt es den Knopf gar nicht.
      if (!r.gewinn) stornierbar = { nr: r.los.nr, pruef: r.los.pruef };
    }
    // Ohne Verbindung kennt dieses Gerät nur den Stand vom letzten Abgleich.
    if (ohneListe && r.status === 'unbekannt') {
      zeilen.push('Gerade keine Verbindung zur gemeinsamen Liste – vielleicht hat es ein anderes Gerät verkauft. Mit Empfang noch einmal prüfen.');
    } else if (ohneListe && geprueft) {
      zeilen.push('Achtung: gerade keine Verbindung zur gemeinsamen Liste – ein anderes Gerät könnte dafür schon ausgegeben haben.');
    }
    // Das Urteil steht als Wort und Zeichen ganz oben – als echter Text, damit es auch ein Vorlese-Programm sagt.
    const urteil = el('b', 'urteil');
    const zeichen = el('span', '', gut ? '✓ ' : '✕ ');
    zeichen.setAttribute('aria-hidden', 'true');
    urteil.append(zeichen, gut ? 'Gültig' : 'Nicht hergeben');
    feld.replaceChildren(urteil, ...zeilen.map((z) => (typeof z === 'string' ? el('p', '', z) : z)));
    // Jedes neue Urteil meldet sich: „Gültig“ geht kurz auf, „Nicht hergeben“ rüttelt (stil.css). Dafür beginnt die Bewegung neu.
    feld.className = 'ergebnis-zeile';
    feld.hidden = false;
    void feld.offsetWidth;
    feld.className = 'ergebnis-zeile neu ' + (gut ? 'gut' : 'schlecht');
    $('pruefAus').hidden = !getraenkOffen;
    $('pruefGew').hidden = !gewinnOffen;
    $('pruefStorno').hidden = !stornierbar;
  }
  const vermerken = (was) => {
    if (!geprueft) return;
    const { nr, pruef } = geprueft;
    ausgegeben(nr, was === 'gewinn' ? 'gewinn' : undefined);
    zeigePruefung(T.losPruefen(stand, nr, pruef), false, was);
  };
  $('pruefAus').addEventListener('click', () => vermerken('getraenk'));
  $('pruefGew').addEventListener('click', () => vermerken('gewinn'));
  // Ein Los lässt sich hier auch lange nach dem Verkauf stornieren – mit Losnummer und Prüfcode ist es sicher das richtige.
  $('pruefStorno').addEventListener('click', async () => {
    if (!stornierbar) return;
    const { nr, pruef } = stornierbar;
    if (await losStornieren(nr)) zeigePruefung(T.losPruefen(stand, nr, pruef), false);
  });
  ['pruefNr', 'pruefCode'].forEach((id) => $(id).addEventListener('input', () => {
    pruefLauf++;
    geprueft = null;
    stornierbar = null;
    $('pruefStorno').hidden = true;
    $('pruefAus').hidden = true;
    $('pruefGew').hidden = true;
    $('pruefErgebnis').hidden = true;
  }));

  // ---------- Einstellungen ----------
  // Preis, Quote und Abholfrist gelten mit gemeinsamer Liste für alle Geräte.
  function configGeaendert() {
    if (sync) T.abgleichVormerken(sync, { config: true });
    configSpeichern();
    syncSpeichern();
    abgleichen();
  }

  function configAusFormular() {
    nachladen();
    config = T.configPruefen({
      ...config,
      preis: $('fPreis').value,
      quoteGetraenk: $('fGetraenk').value,
      losSeite: $('fLosSeite').value
    });
    configGeaendert();
    zeichnen();
  }

  function zeichneEinstellungen() {
    const setze = (id, wert) => { if (document.activeElement !== $(id)) $(id).value = wert; };
    setze('fPreis', config.preis);
    setze('fGetraenk', config.quoteGetraenk);
    setze('fLosSeite', config.losSeite);
    $('quoteText').textContent = 'Ein Getränk (' + GETRAENK_TEXT + ') gibt es zu jedem Los. Von 100 Losen sind ' + zahl(config.quoteGetraenk)
      + ' nur ein Getränk, ' + zahl(100 - config.quoteGetraenk) + ' liegen zusätzlich im Preistopf. Die neue Quote gilt ab dem nächsten Los.';
    $('preisListe').replaceChildren(...T.preisListe(PREISE, SOFORT).map((name) => el('li', '', name)));
    $('sofortText').hidden = !SOFORT;
    $('ziehungText').textContent = DATEN.ziehung || '';
    if (SOFORT) {
      // Verkäufer lesen die kurze Fassung; wie die Zuteilung läuft und wie viele schon weg sind, steht nur beim Admin.
      $('sofortText').textContent = 'Sofortgewinn: ' + T.sofortText(PREISE, SOFORT) + (verkaeufer()
        ? ' Das Los zeigt dann „Sofortgewinn“ statt Getränk oder Preistopf.'
        : ' Die gemeinsame Liste teilt sie den Verkaufsgeräten zu; '
          + 'das Los zeigt dann „Sofortgewinn“ statt Getränk oder Preistopf. Bisher aufgerubbelt: ' + zahl(T.sofortGewonnen(stand)) + ' von ' + SOFORT.anzahl + '. '
          + 'Was bis zur Ziehung übrig ist, wird aus dem Preistopf gezogen.'
          + (sync ? '' : ' Ohne gemeinsame Liste gibt es keinen Sofortgewinn.'));
    }

    $('losSeiteText').textContent = nurDiesesGeraet()
      ? 'Die App läuft gerade unter „localhost“. Handys erreichen diese Adresse nicht – zum Testen die App über die Netzwerkadresse dieses Rechners öffnen oder hier eine Adresse eintragen.'
      : 'Aktuell im QR-Code: ' + losSeite();

    const offen = ungesichert();
    $('sicherungStand').textContent = (stand.letzteSicherung
      ? 'Letzte Sicherung: ' + new Date(stand.letzteSicherung).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' }) + '. '
      : 'Noch keine Sicherung. ')
      + (offen ? zahl(offen) + (offen === 1 ? ' Los ist' : ' Lose sind') + ' seither dazugekommen.' : 'Alles gesichert.');
  }

  ['fPreis', 'fGetraenk', 'fLosSeite'].forEach((id) => $(id).addEventListener('change', configAusFormular));

  // ---------- Sicherung ----------
  const ungesichert = () => stand.lose.filter((l) => l.t > stand.letzteSicherung).length;

  function sichern() {
    nachladen();
    const jetzt = Date.now();
    const d = new Date(jetzt);
    const zwei = (n) => String(n).padStart(2, '0');
    const name = 'tombola-sicherung-' + d.getFullYear() + '-' + zwei(d.getMonth() + 1) + '-' + zwei(d.getDate())
      + '-' + zwei(d.getHours()) + zwei(d.getMinutes()) + '.json';
    stand.letzteSicherung = jetzt;
    herunterladen(name, T.sicherung(stand, config, jetzt));
    standSpeichern();
    zeichnen();
  }
  document.querySelectorAll('[data-aktion="sichern"]').forEach((b) => b.addEventListener('click', sichern));

  $('einspielen').addEventListener('click', () => $('sicherungDatei').click());
  $('sicherungDatei').addEventListener('change', async (e) => {
    const datei = e.target.files[0];
    e.target.value = '';
    if (!datei) return;
    nachladen();
    if (sync) {
      await frage('Solange dieses Gerät an der gemeinsamen Liste hängt, lässt sich keine Sicherung einspielen. Dafür zuerst die gemeinsame Liste verlassen.', 'OK');
      return;
    }
    let neu;
    try {
      neu = T.sicherungLesen(JSON.parse(await datei.text()));
    } catch (err) {
      await frage(err instanceof SyntaxError ? 'Die Datei lässt sich nicht lesen.' : err.message, 'OK');
      return;
    }
    nachladen();
    const text = 'Sicherung mit ' + zahl(neu.stand.lose.length) + ' Losen einspielen? Die ' + zahl(stand.lose.length)
      + ' Lose, die jetzt auf diesem Gerät liegen, werden ersetzt.';
    if (!await frage(text, 'Einspielen')) return;
    stand = neu.stand;
    config = neu.config;
    standSpeichern();
    configSpeichern();
    zeichnen();
  });

  $('allesLoeschen').addEventListener('click', async () => {
    nachladen();
    if (sync) { fuerAlleLeeren(); return; }
    const text = 'Wirklich alle ' + zahl(stand.lose.length) + ' Lose und die Ziehung löschen? Zurückholen geht nur mit einer Sicherungsdatei.';
    if (!await frage(text, 'Alles löschen')) return;
    stand = T.leererStand();
    standSpeichern();
    zeichnen();
  });

  // Nur dieses Gerät wieder leer machen – auch wenn es die gemeinsame Liste nicht mehr gibt oder das Gerät entfernt wurde.
  $('geraetZurueck').addEventListener('click', async () => {
    if (sync) await warten('Offene Lose werden noch abgegeben …', abgleichen());   // was noch wartet, soll vorher möglichst in die gemeinsame Liste
    nachladen();
    const n = stand.lose.length;
    // Verloren geht, was nur hier liegt: ohne gemeinsame Liste alle Lose, sonst die noch nicht abgegebenen.
    const nurHier = sync ? sync.offen.lose.length : n;
    const text = 'Dieses Gerät zurücksetzen? '
      + (n ? (n === 1 ? 'Das eine Los' : 'Die ' + zahl(n) + ' Lose') + ' und die Ziehung werden auf diesem Gerät gelöscht. ' : '')
      + (sync ? 'Es hängt danach nicht mehr an der gemeinsamen Liste; die Liste selbst und die anderen Geräte bleiben, wie sie sind. ' : '')
      + (nurHier ? 'Achtung: ' + zahl(nurHier) + (nurHier === 1 ? ' Los liegt' : ' Lose liegen') + ' nur auf diesem Gerät und '
        + (nurHier === 1 ? 'geht' : 'gehen') + ' dabei verloren – vorher eine Sicherung exportieren. ' : '')
      + 'Die Einstellungen bleiben.';
    if (!await frage(text, 'Zurücksetzen')) return;
    stand = T.leererStand();
    sync = null;
    standSpeichern();
    syncSpeichern();
    eingerichtetSetzen(false);   // wieder wie neu: Das Gerät zeigt die Startseite
    abgleichFehler = null;
    $('listenMeldung').hidden = true;
    zeichnen();
  });

  // Erinnerung am Tagesende: wenn seit 20 Minuten nichts mehr verkauft wurde
  // oder ungesicherte Lose von einem früheren Tag stammen. Im laufenden Verkauf stört sie nicht.
  const RUHE = 20 * 60 * 1000;
  function zeichneHinweis() {
    const offen = stand.lose.filter((l) => l.t > stand.letzteSicherung);
    const heute = new Date().toDateString();
    const alt = offen.some((l) => new Date(l.t).toDateString() !== heute);
    const zeigen = offen.length > 0 && (alt || Date.now() - offen[offen.length - 1].t > RUHE);
    $('sicherungHinweis').hidden = !zeigen;
    if (zeigen) {
      $('sicherungText').textContent = zahl(offen.length) + (offen.length === 1 ? ' Los ist' : ' Lose sind')
        + ' noch nicht gesichert. Bitte vor dem Zusammenräumen eine Sicherung exportieren.';
    }
  }

  // ---------- Gemeinsame Liste für mehrere Geräte ----------
  // Die Adresse der Ablage steht in daten.js. Zum Testen am Rechner lässt sie sich im Gerätespeicher überschreiben.
  const ABLAGE = String((() => { try { return localStorage.getItem('tombola.ablage.test'); } catch (e) { return null; } })() || DATEN.ablage || '').replace(/\/+$/, '');
  let abgleichFehler = null;     // null = der letzte Abgleich hat geklappt; sonst 'netz', 'unbekannt', 'geraet' …
  let abgleichLauf = null;

  async function ruf(pfad, body) {
    const abbruch = new AbortController();
    const frist = setTimeout(() => abbruch.abort(), 12000);
    try {
      // Ohne eigene Kopfzeilen: Dann fragt der Browser nicht bei jedem Abgleich doppelt an.
      const res = await fetch(ABLAGE + pfad, { method: 'POST', body: JSON.stringify(body), cache: 'no-store', signal: abbruch.signal });
      const daten = await res.json().catch(() => ({}));
      if (!res.ok) {
        const e = new Error('Ablage: ' + res.status);
        e.status = res.status;
        e.kurz = daten.fehler || 'fehler';
        throw e;
      }
      return daten;
    } finally {
      clearTimeout(frist);
    }
  }

  // Gibt eigene Änderungen ab und holt die der anderen. Liefert true, wenn danach nichts mehr offen ist.
  function abgleichen() {
    if (!sync || !ABLAGE) return Promise.resolve(false);
    if (!abgleichLauf) abgleichLauf = abgleichLaufen().finally(() => { abgleichLauf = null; });
    return abgleichLauf;
  }

  async function abgleichLaufen() {
    try {
      for (let runde = 0; runde < 200; runde++) {
        nachladen();
        if (!sync) return false;
        const anfrage = T.abgleichAnfrage(sync, stand, config);
        const antwort = await ruf('/v1/abgleich', anfrage);
        // Während der Anfrage kann hier verkauft oder in einem zweiten Fenster gespeichert worden sein.
        nachladen();
        if (!sync || sync.geraet !== anfrage.geraet || (sync.raum || sync.code) !== (anfrage.raum || anfrage.code)) return false;
        const r = T.abgleichAntwort(sync, stand, config, anfrage, antwort, Date.now());
        config = r.config;
        configSpeichern();
        standUndSyncSpeichern();
        abgleichFehler = null;
        if (r.meldung) melden(r.meldung);
        if (!T.abgleichOffen(sync)) {
          if (!losOffen()) zeichnen(); else zeichneStatus();
          return true;
        }
      }
      return false;
    } catch (e) {
      abgleichFehler = e.kurz || 'netz';
      zeichneStatus();
      return false;
    }
  }

  const ENTFERNT = 'Dieses Gerät wurde vom Admin aus der gemeinsamen Liste entfernt, oder der Team-Code wurde erneuert, bevor es die aktuelle App hatte.';
  const MELDUNGEN = {
    geleert: 'Die gemeinsame Liste wurde für alle Geräte geleert. Lose, die dieses Gerät erst danach verkauft hat, bleiben erhalten.',
    ziehungAbgelehnt: 'Ein anderes Gerät hat inzwischen gezogen. Die Ziehung dieses Geräts wurde verworfen – es gilt die des anderen Geräts.'
  };
  function melden(art) {
    $('listenMeldungText').textContent = MELDUNGEN[art] || art;
    $('listenMeldung').hidden = false;
  }
  $('listenMeldungOk').addEventListener('click', () => { $('listenMeldung').hidden = true; });

  function zeichneStatus() {
    const leiste = $('listenStatus');
    leiste.hidden = !sync;
    $('nurHier').textContent = sync
      ? 'Dieses Gerät ist Gerät ' + sync.geraet + ' der gemeinsamen Liste. Jedes Los wird zuerst hier gespeichert und dann an die gemeinsame Liste geschickt.'
      : 'Die Lose liegen nur auf diesem Gerät. Bitte immer am selben Gerät verkaufen – ein zweites Gerät führt eine eigene Liste und zählt wieder ab Nr. 0001.';
    // Verkäufer bleiben an der gemeinsamen Liste, damit jedes Los dort ankommt. Verlassen können sie nur, wenn sie entfernt wurden.
    const bleibt = verkaeufer() && abgleichFehler !== 'entfernt';
    $('listeVerlassen').hidden = bleibt;
    $('listeDabei').hidden = !sync || bleibt;
    if (!sync) return;
    const wartend = sync.offen.lose.length;
    const zuletzt = sync.kontakt ? 'zuletzt abgeglichen um ' + uhrzeit(sync.kontakt) : 'noch nicht abgeglichen';
    let text;
    let warn = true;
    if (abgleichFehler === 'entfernt') {
      text = ENTFERNT + ' '
        + (wartend ? zahl(wartend) + (wartend === 1 ? ' Los liegt' : ' Lose liegen') + ' nur auf diesem Gerät – bitte jetzt eine Sicherung exportieren. ' : 'Alle Lose dieses Geräts sind in der gemeinsamen Liste. ')
        + 'Zum Neuanfangen unter „Einstellungen“ auf „Dieses Gerät zurücksetzen“ tippen, zum Weiterverkaufen mit den Losen von hier auf „Gemeinsame Liste verlassen“.';
    } else if (abgleichFehler === 'unbekannt' || abgleichFehler === 'geraet') {
      text = 'Die gemeinsame Liste kennt dieses Gerät nicht – vielleicht wurde sie gelöscht. Bitte unter „Einstellungen“ auf „Dieses Gerät zurücksetzen“ tippen und danach neu beitreten oder eine neue Liste anlegen.';
    } else if (abgleichFehler) {
      // Bewusst kurz: Der Hinweis soll so hoch bleiben wie im Normalfall (zwei Zeilen am Handy) –
      // sonst springt der Verkaufsknopf darunter weg, sobald die Verbindung abreißt oder wiederkommt.
      text = 'Keine Verbindung – Verkaufen geht weiter. '
        + (wartend ? zahl(wartend) + (wartend === 1 ? ' Los wird' : ' Lose werden') + ' nachgeliefert.'
          : zuletzt.charAt(0).toUpperCase() + zuletzt.slice(1) + '.');
    } else {
      warn = false;
      text = 'Gemeinsame Liste · Gerät ' + sync.geraet + ' · ' + zuletzt;
    }
    leiste.textContent = text;
    leiste.classList.toggle('warn', warn);
  }

  function nameFragen(text, ja, vorName) {
    return new Promise((fertig) => {
      const d = $('beitrittDialog');
      $('beitrittText').textContent = text;
      $('beitrittJa').textContent = ja;
      $('beitrittName').value = vorName || '';
      d.returnValue = 'nein';
      d.addEventListener('close', () => fertig(d.returnValue === 'ja' ? $('beitrittName').value.trim() : null), { once: true });
      d.showModal();
      $('beitrittName').focus();
    });
  }

  // falsch = true: Das eben eingegebene Passwort hat nicht gestimmt – das Fenster rüttelt kurz.
  function passwortFragen(text, falsch) {
    return new Promise((fertig) => {
      const d = $('passwortDialog');
      d.classList.toggle('ruetteln', !!falsch);
      $('passwortText').textContent = text;
      $('passwortFeld').value = '';
      d.returnValue = 'nein';
      d.addEventListener('close', () => {
        const wert = $('passwortFeld').value;
        $('passwortFeld').value = '';
        fertig(d.returnValue === 'ja' ? wert : null);
      }, { once: true });
      d.showModal();
      $('passwortFeld').focus();
    });
  }

  function teamZeigen() {
    if (!sync) return;
    if (sync.codeAlt) {
      frage('Der Team-Code wurde vom Admin erneuert. Neue Geräte fügt jetzt das Gerät hinzu, an dem er erneuert wurde – dort unter Einstellungen „Gerät hinzufügen“.', 'OK');
      return;
    }
    // Der QR-Code führt zur Tombola im Internet – auch wenn die Liste an der Testadresse am Rechner angelegt wurde.
    const link = T.teamLink(DATEN.adresse, location.href, sync.code);
    $('teamQr').innerHTML = QR.svg(link);
    $('teamAdresse').textContent = T.nurAmGeraet(link)
      ? 'Achtung: Dieser QR-Code führt auf „localhost“ und ist von Handys aus nicht erreichbar.'
      : 'Führt zu ' + link.split('#')[0];
    $('teamCodeText').textContent = T.codeText(sync.code);
    $('teamName').value = '';
    $('teamSendenText').textContent = '';
    $('teamLinkFeld').hidden = true;
    $('teamDialog').showModal();
    $('teamFertig').focus();
  }
  $('teamFertig').addEventListener('click', () => $('teamDialog').close());

  // Der Link zum Verschicken: derselbe wie im QR-Code, dazu der Name des Verkäufers.
  // Am Handy geht das Teilen-Menü auf (WhatsApp, SMS, Mail …), sonst kommt der Link in die Zwischenablage.
  $('teamSenden').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!sync || sync.codeAlt) return;
    const name = T.nameSauber($('teamName').value);
    const link = T.teamLink(DATEN.adresse, location.href, sync.code, name);
    const fuer = name ? ' für „' + name + '“' : '';
    const text = (name ? 'Hallo ' + name + ', mit' : 'Mit') + ' diesem Link kommst du in die VTR Lose-App der Glühwein-Tombola. Bitte nicht weitergeben.\n' + link;
    const fertig = (meldung, linkZeigen) => {
      $('teamSendenText').textContent = meldung;
      $('teamLinkFeld').hidden = !linkZeigen;
      if (linkZeigen) { $('teamLinkFeld').value = link; $('teamLinkFeld').select(); return; }
      $('teamName').value = '';
      $('teamName').focus();   // gleich weiter mit dem nächsten Namen
    };
    if (navigator.share) {
      try {
        await navigator.share({ text });
        fertig('Link' + fuer + ' weitergegeben. Jetzt kann der nächste Name hinein.', false);
        return;
      } catch (fehler) {
        if (fehler && fehler.name === 'AbortError') return;   // Teilen-Menü wieder zugemacht
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      fertig('Link' + fuer + ' kopiert. Jetzt in WhatsApp, SMS oder Mail einfügen.', false);
    } catch (fehler) {
      fertig('Link' + fuer + ' – bitte markieren und kopieren:', true);
    }
  });
  $('teamLinkFeld').addEventListener('focus', () => $('teamLinkFeld').select());
  $('geraetHinzu').addEventListener('click', teamZeigen);

  // neu = true legt die Liste an (dieses Gerät wird Gerät 1), sonst tritt das Gerät einer vorhandenen Liste bei.
  async function beitreten(code, neu, vorName) {
    nachladen();
    if (!ABLAGE) {
      await frage('Die gemeinsame Liste ist noch nicht eingerichtet.', 'OK');
      return;
    }
    if (sync) {
      await frage('Dieses Gerät hängt schon an einer gemeinsamen Liste. Zum Wechseln zuerst unter '
        + (verkaeufer() ? '„Einstellungen“ dieses Gerät zurücksetzen.' : '„Einstellungen“ die gemeinsame Liste verlassen.'), 'OK');
      return;
    }
    const n = stand.lose.length;
    if (neu && stand.lose.some((l) => T.besitzer(l.nr) !== 1)) {
      await frage('Auf diesem Gerät liegen noch Lose aus einer früheren gemeinsamen Liste. Bitte zuerst eine Sicherung exportieren und dann „Alle Lose löschen“.', 'OK');
      return;
    }
    const text = neu
      ? 'Gemeinsame Liste anlegen? Dieses Gerät wird Gerät 1.' + (n ? ' Die ' + zahl(n) + (n === 1 ? ' Los' : ' Lose') + ' dieses Geräts kommen in die gemeinsame Liste.' : '')
      : 'Dieses Gerät zur gemeinsamen Liste hinzufügen?' + (n ? ' Achtung: Die ' + zahl(n) + (n === 1 ? ' Los' : ' Lose') + ', die jetzt auf diesem Gerät liegen, werden dabei gelöscht.' : '');
    const name = await nameFragen(text, neu ? 'Anlegen' : 'Beitreten', vorName);
    if (name === null) return;
    let beitritt;
    let anlegen;   // das Anlege-Passwort; gefragt wird erst, wenn die gemeinsame Liste eines verlangt
    for (;;) {
      try {
        beitritt = await warten(neu ? 'Die gemeinsame Liste wird angelegt …' : 'Dieses Gerät tritt der gemeinsamen Liste bei …',
          ruf('/v1/beitreten', { code, neu, name, nummern: T.NUMMERN, will: 'schluessel', ...(anlegen === undefined ? {} : { anlegen }) }));
        break;
      } catch (e) {
        if (neu && e.kurz === 'anlegen') {
          anlegen = await passwortFragen(anlegen === undefined
            ? 'Eine neue gemeinsame Liste darf nur der Verein anlegen. Bitte das Anlege-Passwort eingeben.'
            : 'Das Passwort stimmt nicht. Bitte noch einmal eingeben.', anlegen !== undefined);
          if (anlegen === null) return;
          continue;
        }
        await frage(e.kurz === 'unbekannt'
          ? 'Diesen Team-Code kennt die gemeinsame Liste nicht. Bitte den QR-Code am anderen Gerät noch einmal scannen.'
          : e.kurz === 'veraltet'
            ? 'Diese App ist nicht auf dem neuesten Stand. Bitte die Seite neu laden und es dann noch einmal versuchen.'
            : e.kurz === 'voll' && e.status === 409
              ? 'An dieser gemeinsamen Liste hängen schon 99 Geräte. Mehr gehen nicht.'
              : e.kurz === 'voll'
                ? 'Es lässt sich gerade keine neue gemeinsame Liste anlegen, weil schon zu viele Listen bestehen. Das liegt nicht an der Verbindung – bitte bei der Person melden, die die Tombola eingerichtet hat.'
                : 'Das hat nicht geklappt. Bitte die Internet-Verbindung prüfen und noch einmal versuchen.', 'OK');
        return;
      }
    }
    nachladen();
    if (!neu) stand = T.leererStand();
    sync = T.abgleichNeu(code, beitritt, stand, neu);
    standUndSyncSpeichern();
    if (neu) eingerichtetSetzen(true);   // verlässt es die Liste später, sieht es weiter alles
    abgleichFehler = null;
    zeichnen();
    await abgleichen();
    if (neu) teamZeigen(); else dabeiZeigen();
  }

  // Beigetreten: Einmal deutlich sagen, dass es geklappt hat – vorher sieht ein Verkäufer nur, dass die Startseite weg ist.
  function dabeiZeigen() {
    if (!sync) return;
    $('dabeiText').textContent = 'Dieses Gerät ist jetzt Gerät ' + sync.geraet + (sync.name ? ' („' + sync.name + '“)' : '')
      + ' der gemeinsamen Liste. Jedes Los, das du verkaufst, wird dort gespeichert.';
    $('dabeiDialog').showModal();
    $('dabeiOk').focus();
  }

  $('listeAnlegen').addEventListener('click', () => beitreten(T.teamCode(rand01), true));
  // Team-Code eintippen: auf der Startseite und (am eingerichteten Gerät) in den Einstellungen.
  async function codeBeitreten(feld) {
    const code = T.codeLesen(feld.value);
    if (!code) {
      await frage('Der Team-Code hat 16 Zeichen. Bitte noch einmal vom anderen Gerät abschreiben oder dort den QR-Code scannen.', 'OK');
      return;
    }
    feld.value = '';
    codeFelder.forEach((zeigen) => zeigen());
    beitreten(code, false);
  }
  // Beim Eintippen ordnet sich der Code von selbst in Vierergruppen; darunter steht, wie viele Zeichen noch fehlen.
  function codeFeld(feld, stand) {
    // Während die Bildschirmtastatur noch an einem Zeichen "komponiert", bleibt der Text unberührt –
    // sonst verdoppeln manche Android-Tastaturen Buchstaben. Geordnet wird, sobald sie fertig ist.
    const zeigen = (e) => {
      const r = T.codeTippen(feld.value, feld.selectionStart === null ? undefined : feld.selectionStart);
      if (feld.value !== r.text && !(e && e.isComposing)) {
        feld.value = r.text;
        if (document.activeElement === feld) feld.setSelectionRange(r.stelle, r.stelle);
      }
      stand.classList.toggle('fertig', r.gueltig);
      stand.textContent = r.fehlen === 16 ? '' : r.gueltig ? '✓ 16 Zeichen – vollständig'
        : r.fehlen ? 'Noch ' + r.fehlen + ' Zeichen' : 'Im Code gibt es kein I, O, 0 oder 1.';
    };
    feld.addEventListener('input', zeigen);
    feld.addEventListener('compositionend', () => zeigen());
    feld.addEventListener('change', () => zeigen());
    return zeigen;
  }
  const codeFelder = [codeFeld($('fTeamCode'), $('fTeamCodeStand')), codeFeld($('startCode'), $('startCodeStand'))];
  $('listeBeitreten').addEventListener('submit', (e) => { e.preventDefault(); codeBeitreten($('fTeamCode')); });
  $('startBeitreten').addEventListener('submit', (e) => { e.preventDefault(); codeBeitreten($('startCode')); });

  // Startseite: Wer die Tombola leitet, richtet das Gerät ein und sieht dann alles – auch "Mit mehreren Geräten verkaufen".
  $('einrichten').addEventListener('click', async () => {
    const text = 'Nur für die Person, die die Tombola leitet. Wer Lose verkauft, öffnet stattdessen den Link vom Verein – '
      + 'sonst kommen die Lose nicht in die gemeinsame Liste. Dieses Gerät einrichten?';
    if (!await frage(text, 'Einrichten')) return;
    nachladen();
    eingerichtetSetzen(true);
    zeige('einstellungen');
  });

  $('listeVerlassen').addEventListener('click', async () => {
    await warten('Offene Lose werden noch abgegeben …', abgleichen());
    nachladen();
    if (!sync) return;
    const wartend = sync.offen.lose.length;
    const text = (wartend ? 'Achtung: ' + zahl(wartend) + (wartend === 1 ? ' Los ist' : ' Lose sind') + ' noch nicht in der gemeinsamen Liste angekommen. ' : '')
      + 'Gemeinsame Liste verlassen? Die Lose bleiben auf diesem Gerät und in der gemeinsamen Liste. Danach verkauft dieses Gerät wieder nur für sich.';
    if (!await frage(text, 'Verlassen')) return;
    nachladen();
    sync = null;
    syncSpeichern();
    abgleichFehler = null;
    zeichnen();
  });

  async function fuerAlleLeeren() {
    const text = 'Wirklich alle ' + zahl(stand.lose.length) + ' Lose und die Ziehung löschen – auf ALLEN Geräten der gemeinsamen Liste? Die Zählung beginnt überall neu.';
    if (!await frage(text, 'Für alle löschen')) return;
    try {
      const { will, ...wer } = T.abgleichWer(sync);
      const r = await warten('Die gemeinsame Liste wird geleert …', ruf('/v1/leeren', { ...wer, epoche: sync.epoche }));
      nachladen();
      if (!sync) return;
      T.abgleichGeleert(sync, stand, r.epoche);
      standUndSyncSpeichern();
      zeichnen();
    } catch (e) {
      if (e.kurz !== 'veraltet') {
        await frage(e.kurz === 'entfernt' ? ENTFERNT + ' Es kann die gemeinsame Liste nicht mehr leeren.'
          : 'Das Leeren hat nicht geklappt. Dafür braucht dieses Gerät Verbindung zur gemeinsamen Liste.', 'OK');
        return;
      }
    }
    abgleichen();
  }

  // ---------- Verwalten (Admin): Gerät entfernen, Team-Code erneuern ----------
  // Braucht das Anlege-Passwort. Es bleibt nur im Kopf dieses Fensters, solange der Admin-Bereich offen ist.
  let adminPasswort = null;

  async function adminRuf(mehr) {
    const { will, ...wer } = T.abgleichWer(sync);
    return ruf('/v1/verwalten', { ...wer, anlegen: adminPasswort, ...mehr });
  }
  const ADMIN_FEHLER = {
    keinAdmin: 'Verwalten geht erst, wenn für die gemeinsame Liste ein Anlege-Passwort hinterlegt ist.',
    alt: 'Dieses Gerät hat noch keinen eigenen Schlüssel von der gemeinsamen Liste bekommen. Bitte kurz warten, bis oben „zuletzt abgeglichen“ steht, und noch einmal versuchen.',
    entfernt: ENTFERNT,
    code: 'Der neue Team-Code ließ sich nicht vergeben. Bitte noch einmal versuchen.'
  };
  const adminFehlerText = (e) => ADMIN_FEHLER[e.kurz] || 'Das hat nicht geklappt. Bitte die Internet-Verbindung prüfen und noch einmal versuchen.';

  function zeichneAdmin(geraete) {
    $('adminListe').replaceChildren(...geraete.map((g) => {
      const li = el('li');
      const eigen = g.nr === sync.geraet;
      const name = 'Gerät ' + g.nr + (g.name && g.name !== 'Gerät ' + g.nr ? ' · ' + g.name : '');
      li.append(
        el('span', 'geraet', name + (eigen ? ' (dieses Gerät)' : '')),
        el('span', 'ziffern', zahl(g.lose) + (g.lose === 1 ? ' Los' : ' Lose')),
        el('span', g.weg || g.alt ? 'spaet' : 'matt', g.weg ? 'entfernt' : g.alt ? 'ältere App – fliegt beim Erneuern des Codes hinaus' : g.kontakt ? 'gemeldet ' + uhrzeit(g.kontakt) : 'noch nicht gemeldet')
      );
      if (!eigen && !g.weg) {
        const weg = el('button', 'knopf leise gefahr', 'Entfernen');
        weg.type = 'button';
        weg.setAttribute('aria-label', name + ' entfernen');
        weg.addEventListener('click', () => adminAendern('entfernen', g, name));
        li.append(weg);
      }
      return li;
    }));
  }

  // Entfernt ein Gerät oder erneuert nur den Team-Code. Beides vergibt einen neuen Code; die Lose bleiben, wo sie sind.
  async function adminAendern(aktion, g, name) {
    const text = aktion === 'entfernen'
      ? name + ' aus der gemeinsamen Liste entfernen? Es kann danach nichts mehr abgeben oder abholen. '
        + 'Die Lose, die es schon abgegeben hat (' + zahl(g.lose) + '), bleiben in der Liste. '
        + 'Dabei wird auch der Team-Code erneuert – neue Geräte kommen nur noch mit dem neuen Code herein.'
      : 'Team-Code erneuern? Mit dem bisherigen Code kann danach niemand mehr beitreten. '
        + 'Geräte, die schon dabei sind, verkaufen weiter; alle Lose bleiben. Neue Geräte fügt ihr danach an diesem Gerät hinzu.';
    if (!await frage(text, aktion === 'entfernen' ? 'Entfernen' : 'Erneuern')) return;
    nachladen();
    if (!sync) return;
    const neuerCode = T.teamCode(rand01);
    let r;
    try {
      r = await warten(aktion === 'entfernen' ? 'Das Gerät wird entfernt …' : 'Der Team-Code wird erneuert …',
        adminRuf(aktion === 'entfernen' ? { aktion, ziel: g.nr, neuerCode } : { aktion: 'code', neuerCode }));
    } catch (e) {
      await frage(adminFehlerText(e), 'OK');
      return;
    }
    nachladen();
    if (!sync) return;
    T.abgleichCodeNeu(sync, neuerCode, r.codeV);
    sync.geraete = r.geraete;
    syncSpeichern();
    zeichneAdmin(r.geraete);
    zeichnen();
    await frage((aktion === 'entfernen' ? name + ' ist entfernt. ' : '') + 'Der neue Team-Code gilt ab sofort. Unter „Gerät hinzufügen“ zeigt dieses Gerät ihn an.', 'OK');
  }

  // Fragt das Anlege-Passwort ab und lässt es von der gemeinsamen Liste prüfen. Liefert deren Antwort oder null.
  async function adminPruefen(text) {
    let falsch = false;
    for (;;) {
      adminPasswort = await passwortFragen(text, falsch);
      if (adminPasswort === null) return null;
      try {
        return await warten('Das Passwort wird geprüft …', adminRuf({ aktion: 'pruefen' }));
      } catch (e) {
        if (e.kurz === 'anlegen') { text = 'Das Passwort stimmt nicht. Bitte noch einmal eingeben.'; falsch = true; continue; }
        adminPasswort = null;
        await frage(adminFehlerText(e), 'OK');
        return null;
      }
    }
  }

  $('verwalten').addEventListener('click', async () => {
    nachladen();
    if (!sync) return;
    const r = await adminPruefen('Admin-Bereich: Geräte entfernen oder den Team-Code erneuern. Bitte das Anlege-Passwort eingeben.');
    if (!r || !sync) return;
    zeichneAdmin(r.geraete);
    $('adminDialog').showModal();
    $('adminFertig').focus();
  });

  // Admin-Ansicht an einem Verkäufer-Gerät: zum Beispiel für das Gerät, mit dem gezogen wird.
  // Das Passwort wird nur für diese eine Prüfung gebraucht und nirgends gespeichert.
  $('adminAn').addEventListener('click', async () => {
    nachladen();
    if (!sync) return;
    const r = await adminPruefen('Admin-Ansicht: Dieses Gerät zeigt dann auch die Ziehung und alle Einstellungen. Bitte das Anlege-Passwort eingeben.');
    adminPasswort = null;
    if (!r) return;
    nachladen();
    if (!sync) return;
    T.adminSetzen(sync, true);
    syncSpeichern();
    zeichnen();
  });
  $('adminAus').addEventListener('click', () => {
    nachladen();
    if (!sync) return;
    T.adminSetzen(sync, false);
    syncSpeichern();
    zeichnen();
  });
  $('adminCode').addEventListener('click', () => adminAendern('code'));
  $('adminFertig').addEventListener('click', () => $('adminDialog').close());
  $('adminDialog').addEventListener('close', () => { adminPasswort = null; $('adminListe').replaceChildren(); });

  function zeichneListe() {
    $('listeNeu').hidden = !ABLAGE || !!sync;
    $('listeBeitreten').hidden = !ABLAGE || !!sync;
    const v = verkaeufer();
    $('listeTitel').textContent = v ? 'Dieses Gerät' : 'Mehrere Geräte';
    $('adminAus').hidden = !(sync && sync.geraet !== 1 && sync.admin === true);
    $('listeText').textContent = !ABLAGE
      ? 'Die gemeinsame Liste für mehrere Verkaufsgeräte ist noch nicht eingerichtet. Bis dahin bitte nur an einem Gerät verkaufen.'
      : sync
        ? 'Dieses Gerät ist Gerät ' + sync.geraet + (sync.name ? ' („' + sync.name + '“)' : '') + ' der gemeinsamen Liste. Seine Losnummern beginnen bei '
          + T.nrText(T.ersteNr(sync.geraet)) + (v
            ? '. Jedes Los wird zuerst hier gespeichert und dann an die gemeinsame Liste geschickt.'
            : '. Preis, Quote und Abholfrist gelten für alle Geräte gemeinsam.')
        : 'Sollen mehrere Geräte verkaufen, tippt das erste auf „Mit mehreren Geräten verkaufen“. Es legt damit eine gemeinsame Liste an und zeigt einen QR-Code. Jedes weitere Gerät scannt ihn oder tippt hier den Team-Code ein.';
    $('loeschenText').textContent = sync
      ? 'Löscht alle verkauften Lose und die Ziehung auf allen Geräten der gemeinsamen Liste. Die Einstellungen bleiben.'
      : 'Löscht alle verkauften Lose und die Ziehung auf diesem Gerät. Die Einstellungen bleiben.';
  }

  // Ein neues Gerät scannt den QR-Code "Gerät hinzufügen": Die Adresse endet dann auf #team=…
  function beitrittAusAdresse() {
    if (!/^#team=/.test(location.hash)) return;
    const link = T.teamLinkLesen(location.hash);
    history.replaceState(null, '', location.pathname + location.search);   // der Code soll nicht in der Adresszeile stehen bleiben
    if (link) beitreten(link.code, false, link.name);   // ein mitgeschickter Name ist schon eingetragen
  }

  function zeichnen() {
    ansichtAnwenden();
    zeichneStatus();
    zeichneHinweis();
    if (!$('verkauf').hidden) zeichneVerkauf();
    if (!$('board').hidden) zeichneBoard();
    if (!$('ziehung').hidden) zeichneZiehung();
    if (!$('einstellungen').hidden) { zeichneEinstellungen(); zeichneListe(); }
  }

  $('titel').textContent = DATEN.titel;
  // Unter "localhost" läuft nur die Testfassung am Rechner. Wer hier verkauft, bekommt QR-Codes, die kein Handy öffnen kann.
  if (T.nurAmGeraet(location.href)) {
    $('testHinweisText').textContent = 'Das ist die Testfassung am Rechner. Lose von hier lassen sich am Handy nicht öffnen.'
      + (DATEN.adresse ? ' Die echte Tombola läuft unter ' + DATEN.adresse : '');
    $('testHinweis').hidden = false;
  }
  $('speicherWarnung').hidden = speicherOk();
  // Den Browser bitten, die Daten dieser Seite nicht von sich aus wegzuräumen, wenn der Gerätespeicher knapp wird.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  zeichnen();
  setInterval(zeichneHinweis, 60000);

  // Gemeinsame Liste: gleich beim Öffnen, dann alle 15 Sekunden, solange die App sichtbar ist,
  // und sofort, wenn die Verbindung zurückkommt.
  abgleichen();
  setInterval(() => { if (!document.hidden) abgleichen(); }, 15000);
  window.addEventListener('online', () => abgleichen());
  window.addEventListener('hashchange', beitrittAusAdresse);
  beitrittAusAdresse();
  window.addEventListener('hashchange', pruefenAusAdresse);
  pruefenAusAdresse();

  // Ohne Internet starten: nur auf https oder localhost möglich.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
