// Los-Seite fürs Kundenhandy: liest das Los aus dem Link, lässt es aufrubbeln
// und zeigt nach der Ziehung, ob die Nummer gezogen wurde.
(function () {
  const T = window.Tombola;
  const DATEN = window.TOMBOLA_DATEN;
  const PREISE = DATEN.preise;
  const $ = (id) => document.getElementById(id);
  const el = (tag, klasse, text) => {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const ruhig = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Wer ein zweites Los scannt, landet oft im selben Tab – dort ändert sich nur der Teil nach dem #.
  // Ohne Neuladen bliebe das alte Los stehen.
  window.addEventListener('hashchange', () => location.reload());

  // Legt die Seite im Handy ab, damit ein schon geöffnetes Los auch ohne Empfang wieder aufgeht.
  // Das geht nur unter einer https-Adresse.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // ---------- Breite Ansicht ----------
  // Manche Android-Handys zeigen die Seite als „Desktop-Website“, also rund 980 Punkte breit. Das Los ist höchstens
  // 430 Punkte breit und wäre dann nur ein schmaler Streifen mit viel Platz links und rechts – genauso am Tablet.
  // In dem Fall wird die ganze Seite passend vergrößert. Die Höhe begrenzt mit, damit das Rubbelfeld auf den Bildschirm passt.
  // iPhone und iPad bleiben, wie sie sind: Dort tritt der Fall am Handy nicht auf, und die Vergrößerung ist dort nicht erprobt.
  let lupe = 1;        // so stark ist die Seite gerade vergrößert
  let rectMass = 1;    // ältere Browser melden Lage und Größe unvergrößert: Dann steht hier die Vergrößerung zum Umrechnen
  let lupeBreite = 0;
  const lupeStellen = () => {
    if (window.innerWidth === lupeBreite) return;   // nur bei neuer Breite (Drehen), nicht wenn die Adressleiste ein- und ausfährt
    lupeBreite = window.innerWidth;
    const apple = !!(window.CSS && CSS.supports && CSS.supports('-webkit-touch-callout', 'none'));
    let k = Math.min(window.innerWidth / 460, window.innerHeight / 800, 3);
    if (apple || !('zoom' in document.body.style) || k < 1.2) k = 1;
    k = Math.round(k * 100) / 100;
    lupe = k;
    document.body.style.zoom = k === 1 ? '' : String(k);
    // Konfetti und Krümel liegen über dem ganzen Bildschirm und rechnen in Bildschirmpunkten: nicht mitvergrößern.
    ['konfetti', 'spaene'].forEach((id) => { if ($(id)) $(id).style.zoom = k === 1 ? '' : String(1 / k); });
    rectMass = k > 1 && document.body.getBoundingClientRect().width < window.innerWidth / Math.sqrt(k) ? k : 1;
  };
  // Lage und Größe eines Elements so, wie der Finger sie am Bildschirm trifft – auch bei vergrößerter Seite.
  const amSchirm = (element) => {
    const r = element.getBoundingClientRect();
    return { left: r.left * rectMass, top: r.top * rectMass, width: r.width * rectMass, height: r.height * rectMass };
  };
  lupeStellen();
  window.addEventListener('resize', lupeStellen);

  $('titel').textContent = DATEN.titel;
  $('verein').textContent = DATEN.verein || '';
  // Im Link steht ein Los – oder mehrere, wenn sie zusammen gekauft wurden. Dann ist immer eines davon offen.
  const paket = T.paketLesen(location.hash);
  if (!paket) {
    $('fehler').hidden = false;
    return;
  }
  const los = paket.lose[paket.pos];
  const mehrere = paket.lose.length > 1;
  // Die Adresse dieses einen Loses: für den QR-Code zum Vorzeigen, das gespeicherte Bild und den Gegencheck am Stand.
  // Sie trägt das Kennzeichen „vorzeigen“ (logik.js): Ein Stand-Handy, das diesen QR-Code scannt, landet gleich bei der Prüfung.
  // Auf der echten Adresse steht sie ohne ".html" da, damit kein Server umleiten muss (logik.js: losSeite).
  const losAdresse = T.vorzeigeLink(T.losSeite(location.href, DATEN.adresse), los);

  // Gegencheck am Stand: Scannt jemand vom Stand das Los eines Kunden mit dem eigenen Handy, landet er hier.
  // Kundenhandys haben diese Einträge nicht.
  const standGeraet = (() => {
    try {
      if (localStorage.getItem('tombola.sync.v1')) return true;
      const stand = JSON.parse(localStorage.getItem('tombola.stand.v1') || 'null');
      return !!(stand && Array.isArray(stand.lose) && stand.lose.length);
    } catch (e) { return false; }
  })();
  // Der QR-Code „Am Stand vorzeigen“ führt ein Stand-Handy ohne Umweg zu „Los prüfen und ausgeben“ in der Stand-App.
  if (standGeraet && T.vorzeigeLesen(location.hash)) {
    location.replace(T.pruefLink(losAdresse, los));
    return;
  }

  const nr = 'Nr. ' + T.nrText(los.nr);
  // Der Preis, den dieses Los bei der Ziehung gewonnen hat. Steht ein Preis nicht mehr in daten.js, bleibt es bei „Ein Preis“.
  const gewinnName = (datei) => {
    const p = PREISE.find((e) => e.id === T.losGewinn(los, datei));
    return p ? p.name : 'Ein Preis';
  };
  // Die Schrift für alles, was gezeichnet wird (Goldfolie, gespeichertes Los-Bild) – dieselbe wie in stil.css.
  const SCHRIFT = '-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const GETRAENK = 'Glühwein oder Schnaitl Bier';
  // Sofortgewinn: ein Preis, der nicht gezogen, sondern gleich aufgerubbelt wird (daten.js "sofort").
  const SOFORT = DATEN.sofort && PREISE.some((p) => p.id === DATEN.sofort.preis) ? DATEN.sofort : null;
  const sofortName = SOFORT ? PREISE.find((p) => p.id === SOFORT.preis).name : 'Ein Preis';
  // Hat der Preis ein Foto (daten.js "bild"), zeigt es das Los mit dem Sofortgewinn – samt Vermerk, falls es nur ein Beispiel ist.
  const sofortPreis = SOFORT ? PREISE.find((p) => p.id === SOFORT.preis) : null;
  const sofortFoto = sofortPreis && sofortPreis.bild ? { bild: sofortPreis.bild, hinweis: sofortPreis.bildHinweis || '' } : null;
  const merkKeyVon = (l) => 'tombola.los.' + l.nr + '-' + l.pruef;
  const merkKey = merkKeyVon(los);
  const gemerkt = (() => { try { return localStorage.getItem(merkKey); } catch (e) { return null; } })();
  const merken = (status) => { try { localStorage.setItem(merkKey, status); } catch (e) { /* privater Modus */ } };

  document.title = 'Los ' + nr + (mehrere ? ' (' + (paket.pos + 1) + ' von ' + paket.lose.length + ')' : '') + ' – ' + DATEN.titel;
  $('nr').textContent = nr;
  $('nr').classList.toggle('lang', T.nrText(los.nr).length > 4);   // Lose von Gerät 2 aufwärts haben fünf oder sechs Stellen
  $('fussNr').textContent = 'Los ' + nr;
  $('pruef').textContent = los.pruef;
  $('karte').hidden = false;

  // Ein Los ohne Kennzeichen (QR-Code aus dem Verkaufsfenster) zeigt auch ein Stand-Handy ganz – zum Aufrubbeln.
  // Dort führt ein Balken oben weiter zu "Los prüfen und ausgeben". Kundenhandys sehen den Balken nie.
  if (standGeraet) {
    $('standBalken').href = T.pruefLink(losAdresse, los);
    $('standBalken').hidden = false;
  }

  // ---------- Mehrere Lose ----------
  // Oben steht eine Leiste mit allen Losen des Kaufs. Ein Wechsel ändert nur den Teil der Adresse nach dem # –
  // die Seite lädt dann neu (siehe oben) und zeigt das gewählte Los wie ein einzelnes.
  const speicherGeht = (() => { try { localStorage.getItem(merkKey); return true; } catch (e) { return false; } })();
  const istAuf = (l) => { try { return !!localStorage.getItem(merkKeyVon(l)); } catch (e) { return false; } };
  const stelleLink = (i) => T.paketLink(location.href, paket.lose, i);
  function leisteZeichnen() {
    if (!mehrere) return;
    const liste = el('ol');
    liste.append(...paket.lose.map((l, i) => {
      const a = el('a', istAuf(l) ? 'auf' : '', String(i + 1));
      a.href = stelleLink(i);
      a.setAttribute('aria-label', 'Los ' + (i + 1) + ', Nr. ' + T.nrText(l.nr) + (istAuf(l) ? ', schon aufgerubbelt' : ''));
      if (i === paket.pos) a.setAttribute('aria-current', 'true');
      const li = el('li');
      li.append(a);
      return li;
    }));
    $('paketLeiste').replaceChildren(el('p', '', 'Los ' + (paket.pos + 1) + ' von ' + paket.lose.length), liste);
    $('paketLeiste').hidden = false;
  }
  leisteZeichnen();

  // Nach dem Aufrubbeln: weiter zum nächsten Los, das noch zu ist – oder die Übersicht, wenn alle offen sind.
  function weiterKasten() {
    const n = paket.lose.length;
    const reihe = paket.lose.map((l, i) => i).filter((i) => i > paket.pos).concat(speicherGeht ? paket.lose.map((l, i) => i).filter((i) => i < paket.pos) : []);
    const naechstes = reihe.find((i) => !istAuf(paket.lose[i]));
    const kasten = el('div', 'weiter');
    if (naechstes !== undefined) {
      const zu = speicherGeht ? paket.lose.filter((l) => !istAuf(l)).length : n - paket.pos - 1;
      const a = el('a', 'weiter-knopf', 'Nächstes Los aufrubbeln');
      a.href = stelleLink(naechstes);
      kasten.append(el('p', '', zu === 1 ? 'Ein Los ist noch zu.' : 'Noch ' + zu + ' Lose sind zu.'), a);
      return kasten;
    }
    const getraenk = paket.lose.filter((l) => l.erg === T.GETRAENK).length;
    const sofort = paket.lose.filter((l) => l.erg === T.SOFORT).length;
    const topf = n - getraenk - sofort;
    const teile = [];
    if (sofort) teile.push(sofort + ' × Sofortgewinn');
    if (getraenk) teile.push(getraenk + ' × Getränk');
    if (topf) teile.push(topf + ' × im Preistopf');
    kasten.append(
      el('h2', '', 'Alle ' + n + ' Lose sind aufgerubbelt'),
      el('p', '', teile.join(', ') + '. Zu jedem Los gibt es ein Getränk – zeig am Stand jedes Los einzeln. Oben wechselst du zwischen deinen Losen.')
    );
    return kasten;
  }

  // ---------- Inhalte je nach Ergebnis ----------
  // Es gibt drei Arten von Losen: ein Getränk (Glühwein oder Schnaitl Bier), ein Los im Preistopf oder ein Sofortgewinn.
  // Auch zum Los im Preistopf gibt es ein Getränk – das zeigt ein kleines Feld direkt unter dem Ergebnis ("dazu").
  // "stufe" legt fest, wie groß nach dem Rubbeln gefeiert wird:
  // still (nach der Ziehung nicht gezogen), klein (Getränk), gross (im Preistopf), haupt (bei der Ziehung gezogen).
  // "motiv" ist eine Zeichnung aus motive/*.svg; "doppel" zeigt Häferl und Flasche nebeneinander.
  function inhalt(status, datei) {
    const frist = datei && datei.abholfrist ? ' Abholung: ' + datei.abholfrist + '.' : '';
    const beleg = 'Zeig dort dieses Los. Wir prüfen die Losnummer ' + T.nrText(los.nr) + ' und den Prüfcode ' + los.pruef + '.';
    if (status === 'getraenk') {
      return {
        doppel: true, stufe: 'klein', gewinn: true, dach: 'Gewonnen', gross: 'Ein Getränk', klein: GETRAENK,
        text: ['Du hast die Wahl: ein Glühwein oder ein Schnaitl Bier. Das geht aufs Haus – hol dir dein Getränk gleich am Stand.', beleg]
      };
    }
    if (status === 'sofort') {
      // Gleich gewonnen, ohne Ziehung. Das Los liegt nicht im Preistopf; ein Getränk gibt es wie zu jedem Los.
      return {
        motiv: 'stern-gold', foto: sofortFoto, stufe: 'haupt', gewinn: true, dach: 'Sofortgewinn', gross: sofortName,
        text: ['Herzlichen Glückwunsch! ' + (DATEN.sofortAbholung || 'Hol deinen Gewinn am Stand ab.'), beleg,
          'Dazu bekommst du ein Getränk: einen Glühwein oder ein Schnaitl Bier.'], dazu: true
      };
    }
    if (status === 'gewonnen') {
      return {
        motiv: 'stern-gold', stufe: 'haupt', gewinn: true, dach: 'Dein Los wurde gezogen', gross: gewinnName(datei),
        text: ['Herzlichen Glückwunsch! Hol deinen Gewinn am Stand ab.' + frist, beleg], dazu: true
      };
    }
    if (status === 'nichtGezogen') {
      const gezogen = datei.gewinner.map((g) => 'Nr. ' + T.nrText(g.nr));
      return {
        motiv: 'tanne', stufe: 'still', dach: 'Im Preistopf', gross: 'Nicht gezogen',
        text: ['Die Ziehung ist vorbei, dein Los war leider nicht dabei.'
          + (gezogen.length ? ' Gezogen wurden: ' + gezogen.join(', ') + '.' : ''),
          'Geholfen hat dein Los trotzdem – danke fürs Mitmachen!'], dazu: true
      };
    }
    return {
      motiv: 'stern-gold', stufe: 'gross', gewinn: true, dach: 'Dein Los liegt im', gross: 'Preistopf',
      text: ['Dein Los ' + nr + ' nimmt an der Ziehung teil. ' + DATEN.ziehung,
        'Dazu bekommst du ein Getränk: einen Glühwein oder ein Schnaitl Bier. Hol es dir gleich am Stand und zeig dort dieses Los.'],
      dazu: true,
      liste: { titel: 'Diese Preise werden gezogen:', punkte: T.preisListe(PREISE, SOFORT), hinweis: T.sofortText(PREISE, SOFORT) }
    };
  }

  // Wer bei der Ziehung nicht dabei ist, schickt dem Verein sein Los per E-Mail oder WhatsApp.
  // Die Knöpfe gibt es nur, wenn in daten.js eine Adresse des Vereins eingetragen ist.
  // Die Knöpfe stehen gleich sichtbar da und schicken einen fertigen Text. Vorname, Nachname und den Text
  // kann man darunter aufklappen und ändern. Sie stehen nur in der Nachricht: Die Seite legt sie nirgends ab und schickt sie nirgends hin.
  // Liefert die Teile für den Kasten „Los speichern oder verschicken“ (aktionenKasten).
  function kontaktTeile(status, datei) {
    if (status !== 'imTopf' && status !== 'gewonnen' && status !== 'sofort') return null;
    const losText = 'Los ' + nr + ', Prüfcode ' + los.pruef;
    const gewonnen = status !== 'imTopf';
    const vorschlag = status === 'sofort'
      ? 'Ich habe bei der ' + DATEN.titel + ' einen Sofortgewinn aufgerubbelt: ' + sofortName + '.\n' + losText + '.\nWie komme ich zu meinem Gewinn?'
      : gewonnen
      ? 'Mein Los wurde bei der ' + DATEN.titel + ' gezogen: ' + gewinnName(datei) + '.\n' + losText + '.\nWie komme ich zu meinem Gewinn?'
      : losText + ', im Preistopf der ' + DATEN.titel + '.\nBitte verständigt mich, wenn mein Los gezogen wird.';
    const betreff = DATEN.titel + ': Los ' + nr;
    const arten = T.kontaktLinks(DATEN.kontakt, betreff, vorschlag);
    if (!arten.length) return null;
    const feld = (titel, eingabe) => {
      const f = el('label', 'feld');
      f.append(el('span', '', titel), eingabe);
      return f;
    };
    const namensFeld = (art) => {
      const i = el('input');
      i.type = 'text'; i.maxLength = 40; i.autocomplete = art; i.autocapitalize = 'words'; i.spellcheck = false; i.enterKeyHint = 'next';
      return i;
    };
    const vorname = namensFeld('given-name'), nachname = namensFeld('family-name');
    const text = el('textarea');
    text.rows = 4; text.maxLength = 600; text.value = vorschlag;
    const namen = el('div', 'namen');
    namen.append(feld('Vorname', vorname), feld('Nachname', nachname));
    const anpassen = el('details', 'anpassen');
    anpassen.append(el('summary', '', 'Namen dazuschreiben oder Nachricht ändern'), namen, feld('Nachricht', text));

    // WhatsApp zuerst: Am Handy ist das der häufigste Weg.
    const reihe = arten.map((l, n) => n).sort((x, y) => (arten[x].art === 'whatsapp' ? 0 : 1) - (arten[y].art === 'whatsapp' ? 0 : 1));
    const knopf = [];
    const knoepfe = reihe.map((n) => {
      const l = arten[n];
      const a = el('a', 'knopf' + (l.art === 'whatsapp' ? ' whatsapp' : ''));
      if (l.art === 'whatsapp') {
        const bild = el('img');
        bild.src = 'motive/whatsapp.png'; bild.alt = ''; bild.width = 26; bild.height = 26;
        a.append(bild);
      }
      a.append(el('span', '', l.art === 'mail' ? 'E-Mail' : 'WhatsApp'));
      if (l.art !== 'mail') { a.target = '_blank'; a.rel = 'noopener'; }
      knopf[n] = a;
      return a;
    });
    // Die Knöpfe sind echte Links: Bei jeder Änderung bekommen sie den aktuellen Text.
    const verlinken = () => {
      const links = T.kontaktLinks(DATEN.kontakt, betreff, T.losNachricht(text.value, vorname.value, nachname.value));
      knopf.forEach((a, n) => { a.href = links[n].href; });
    };
    [vorname, nachname, text].forEach((e) => e.addEventListener('input', verlinken));
    verlinken();
    return {
      text: gewonnen
        ? 'Du kannst nicht zum Stand kommen? Schreib uns, dann machen wir uns die Übergabe aus.'
        : 'Nicht bei der Ziehung dabei? Schick uns dein Los – wir melden uns, wenn es gezogen wird.',
      knoepfe, anpassen,
      datenschutz: el('small', '', 'Deine Nachricht verwenden wir nur, um dich wegen deines Loses zu erreichen, und löschen sie danach.')
    };
  }

  // Der QR-Code steht auch am offenen Los, nicht nur am gespeicherten Bild: So scannt der Stand immer gleich.
  function qrKasten(status) {
    if (status !== 'getraenk' && status !== 'imTopf' && status !== 'gewonnen' && status !== 'sofort') return null;
    let svg;
    try { svg = window.QR.svg(losAdresse); } catch (e) { return null; }
    const kasten = el('div', 'kontakt vorzeigen');
    const qr = el('div', 'qr');
    qr.innerHTML = svg;
    const worte = el('div');
    worte.append(
      el('h2', '', 'Am Stand vorzeigen'),
      el('p', '', status === 'gewonnen' || status === 'sofort'
        ? 'Wir scannen diesen QR-Code, bevor du deinen Gewinn bekommst – und dein Getränk, falls du es noch nicht geholt hast.'
        : 'Wir scannen diesen QR-Code, bevor du dein Getränk bekommst. Jedes Los gilt für ein Getränk.')
    );
    kasten.append(worte, qr);
    return kasten;
  }

  // ---------- Los als Bild speichern ----------
  // Jedes Los lässt sich als Bild aufheben: mit Losnummer, Prüfcode, dem Gewinn
  // und einem QR-Code, der das Los wieder öffnet.
  // Am iPhone und iPad öffnet sich das Teilen-Fenster ("Bild sichern" für die Fotos, "In Dateien sichern"),
  // auf anderen Geräten lädt der Browser das Bild herunter.
  const bildName = 'Los-' + T.nrText(los.nr) + '-' + DATEN.titel.replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g, '-') + '.png';
  const apfelGeraet = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // Eine Zeichnung (SVG) fürs Bild. Mit fester Größe im Dateikopf klappt das in jedem Browser.
  async function zeichnungLaden(src, breite, hoehe) {
    try {
      const r = await fetch(src);
      if (!r.ok) return null;
      const svg = (await r.text()).replace('<svg ', '<svg width="' + breite + '" height="' + hoehe + '" ');
      return bildLaden('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    } catch (e) {
      return null;
    }
  }

  function bildLaden(src) {
    return new Promise((fertig) => {
      const b = new Image();
      b.onload = () => fertig(b);
      b.onerror = () => fertig(null);
      b.src = src;
    });
  }

  function umbrechen(c, text, breite) {
    const zeilen = [];
    let zeile = '';
    String(text).split(/\s+/).forEach((wort) => {
      const probe = zeile ? zeile + ' ' + wort : wort;
      if (zeile && c.measureText(probe).width > breite) { zeilen.push(zeile); zeile = wort; } else zeile = probe;
    });
    if (zeile) zeilen.push(zeile);
    return zeilen;
  }

  async function losBild(status, datei) {
    const B = 1080;
    // Der Sofortgewinn mit Foto (daten.js "bild") braucht mehr Platz: Das Bild wird dafür höher.
    const foto = status === 'sofort' && sofortFoto ? await bildLaden(sofortFoto.bild) : null;
    const H = foto ? 1960 : 1640;   // 1640: Platz für beide Getränke (Getränke-Los) oder für den Streifen "Dazu ein Getränk" (Los im Preistopf)
    const cv = document.createElement('canvas');
    cv.width = B;
    cv.height = H;
    const c = cv.getContext('2d');
    const block = (gr, gewicht) => (gewicht || 800) + ' ' + gr + 'px ' + SCHRIFT;
    const schwung = (gr) => gr + 'px "Playball", Georgia, cursive';
    try {
      await document.fonts.load(schwung(60));
    } catch (e) { /* dann eben mit der Ersatzschrift */ }
    const logo = await bildLaden('motive/vtr-logo.png');
    const rund = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

    // Nachthimmel mit ein paar Schneeflocken
    const himmel = c.createLinearGradient(0, 0, 0, H);
    himmel.addColorStop(0, '#10184A');
    himmel.addColorStop(1, '#2B3375');
    c.fillStyle = himmel;
    c.fillRect(0, 0, B, H);
    c.fillStyle = 'rgba(255, 255, 255, 0.5)';
    [[90, 60, 4], [300, 30, 3], [520, 80, 5], [760, 40, 3], [980, 100, 4], [1010, 300, 3], [40, 320, 4], [30, 900, 3],
      [1050, 760, 4], [1045, 1200, 3], [35, 1300, 4], [500, 1470, 3], [860, 1465, 4], [160, 1460, 3], [1048, 1610, 3], [32, 1760, 4]].forEach((s) => {
      c.beginPath();
      c.arc(s[0], s[1], s[2], 0, Math.PI * 2);
      c.fill();
    });

    // Kopf
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillStyle = '#F6DC8C';
    c.font = schwung(60);
    c.fillText('Dein Los bei der', 70, 125);
    c.fillStyle = '#FBF3DC';
    let gr = 96;
    c.font = block(gr);
    while (gr > 50 && c.measureText(DATEN.titel).width > B - 140) { gr -= 4; c.font = block(gr); }
    c.fillText(DATEN.titel, 70, 225);
    c.font = block(36, 600);
    c.fillText(DATEN.verein || '', 70, 290);
    if (logo) c.drawImage(logo, B - 70 - 220, 254, 220, 220 * logo.height / logo.width);

    // Das Los: helle Karte mit rotem Kopf
    const kx = 60;
    const ky = 360;
    const kb = B - 120;
    const kh = H - ky - 70;
    c.save();
    rund(kx, ky, kb, kh, 44);
    c.clip();
    c.fillStyle = '#FBF8F0';
    c.fillRect(kx, ky, kb, kh);
    c.fillStyle = '#B8191F';
    c.fillRect(kx, ky, kb, 170);
    c.restore();
    c.fillStyle = '#F6DC8C';
    c.font = schwung(64);
    c.fillText('Dein Los', kx + 50, ky + 110);
    c.fillStyle = '#FBF3DC';
    c.font = block(98);
    c.textAlign = 'right';
    c.fillText(nr, kx + kb - 50, ky + 120);
    c.strokeStyle = 'rgba(29, 42, 92, 0.3)';
    c.lineWidth = 4;
    c.setLineDash([16, 12]);
    c.beginPath();
    c.moveTo(kx + 30, ky + 170 + 26);
    c.lineTo(kx + kb - 30, ky + 170 + 26);
    c.stroke();
    c.setLineDash([]);

    // Wofür das Los gilt
    const sofort = status === 'sofort';
    const gewonnen = status === 'gewonnen' || sofort;
    const mitte = (text, yy) => c.fillText(text, B / 2, yy);
    c.textAlign = 'center';
    let y = ky + 170 + 110;
    if (status === 'getraenk') {
      // Beide Getränke nebeneinander: links das Häferl auf Rot, rechts die Flasche auf Grün.
      const [tasse, flasche] = await Promise.all([zeichnungLaden('motive/tasse.svg', 120, 124), bildLaden('motive/schnaitl.jpg')]);
      const bx = kx + 60;
      const by = ky + 170 + 56;
      const bb = kb - 120;
      const bh = 340;
      c.save();
      rund(bx, by, bb, bh, 28);
      c.clip();
      const rot = c.createLinearGradient(0, by, 0, by + bh);
      rot.addColorStop(0, '#C4222A');
      rot.addColorStop(1, '#8E1217');
      c.fillStyle = rot;
      c.fillRect(bx, by, bb / 2, bh);
      const gruen = c.createLinearGradient(0, by, 0, by + bh);
      gruen.addColorStop(0, '#22843F');
      gruen.addColorStop(1, '#145228');
      c.fillStyle = gruen;
      c.fillRect(bx + bb / 2, by, bb / 2, bh);
      c.restore();
      if (tasse) {
        const th = 230;
        c.drawImage(tasse, bx + bb / 4 - th * 120 / 124 / 2, by + (bh - th) / 2, th * 120 / 124, th);
      }
      if (flasche) {
        // Die Flasche steht auf einem hellen Schild, wie am Los selbst.
        const fh = bh - 60;
        const fb = fh * flasche.width / flasche.height;
        const fx = bx + bb * 3 / 4;
        c.fillStyle = '#F8F3E7';
        rund(fx - fb / 2 - 26, by + 14, fb + 52, bh - 28, [70, 70, 22, 22]);
        c.fill();
        c.save();
        c.globalCompositeOperation = 'multiply';
        c.drawImage(flasche, fx - fb / 2, by + 34, fb, fh);
        c.restore();
      }
      c.fillStyle = '#F6DC8C';
      c.beginPath();
      c.arc(bx + bb / 2, by + bh / 2, 46, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#1D2A5C';
      c.font = block(28, 800);
      mitte('oder', by + bh / 2 + 10);
      y = by + bh + 72;
      c.fillStyle = '#B8191F';
      c.font = block(34, 700);
      mitte('GEWONNEN', y);
      c.fillStyle = '#1D2A5C';
      c.font = block(84);
      y += 92;
      mitte('Ein Getränk', y);
      c.fillStyle = '#3A456F';
      c.font = block(36, 600);
      y += 58;
      mitte(GETRAENK + ' – am Stand abholen', y);
    } else {
      if (foto) {
        // Wie am Los selbst: nachtblaues Feld, darin das Foto auf einer hellen Kachel, der Stern als Abzeichen an der Ecke.
        const stern = await zeichnungLaden('motive/stern-gold.svg', 100, 100);
        const bx = kx + 60;
        const by = ky + 170 + 56;
        const bb = kb - 120;
        const bh = 320;
        const nacht = c.createLinearGradient(0, by, 0, by + bh);
        nacht.addColorStop(0, '#131B50');
        nacht.addColorStop(1, '#2B3076');
        c.fillStyle = nacht;
        rund(bx, by, bb, bh, 28);
        c.fill();
        const kg = 268;
        const fx = B / 2 - kg / 2;
        const fy = by + (bh - kg) / 2;
        c.fillStyle = '#F8F3E7';
        rund(fx, fy, kg, kg, 30);
        c.fill();
        // Das Foto hat weißen Grund – mit "multiply" nimmt er die Farbe der Kachel an.
        const platz = kg - 2 * 18;
        const fh = kg - 18 - 40;
        const mass = Math.min(platz / foto.width, fh / foto.height);
        c.save();
        c.globalCompositeOperation = 'multiply';
        c.drawImage(foto, B / 2 - foto.width * mass / 2, fy + 18 + (fh - foto.height * mass) / 2, foto.width * mass, foto.height * mass);
        c.restore();
        if (sofortFoto.hinweis) {
          c.fillStyle = '#4A5378';
          c.font = block(21, 600);
          mitte(sofortFoto.hinweis, fy + kg - 15);
        }
        if (stern) {
          c.save();
          c.translate(fx + 4, fy + 8);
          c.rotate(-12 * Math.PI / 180);
          c.shadowColor = 'rgba(8, 12, 44, 0.5)';
          c.shadowBlur = 10;
          c.shadowOffsetY = 5;
          c.drawImage(stern, -50, -50, 100, 100);
          c.restore();
        }
        y = by + bh + 72;
      }
      c.fillStyle = '#B8191F';
      c.font = block(34, 700);
      mitte((sofort ? 'Sofortgewinn' : gewonnen ? 'Dein Los wurde gezogen' : 'Dein Los liegt im').toUpperCase(), y);
      const name = sofort ? sofortName : gewonnen ? gewinnName(datei) : 'Preistopf';
      gr = 88;
      c.font = block(gr);
      let zeilen = umbrechen(c, name, kb - 120);
      while (zeilen.length > 2 && gr > 48) { gr -= 6; c.font = block(gr); zeilen = umbrechen(c, name, kb - 120); }
      c.fillStyle = '#1D2A5C';
      y += 30;
      zeilen.forEach((z) => { y += gr * 1.12; mitte(z, y); });
      const frist = datei && datei.abholfrist ? ' Abholung: ' + datei.abholfrist + '.' : '';
      const info = sofort ? (DATEN.sofortAbholung || 'Hol deinen Gewinn am Stand ab.')
        : gewonnen ? 'Herzlichen Glückwunsch! Hol deinen Gewinn am Stand ab.' + frist : DATEN.ziehung;
      c.font = block(34, 500);
      c.fillStyle = '#3A456F';
      y += 34;
      umbrechen(c, info, kb - 140).slice(0, 3).forEach((z) => { y += 48; mitte(z, y); });
      // Auch zum Los im Preistopf gibt es ein Getränk: roter Streifen direkt darunter.
      const sb = kb - 120;
      const sx = kx + 60;
      const sy = y + 36;
      c.fillStyle = '#B8191F';
      rund(sx, sy, sb, 92, 22);
      c.fill();
      const dazuText = 'Dazu ein Getränk: ' + GETRAENK;
      gr = 34;
      c.font = block(gr, 700);
      while (gr > 22 && c.measureText(dazuText).width > sb - 50) { gr -= 2; c.font = block(gr, 700); }
      c.fillStyle = '#FBF3DC';
      mitte(dazuText, sy + 46 + gr * 0.36);
    }

    // Unten: der QR-Code zum Scannen am Stand (das Stand-Handy prüft damit das Los), daneben Losnummer und Prüfcode.
    // Am eigenen Handy kann den Code niemand scannen – der Text sagt deshalb, wofür er da ist.
    const qg = 320;
    const qx = kx + 60;
    const qy = ky + kh - 60 - qg;
    let qrDa = false;
    try {
      const q = window.QR.matrix(losAdresse);
      const rand = 3;
      const modul = Math.floor(qg / (q.n + 2 * rand));
      const groesse = modul * (q.n + 2 * rand);
      c.fillStyle = '#FFFFFF';
      rund(qx, qy, groesse, groesse, 14);
      c.fill();
      c.fillStyle = '#000000';
      for (let zy = 0; zy < q.n; zy++) {
        for (let zx = 0; zx < q.n; zx++) {
          if (q.m[zy][zx]) c.fillRect(qx + (zx + rand) * modul, qy + (zy + rand) * modul, modul, modul);
        }
      }
      qrDa = true;
    } catch (e) { /* ohne QR-Code geht es auch */ }
    const tx = qrDa ? qx + qg + 50 : kx + 60;
    c.textAlign = 'left';
    c.fillStyle = '#59628A';
    c.font = block(30, 600);
    c.fillText('PRÜFCODE', tx, qy + 44);
    c.fillStyle = '#1D2A5C';
    c.font = block(104);
    c.fillText(los.pruef, tx, qy + 150);
    c.fillStyle = '#3A456F';
    c.font = block(28, 500);
    let ty = qy + 200;
    umbrechen(c, qrDa ? 'Zeig dieses Bild am Stand. Wir scannen den QR-Code und prüfen dein Los.' : 'Für die Abholung brauchst du Losnummer und Prüfcode.', kx + kb - 50 - tx)
      .forEach((z) => { c.fillText(z, tx, ty); ty += 38; });

    return new Promise((fertig) => cv.toBlob(fertig, 'image/png'));
  }

  // Liefert den Knopf „Los speichern“ samt Hinweis für den Kasten „Los speichern oder verschicken“.
  function speicherTeile(status, datei) {
    if (status !== 'getraenk' && status !== 'imTopf' && status !== 'gewonnen' && status !== 'sofort') return null;
    const knopf = el('button', 'knopf rot', 'Los speichern');
    knopf.type = 'button';
    const hinweis = el('small', '', apfelGeraet
      ? 'Im nächsten Fenster „Bild sichern“ wählen (kommt in die Fotos) oder „In Dateien sichern“.'
      : 'Das Bild wird auf dein Handy heruntergeladen und liegt dann bei den Downloads.');
    // Das Bild entsteht schon vorab – das Teilen-Fenster öffnet sich nur direkt auf den Fingertipp hin.
    let bild = null;
    const vorbereiten = () => {
      if (!bild) {
        bild = losBild(status, datei)
          .then((blob) => (blob ? new File([blob], bildName, { type: 'image/png' }) : null))
          .catch(() => null);
      }
      return bild;
    };
    setTimeout(vorbereiten, 300);
    knopf.addEventListener('click', async () => {
      const fertig = await vorbereiten();
      if (!fertig) {
        hinweis.textContent = 'Das Bild ließ sich nicht erstellen. Bitte mach stattdessen einen Screenshot von dieser Seite.';
        return;
      }
      if (apfelGeraet && navigator.canShare && navigator.canShare({ files: [fertig] })) {
        try {
          await navigator.share({ files: [fertig] });
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;   // Fenster ohne Auswahl geschlossen
        }
      }
      const a = el('a');
      a.href = URL.createObjectURL(fertig);
      a.download = bildName;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
    return { knopf, hinweis };
  }

  // Speichern und Verschicken stehen gleich unter dem Ergebnis: Das nutzen die meisten, noch bevor sie etwas lesen.
  function aktionenKasten(status, datei) {
    const speichern = speicherTeile(status, datei);
    const kontakt = kontaktTeile(status, datei);
    if (!speichern && !kontakt) return null;
    const kasten = el('div', 'kontakt aktionen');
    kasten.append(el('h2', '', kontakt ? 'Los speichern oder verschicken' : 'Heb dein Los gut auf'));
    if (speichern) {
      if (!kontakt) kasten.append(el('p', '', 'Für dein Getränk brauchst du Losnummer und Prüfcode. Speichere dein Los als Bild am Handy.'));
      const knoepfe = el('div', 'knoepfe');
      knoepfe.append(speichern.knopf);
      kasten.append(knoepfe, speichern.hinweis);
    }
    if (kontakt) {
      const knoepfe = el('div', 'knoepfe');
      knoepfe.append(...kontakt.knoepfe);
      kasten.append(el('p', 'trenner', kontakt.text), knoepfe, kontakt.anpassen, kontakt.datenschutz);
    }
    return kasten;
  }

  function fuellen(status, datei) {
    const i = inhalt(status, datei);
    $('ergebnis').classList.toggle('gewinn', !!i.gewinn);
    $('ergebnis').dataset.stufe = i.stufe;
    $('ergebnis').dataset.art = status;
    $('ergebnis').dataset.foto = i.foto ? '1' : '';
    $('dach').textContent = i.dach;
    $('gross').textContent = i.gross;
    $('gross').classList.toggle('lang', i.gross.length > 14);
    $('gross').classList.toggle('sehr-lang', i.gross.length > 45);
    $('klein').textContent = i.klein || '';
    $('klein').hidden = !i.klein;
    // Reihenfolge unter dem Ergebnis: der wichtigste Satz, dann Speichern und Verschicken, dann der QR-Code zum Vorzeigen.
    // Der Rest (weitere Hinweise, Preisliste) ist zum Aufklappen – den liest man in Ruhe.
    const details = $('details');
    details.replaceChildren(el('p', '', i.text[0]));
    const aktionen = aktionenKasten(status, datei);
    if (aktionen) details.append(aktionen);
    const vorzeigen = qrKasten(status);
    if (vorzeigen) details.append(vorzeigen);
    const rest = i.text.slice(1).map((t) => el('p', '', t));
    if (i.liste) {
      const ul = el('ul', 'preise');
      ul.append(...i.liste.punkte.map((punkt) => el('li', '', punkt)));
      const kasten = el('div', 'im-topf');
      kasten.append(el('p', '', i.liste.titel), ul);
      if (i.liste.hinweis) kasten.append(el('small', 'sofort-hinweis', 'Sofortgewinn: ' + i.liste.hinweis));
      rest.push(kasten);
    }
    if (i.liste || rest.length > 1) {
      const mehr = el('details', 'mehr');
      mehr.append(el('summary', '', i.liste ? 'Mehr Infos und alle Preise' : 'Mehr Infos zu deinem Los'), ...rest);
      details.append(mehr);
    } else {
      details.append(...rest);
    }
    // Wofür das Geld ist, steht auf jedem Los – ein kurzer Satz, der sichtbar bleibt.
    if (DATEN.zweck) details.append(el('p', 'zweck', DATEN.zweck));
    // Das Getränk zum Los im Preistopf: Das Feld schließt direkt unten ans Ergebnis an. Sichtbar wird es erst beim Aufdecken.
    $('dazu').dataset.zeigen = i.dazu ? '1' : '';
    if (i.dazu && !$('dazuTasse').firstChild) {
      fetch('motive/tasse.svg')
        .then((r) => (r.ok ? r.text() : ''))
        .then((svg) => { $('dazuTasse').innerHTML = svg; })
        .catch(() => {});
    }
    if (ohneNetz && status === 'imTopf') {
      details.append(el('p', 'klein-text', 'Gerade keine Verbindung: Ob dein Los schon gezogen wurde, siehst du hier erst wieder mit Internet.'));
    }
    if (i.doppel) {
      // Ein Bild mit beiden Getränken: links das Häferl Glühwein, rechts die Flasche Schnaitl.
      const tasse = el('div', 'halb tasse');
      const flasche = el('div', 'halb flasche');
      const pille = el('span', 'pille');
      const foto = el('img');
      foto.src = 'motive/schnaitl.jpg';
      foto.alt = '';
      pille.append(foto);
      flasche.append(pille);
      $('motiv').setAttribute('role', 'img');
      $('motiv').setAttribute('aria-label', 'Ein Häferl Glühwein und eine Flasche Schnaitl Bier');
      $('motiv').replaceChildren(tasse, el('span', 'oder', 'oder'), flasche);
      fetch('motive/tasse.svg')
        .then((r) => (r.ok ? r.text() : ''))
        .then((svg) => { tasse.innerHTML = svg; })
        .catch(() => {});
    } else if (i.foto) {
      // Ein Foto des Preises auf einer hellen Kachel; der Stern bleibt als Abzeichen an der Ecke.
      const kachel = el('span', 'kachel');
      const bild = el('img');
      bild.src = i.foto.bild;
      bild.alt = '';
      kachel.append(bild);
      if (i.foto.hinweis) kachel.append(el('small', 'vermerk', i.foto.hinweis));
      const abzeichen = el('span', 'abzeichen');
      $('motiv').setAttribute('role', 'img');
      $('motiv').setAttribute('aria-label', i.gross + (i.foto.hinweis ? ' (' + i.foto.hinweis + ')' : ''));
      $('motiv').replaceChildren(kachel, abzeichen);
      fetch('motive/' + i.motiv + '.svg')
        .then((r) => (r.ok ? r.text() : ''))
        .then((svg) => { abzeichen.innerHTML = svg; })
        .catch(() => {});
    } else {
      fetch('motive/' + i.motiv + '.svg')
        .then((r) => (r.ok ? r.text() : ''))
        .then((svg) => { $('motiv').innerHTML = svg; })
        .catch(() => {});
    }
    return i;
  }

  function aufdecken(status, i, feiern) {
    $('decke').classList.add('weg');
    $('antippen').hidden = true;
    $('ergebnis').removeAttribute('aria-hidden');
    $('ergebnis').classList.add('offen');
    $('details').hidden = false;
    const dazu = $('dazu').dataset.zeigen === '1';
    $('dazu').hidden = !dazu;
    $('karte').classList.toggle('mit-dazu', dazu);
    $('ansage').textContent = i.dach + ': ' + i.gross + (dazu ? '. Dazu ein Getränk: ' + GETRAENK : '');
    merken(status);
    if (mehrere) {
      leisteZeichnen();
      $('details').prepend(weiterKasten());
    }
    if (feiern && !ruhig) auftritt(i.stufe);
  }

  // ---------- Auftritt nach dem Rubbeln ----------
  // Die Bewegungen selbst stehen in stil.css (Abschnitt "Auftritt"); hier werden sie nur ausgelöst.
  function auftritt(stufe) {
    $('ergebnis').classList.add('auftritt');
    $('details').classList.add('auftritt');
    if (stufe === 'still') return;
    const gross = stufe === 'gross' || stufe === 'haupt';
    if (gross) $('karte').classList.add('wumms');
    // Handys mit Android vibrieren kurz mit; iPhones können das im Browser nicht.
    try {
      if (navigator.vibrate) navigator.vibrate(gross ? [70, 50, 70, 50, 220] : [60]);
    } catch (e) { /* nicht wichtig */ }
    konfetti(stufe);
  }

  // ---------- Rubbelfeld ----------
  // ---------- Folienkrümel ----------
  // Wie bei einem echten Rubbellos: Was der Finger abkratzt, wird ein Stück weggeschoben, fällt und verschwindet.
  // Gibt eine Funktion zurück, die an einer Stelle des Bildschirms Krümel in Wischrichtung losschickt.
  function kruemelMaschine(masstab) {
    const canvas = $('spaene');
    if (!canvas || ruhig) return () => {};
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const c = canvas.getContext('2d');
    let W = 0;
    let H = 0;
    const anpassen = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    anpassen();
    window.addEventListener('resize', anpassen);

    // Dunkler als die Folie, damit man die Krümel auf dem Gold sieht – dazwischen ein paar helle Glanzstücke.
    const farben = ['#8A6A1F', '#A27A22', '#6F5417', '#B98F2F', '#8A6A1F', '#FFF4CC'];
    const zufall = (a, b) => a + Math.random() * (b - a);
    const teile = [];
    let laeuft = false;
    let zuletzt = 0;

    function bild(t) {
      const dt = Math.min(0.04, (t - zuletzt) / 1000);
      zuletzt = t;
      c.clearRect(0, 0, W, H);
      // Ein zarter Schatten hebt die Krümel von der Folie ab.
      c.shadowColor = 'rgba(40, 28, 0, 0.35)';
      c.shadowBlur = 2;
      c.shadowOffsetY = 1;
      for (let i = teile.length - 1; i >= 0; i--) {
        const p = teile[i];
        p.alter += dt;
        if (p.alter >= p.leben) { teile.splice(i, 1); continue; }
        p.vy += 640 * masstab * dt;          // Schwerkraft
        p.vx *= 1 - 1.8 * dt;                // die Luft bremst
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.winkel += p.dreh * dt;
        c.globalAlpha = Math.min(1, (1 - p.alter / p.leben) * 2.4);
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.winkel);
        c.fillStyle = p.farbe;
        c.fillRect(-p.b / 2, -p.h / 2, p.b, p.h);
        c.restore();
      }
      c.globalAlpha = 1;
      if (teile.length) requestAnimationFrame(bild);
      else laeuft = false;
    }

    // x, y: Stelle am Bildschirm. rx, ry: Wischrichtung (Länge 1, oder 0 beim Antippen).
    return (x, y, rx, ry) => {
      if (teile.length >= 140) return;
      const tempo = zufall(70, 190) * masstab;
      teile.push({
        x: x + rx * 16 * masstab + zufall(-10, 10) * masstab,
        y: y + ry * 16 * masstab + zufall(-10, 10) * masstab,
        vx: rx * tempo + zufall(-75, 75) * masstab,
        vy: ry * tempo * 0.6 - zufall(30, 110) * masstab,   // ein kleiner Hüpfer, dann fällt der Krümel
        b: zufall(2.5, 6.5) * masstab,
        h: zufall(1.5, 3.4) * masstab,
        winkel: zufall(0, Math.PI),
        dreh: zufall(-9, 9),
        farbe: farben[Math.floor(Math.random() * farben.length)],
        alter: 0,
        leben: zufall(0.5, 0.95)
      });
      if (!laeuft) {
        laeuft = true;
        zuletzt = performance.now();
        requestAnimationFrame(bild);
      }
    };
  }

  // fertig(): genug freigerubbelt. angefangen(): Finger abgesetzt, ein Stück ist frei, aber noch nicht genug.
  function rubbelfeld(fertig, angefangen) {
    const canvas = $('decke');
    const dpr = Math.min((window.devicePixelRatio || 1) * lupe, 2);   // bei vergrößerter Seite feiner malen, sonst wirkt die Folie unscharf
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.scale(dpr, dpr);

    // Goldfolie mit Glanzstreifen und ein paar Sternen
    const folie = c.createLinearGradient(0, 0, w, h);
    folie.addColorStop(0, '#F3D98C');
    folie.addColorStop(0.5, '#D7AC4A');
    folie.addColorStop(1, '#EDCF7C');
    c.fillStyle = folie;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255, 255, 255, 0.17)';
    c.lineWidth = 9;
    for (let x = -h; x < w; x += 34) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + h, h);
      c.stroke();
    }
    const stern = (x, y, r) => {
      c.beginPath();
      for (let k = 0; k < 10; k++) {
        const wi = -Math.PI / 2 + k * Math.PI / 5;
        const rad = k % 2 ? r * 0.42 : r;
        c.lineTo(x + Math.cos(wi) * rad, y + Math.sin(wi) * rad);
      }
      c.closePath();
      c.fill();
    };
    c.fillStyle = 'rgba(255, 255, 255, 0.4)';
    [[0.13, 0.16, 0.05], [0.86, 0.13, 0.035], [0.9, 0.5, 0.025], [0.1, 0.56, 0.03], [0.17, 0.87, 0.04],
      [0.82, 0.86, 0.05], [0.5, 0.12, 0.022], [0.55, 0.9, 0.025]].forEach((s) => stern(w * s[0], h * s[1], w * s[2]));
    c.strokeStyle = 'rgba(29, 42, 92, 0.55)';
    c.lineWidth = 2.5;
    c.setLineDash([9, 7]);
    c.strokeRect(12, 12, w - 24, h - 24);
    c.setLineDash([]);
    c.fillStyle = '#1D2A5C';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let gr = w * 0.25;
    c.font = '800 ' + gr + 'px ' + SCHRIFT;
    gr *= Math.min(1, (w * 0.72) / c.measureText('Rubbeln').width);
    c.font = '800 ' + gr + 'px ' + SCHRIFT;
    c.fillText('Rubbeln', w / 2, h * 0.46);
    c.font = '600 ' + w * 0.052 + 'px ' + SCHRIFT;
    c.fillText('mit dem Finger freilegen', w / 2, h * 0.46 + gr * 0.74);

    // Ab hier wird gekratzt wie bei einem echten Rubbellos: Wo der Finger fährt, ist die Folie sofort ganz weg –
    // nichts scheint vorher durch. Die Spur ist schmal, man muss also ein bisschen kratzen, bis das Ergebnis frei liegt.
    // Der Finger setzt in festen Abständen runde Tupfer. So zählt der Weg des Fingers –
    // nicht, wie oft das Handy die Bewegung meldet.
    const FREI_AB = 128;               // unter dieser Deckkraft (von 255) gilt eine Stelle als freigekratzt
    const radius = w * 0.08;           // halbe Breite der Kratzspur: ein Strich nimmt rund ein Sechstel der Feldbreite
    const abstand = radius * 0.25;
    const tupfer = document.createElement('canvas');
    tupfer.width = tupfer.height = Math.ceil(radius * 2 * dpr);
    const tc = tupfer.getContext('2d');
    const mitte = tupfer.width / 2;
    const verlauf = tc.createRadialGradient(mitte, mitte, 0, mitte, mitte, mitte);
    // Deckend bis knapp an den Rand, dort nur so weich, dass die Kante nicht pixelig wirkt.
    verlauf.addColorStop(0, 'rgba(0, 0, 0, 1)');
    verlauf.addColorStop(0.9, 'rgba(0, 0, 0, 1)');
    verlauf.addColorStop(1, 'rgba(0, 0, 0, 0)');
    tc.fillStyle = verlauf;
    tc.fillRect(0, 0, tupfer.width, tupfer.height);

    c.globalCompositeOperation = 'destination-out';
    const kruemel = kruemelMaschine(w / 311);
    let gesummt = 0;
    const folieBei = (x, y) => {
      const px = Math.round(x * dpr);
      const py = Math.round(y * dpr);
      return px >= 0 && py >= 0 && px < canvas.width && py < canvas.height ? c.getImageData(px, py, 1, 1).data[3] / 255 : 0;
    };
    // Setzt einen Tupfer. Wo dabei Folie weggeht, fliegen Krümel weg.
    // Geprüft wird vorn an der Kratzkante (beim Antippen in der Mitte): Unter dem Finger selbst hat der Tupfer davor
    // die Folie schon weggenommen – dort gäbe es nie Krümel.
    const tupfen = (x, y, rx, ry) => {
      const vx = x + rx * radius * 0.9;
      const vy = y + ry * radius * 0.9;
      const folieDa = folieBei(vx, vy);
      c.drawImage(tupfer, x - radius, y - radius, radius * 2, radius * 2);
      if (folieDa < 0.5) return;
      const r = amSchirm(canvas);
      const m = r.width / w || 1;
      // Die Krümel lösen sich über die ganze Breite der Kratzspur.
      const krume = () => {
        const quer = (Math.random() * 2 - 1) * radius * 0.8;
        kruemel(r.left + (vx - ry * quer) * m, r.top + (vy + rx * quer) * m, rx, ry);
      };
      if (Math.random() < 0.55) krume();
      if (Math.random() < 0.3) krume();
      // Ein feines Kribbeln unter dem Finger, wo das Handy es kann (Android).
      const jetzt = Date.now();
      if (navigator.vibrate && !ruhig && jetzt - gesummt > 90) {
        gesummt = jetzt;
        navigator.vibrate(5);
      }
    };
    let letzter = null;
    let seitTupfer = 0;                // Weg seit dem letzten Tupfer
    let zaehler = 0;
    let erledigt = false;
    // Der Finger wird in Bildschirmpunkten gemeldet, gemalt wird im Maß der Folie beim Aufbau (w mal h) – auch wenn
    // die Seite vergrößert ist oder das Feld seither seine Größe geändert hat.
    const punkt = (e) => {
      const r = amSchirm(canvas);
      return [(e.clientX - r.left) * w / (r.width || w), (e.clientY - r.top) * h / (r.height || h)];
    };
    const wisch = (a, b) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const lang = Math.hypot(dx, dy);
      let pos = abstand - seitTupfer;
      while (pos <= lang) {
        tupfen(a[0] + dx * pos / lang, a[1] + dy * pos / lang, dx / lang, dy / lang);
        pos += abstand;
      }
      seitTupfer = lang - (pos - abstand);
    };
    // Wie viel frei sein muss, steht in logik.js (rubbelStand). abgesetzt: Der Finger hat die Folie eben verlassen.
    const pruefen = (abgesetzt) => {
      if (erledigt) return;
      const d = c.getImageData(0, 0, canvas.width, canvas.height).data;
      let frei = 0;
      let alle = 0;
      for (let i = 3; i < d.length; i += 4 * 23) {
        alle++;
        if (d[i] < FREI_AB) frei++;
      }
      const stand = T.rubbelStand(frei / alle);
      if (stand === 'frei') { erledigt = true; fertig(); }
      else if (abgesetzt && stand === 'angefangen' && angefangen) angefangen();
    };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      letzter = punkt(e);
      tupfen(letzter[0], letzter[1], 0, 0);
      seitTupfer = 0;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!letzter) return;
      const p = punkt(e);
      wisch(letzter, p);
      letzter = p;
      if (++zaehler % 6 === 0) pruefen(false);
    });
    ['pointerup', 'pointercancel'].forEach((name) => canvas.addEventListener(name, () => {
      letzter = null;
      pruefen(true);
    }));
  }

  // ---------- Konfetti in den Vereinsfarben ----------
  // klein: ein sanfter Stoß. gross: Stoß aus der Mitte, Kanonen von beiden Seiten, Regen von oben.
  // haupt: wie gross, aber länger.
  function konfetti(stufe) {
    const canvas = $('konfetti');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    const farben = ['#009934', '#00A2E8', '#FFEB00', '#FF0000', '#FBF3DC', '#E6BE5A', '#B8191F'];
    const zufall = (a, b) => a + Math.random() * (b - a);
    const feld = amSchirm($('ergebnis'));
    const mx = feld.left + feld.width / 2;
    const my = feld.top + feld.height / 2;
    const teile = [];

    function teil(x, y, vx, vy) {
      const wurf = Math.random();
      teile.push({
        x, y, vx, vy,
        form: wurf < 0.55 ? 'blatt' : wurf < 0.8 ? 'punkt' : 'band',
        g: zufall(6, 12), rot: zufall(0, 6.3), vr: zufall(-9, 9),
        kipp: zufall(0, 6.3), vk: zufall(5, 11), alter: 0,
        farbe: farben[Math.floor(Math.random() * farben.length)]
      });
    }
    function stoss(x, y, richtung, streuung, anzahl, tempo) {
      for (let n = 0; n < anzahl; n++) {
        const w = richtung + zufall(-streuung, streuung);
        const v = tempo * zufall(0.4, 1);
        teil(x, y, Math.cos(w) * v, Math.sin(w) * v);
      }
    }
    const mitte = (anzahl, tempo) => () => stoss(mx, my, -Math.PI / 2, 1.3, anzahl, H * tempo);
    const kanonen = (anzahl) => () => {
      stoss(-10, H * 0.92, -Math.PI * 0.36, 0.3, anzahl, H * 2.3);
      stoss(W + 10, H * 0.92, -Math.PI * 0.64, 0.3, anzahl, H * 2.3);
    };
    const regen = (anzahl) => () => {
      for (let n = 0; n < anzahl; n++) teil(zufall(0, W), zufall(-H * 0.3, -10), zufall(-30, 30), zufall(H * 0.1, H * 0.3));
    };

    // Drehbuch: [Sekunde, was passiert]
    const plan = stufe === 'klein'
      ? [[0, mitte(46, 0.85)]]
      : [[0, mitte(130, 1.3)], [0.25, kanonen(55)], [0.7, regen(45)], [1.15, kanonen(40)], [1.6, regen(45)]];
    if (stufe === 'haupt') {
      plan.push([2.1, kanonen(55)], [2.6, regen(55)], [3.1, mitte(90, 1.3)], [3.7, kanonen(45)], [4.2, regen(60)]);
    }

    const start = performance.now();
    let vorher = start;
    (function bild(jetzt) {
      const dt = Math.min(0.05, (jetzt - vorher) / 1000);
      vorher = jetzt;
      const zeit = (jetzt - start) / 1000;
      while (plan.length && plan[0][0] <= zeit) plan.shift()[1]();

      c.clearRect(0, 0, W, H);
      for (let n = teile.length - 1; n >= 0; n--) {
        const p = teile[n];
        p.alter += dt;
        // Papier: schnell los, dann vom Luftwiderstand gebremst und flatternd nach unten.
        p.vx -= p.vx * 2.2 * dt;
        p.vy += (H * 1.3 - p.vy * 2.2) * dt;
        p.x += (p.vx + Math.sin(p.alter * p.vk * 0.5 + p.kipp) * 45) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > H + 30 || p.alter > 9) { teile.splice(n, 1); continue; }
        c.save();
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.scale(1, Math.cos(p.alter * p.vk + p.kipp));   // kippt wie ein Blatt Papier
        c.fillStyle = p.farbe;
        if (p.form === 'punkt') {
          c.beginPath();
          c.arc(0, 0, p.g * 0.42, 0, 6.3);
          c.fill();
        } else if (p.form === 'band') {
          c.fillRect(-p.g * 0.17, -p.g * 1.1, p.g * 0.34, p.g * 2.2);
        } else {
          c.fillRect(-p.g / 2, -p.g / 3, p.g, p.g * 0.66);
        }
        c.restore();
      }
      if (plan.length || teile.length) requestAnimationFrame(bild);
    })(start);
  }

  // ---------- Ablauf ----------
  // Gewinnnummern holen. Ohne Netz oder vor der Ziehung gilt einfach das Ergebnis aus dem Link.
  let ohneNetz = false;
  // Bei schlechtem Empfang am Stand wird nicht endlos gewartet: Nach ein paar Sekunden zählt das wie „ohne Netz“,
  // damit das Rubbelfeld nicht leer bleibt.
  const abbruch = typeof AbortController === 'function' ? new AbortController() : null;
  const frist = setTimeout(() => { if (abbruch) abbruch.abort(); }, 4000);
  const gewinner = fetch('gewinner.json', { cache: 'no-store', signal: abbruch ? abbruch.signal : undefined })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => { ohneNetz = true; return null; })
    .finally(() => clearTimeout(frist));
  const spaetestens = (ms) => new Promise((fertig) => setTimeout(fertig, ms));
  const schrift = document.fonts && document.fonts.load
    ? Promise.race([
      document.fonts.load('20px "Playball"').catch(() => {}),
      spaetestens(3000)
    ])
    : Promise.resolve();

  // Was unter der Folie steht, hängt von den Gewinnnummern ab – das kann bei schlechtem Empfang ein paar Sekunden dauern.
  const bereit = Promise.all([gewinner, schrift]).then(([datei]) => {
    const status = T.losStatus(los, datei);
    return { status, i: fuellen(status, datei) };
  });
  const knopf = $('antippen');
  if (gemerkt) {
    // Schon einmal aufgerubbelt: gleich zeigen, sobald der Inhalt da ist. Gefeiert wird nur, wenn der Gewinn neu ist.
    knopf.hidden = true;
    bereit.then(({ status, i }) => aufdecken(status, i, status === 'gewonnen' && gemerkt !== 'gewonnen'));
  } else {
    // Die Folie liegt sofort da und lässt sich gleich rubbeln – gewartet wird nur beim Aufdecken, und das sagt der Knopf dann auch.
    let da = false;
    let gewollt = false;
    bereit.then(() => { da = true; });
    const zeigen = () => {
      if (gewollt) return;
      gewollt = true;
      if (!da) {
        knopf.textContent = 'Einen Moment …';
        knopf.disabled = true;
      }
      bereit.then(({ status, i }) => aufdecken(status, i, true));
    };
    // Wer zu rubbeln begonnen hat und absetzt, bekommt statt der leisen Zeile einen deutlichen Knopf.
    rubbelfeld(zeigen, () => {
      if (gewollt) return;
      knopf.textContent = 'Ganz aufdecken';
      knopf.classList.add('deutlich');
    });
    knopf.addEventListener('click', zeigen);
  }
})();
