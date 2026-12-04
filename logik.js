// Los-Logik ohne Bildschirm: auslosen, Link bauen und lesen, ziehen, sichern.
// Läuft im Browser (window.Tombola) und in den Tests (require).
(function (root) {
  // Es gibt drei Arten von Losen:
  const GETRAENK = 'G';      // ein Getränk am Stand: Glühwein oder Schnaitl Bier, der Kunde wählt
  const TOPF = 'T';          // das Los liegt im Preistopf, aus dem bei der Ziehung alle Preise gezogen werden
  const SOFORT = 'E';        // Sofortgewinn zum Aufrubbeln (die Earbuds, siehe daten.js "sofort") – dazu ein Getränk, nicht im Preistopf
  // Ohne I, O, 0 und 1 – die verwechselt man beim Vorlesen.
  const CODE_ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const CODE_LAENGE = 4;

  const STANDARD_CONFIG = {
    preis: 10,
    quoteGetraenk: 60,    // Prozent aller Lose; der Rest (40) geht in den Preistopf
    losSeite: '',         // Adresse der Los-Seite; leer = neben der Stand-App
    abholfrist: ''
  };

  const zahl = (v, def, min, max) => {
    const n = Number(v);
    if (!isFinite(n)) return def;
    return Math.min(max, Math.max(min, n));
  };

  // Felder aus früheren Fassungen (Nieten, eigene Quoten für Glühwein und Schnaitl, Gewichte je Topf) fallen hier weg.
  function configPruefen(c) {
    const d = STANDARD_CONFIG;
    c = c && typeof c === 'object' ? c : {};
    return {
      preis: zahl(c.preis, d.preis, 0, 100000),
      quoteGetraenk: zahl(c.quoteGetraenk, d.quoteGetraenk, 0, 100),
      losSeite: String(c.losSeite || '').trim(),
      abholfrist: String(c.abholfrist || '').trim()
    };
  }

  function leererStand() {
    return { lose: [], ziehung: {}, verfallen: {}, letzteSicherung: 0 };
  }

  function standPruefen(s) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.lose)) return leererStand();
    return {
      lose: s.lose,
      ziehung: s.ziehung && typeof s.ziehung === 'object' ? s.ziehung : {},
      verfallen: s.verfallen && typeof s.verfallen === 'object' ? s.verfallen : {},
      letzteSicherung: Number(s.letzteSicherung) || 0
    };
  }

  // Ergebnis eines Loses: Getränk oder Preistopf. rand01 liefert Zufallszahlen in [0, 1).
  function auslosen(config, rand01) {
    return rand01() * 100 < config.quoteGetraenk ? GETRAENK : TOPF;
  }

  function pruefcode(rand01) {
    let s = '';
    for (let i = 0; i < CODE_LAENGE; i++) {
      s += CODE_ZEICHEN[Math.floor(rand01() * CODE_ZEICHEN.length)];
    }
    return s;
  }

  // Verkaufen mehrere Geräte in eine gemeinsame Liste, hat jedes eigene Losnummern –
  // so vergeben zwei Geräte nie dieselbe Nummer, auch nicht ohne Empfang.
  // Der Nummernplan hält die Nummern kurz: Gerät 1 hat 1 bis 2000, jedes weitere Gerät die nächsten 500
  // (Gerät 2: 2001–2500, Gerät 3: 2501–3000 … Gerät 17: 9501–10000).
  // Ist der erste Block eines Geräts voll, bekommt es weitere 500er-Blöcke: reihum hinter den ersten Blöcken
  // aller 99 Geräte, also ab 51001. Derselbe Plan steht in ablage/worker.js – beide müssen gleich bleiben.
  const NUMMERN = 2;            // Fassung des Nummernplans; die Ablage lässt nur Geräte mit derselben Fassung herein
  const ERSTER_BLOCK = 2000;
  const BLOCK = 500;
  const MAX_GERAETE = 99;
  const WEITERE = 18;           // so viele weitere Blöcke je Gerät
  const NACH_ERSTEN = ERSTER_BLOCK + (MAX_GERAETE - 1) * BLOCK;       // 51000
  const HOECHSTE_NR = NACH_ERSTEN + WEITERE * MAX_GERAETE * BLOCK;    // 942000

  // Welchem Gerät gehört eine Losnummer? 0 = keinem.
  function besitzer(nr) {
    if (!Number.isInteger(nr) || nr < 1 || nr > HOECHSTE_NR) return 0;
    if (nr <= ERSTER_BLOCK) return 1;
    if (nr <= NACH_ERSTEN) return 2 + Math.floor((nr - ERSTER_BLOCK - 1) / BLOCK);
    return Math.floor((nr - NACH_ERSTEN - 1) / BLOCK) % MAX_GERAETE + 1;
  }

  // Der Anfang des k-ten Blocks eines Geräts (0 = der erste).
  function blockAnfang(geraet, k) {
    if (k === 0) return geraet === 1 ? 1 : ERSTER_BLOCK + (geraet - 2) * BLOCK + 1;
    return NACH_ERSTEN + ((k - 1) * MAX_GERAETE + geraet - 1) * BLOCK + 1;
  }
  const ersteNr = (geraet) => blockAnfang(geraet, 0);

  // Die nächste freie Nummer eines Geräts: eins weiter – oder der Anfang seines nächsten Blocks.
  function naechsteNr(geraet, lose) {
    const hoechste = lose.reduce((m, l) => (l.nr > m && besitzer(l.nr) === geraet ? l.nr : m), 0);
    if (!hoechste) return ersteNr(geraet);
    if (besitzer(hoechste + 1) === geraet) return hoechste + 1;
    const k = hoechste <= NACH_ERSTEN ? 1 : Math.floor((hoechste - NACH_ERSTEN - 1) / (MAX_GERAETE * BLOCK)) + 2;
    if (k > WEITERE) throw new Error('Der Nummernbereich dieses Geräts ist voll.');
    return blockAnfang(geraet, k);
  }

  // gut = so viele Sofortgewinne darf dieses Gerät gerade vergeben (siehe sofortGut). Hat es einen gut, gewinnt dieses Los.
  function verkaufen(stand, config, rand01, jetzt, geraet, gut) {
    const nr = naechsteNr(geraet || 1, stand.lose);
    const los = { nr, t: jetzt, preis: config.preis, erg: gut > 0 ? SOFORT : auslosen(config, rand01), pruef: pruefcode(rand01) };
    stand.lose.push(los);
    return los;
  }

  // ---------- Sofortgewinn ----------
  // Die gemeinsame Liste teilt die Sofortgewinne zu: Sie sagt jedem Gerät beim Abgleich, wie viele ihm in dieser Runde
  // bisher zugeteilt sind (sync.sofort). Was davon noch nicht in einem eigenen Los steckt, hat das Gerät gut –
  // sein nächstes Los gewinnt, auch ohne Empfang. Ein storniertes Los hat seine Zuteilung trotzdem verbraucht.
  // Ohne gemeinsame Liste und nach Beginn der Ziehung gibt es keinen Sofortgewinn mehr.
  const ziehungBegonnen = (stand) => [stand.ziehung, stand.verfallen]
    .some((listen) => Object.values(listen || {}).some((liste) => liste.length > 0));
  function sofortGut(sync, stand) {
    if (!sync || !(sync.sofort > 0) || ziehungBegonnen(stand)) return 0;
    const vergeben = stand.lose.filter((l) => l.erg === SOFORT && besitzer(l.nr) === sync.geraet).length;
    return Math.max(0, sync.sofort - vergeben);
  }
  // So viele Sofortgewinne sind aufgerubbelt und gelten (ohne stornierte Lose).
  const sofortGewonnen = (stand) => stand.lose.filter((l) => l.erg === SOFORT && !l.storno).length;

  // Die Preise, wie sie bei der Ziehung gelten: Vom Sofortgewinn-Preis wird nur gezogen, was niemand aufgerubbelt hat.
  // Kommt nach der Ziehung noch ein Sofortgewinn dazu (ein Gerät war lange ohne Empfang), bleiben die gezogenen Lose gültig.
  function preiseZurZiehung(preise, sofort, stand) {
    if (!sofort) return preise;
    return preise.map((p) => (p.id !== sofort.preis ? p
      : { ...p, ziehungen: Math.max(sofort.anzahl - sofortGewonnen(stand), gueltigGezogene(stand, p.id).length, 0) }));
  }
  // Der Hinweis am Los und in der Stand-App.
  function sofortText(preise, sofort) {
    const p = sofort && preise.find((e) => e.id === sofort.preis);
    return p ? 'In den ersten ' + sofort.lose + ' Losen stecken ' + sofort.anzahl + ' × ' + p.name + ' zum Aufrubbeln.' : '';
  }

  // Mehrere Lose in einem Zug: Jedes wird eigens ausgelost, alle tragen dieselbe Uhrzeit – daran sind sie später
  // als zusammen verkauft zu erkennen. Entweder werden alle verkauft oder keines.
  const PAKET_MIN = 2;
  const PAKET_MAX = 10;
  // Ein Schritt am Zähler im Fenster „Mehrere Lose“: die neue Anzahl und wohin die Zahl rollt.
  // An der kleinsten und größten Anzahl bleibt der Zähler stehen (richtung: null).
  function mengeSchritt(menge, schritt) {
    const neu = Math.min(PAKET_MAX, Math.max(PAKET_MIN, menge + schritt));
    return { menge: neu, richtung: neu > menge ? 'auf' : neu < menge ? 'ab' : null };
  }
  function verkaufenMehrere(stand, config, rand01, jetzt, geraet, anzahl, gut) {
    if (!Number.isInteger(anzahl) || anzahl < PAKET_MIN || anzahl > PAKET_MAX) {
      throw new Error('Auf einmal gehen ' + PAKET_MIN + ' bis ' + PAKET_MAX + ' Lose.');
    }
    const probe = { lose: stand.lose.slice() };
    const neu = [];
    let rest = gut > 0 ? gut : 0;
    for (let i = 0; i < anzahl; i++) {
      const los = verkaufen(probe, config, rand01, jetzt, geraet, rest);   // wirft, wenn der Nummernbereich voll ist
      if (los.erg === SOFORT) rest--;
      neu.push(los);
    }
    stand.lose.push(...neu);
    return neu;
  }

  // Die Lose, die zusammen mit diesem verkauft wurden (es selbst eingeschlossen), nach Nummer geordnet; ohne stornierte.
  function paketVon(stand, los) {
    const geraet = besitzer(los.nr);
    return stand.lose
      .filter((l) => l.t === los.t && besitzer(l.nr) === geraet && (!l.storno || l.nr === los.nr))
      .sort((a, b) => a.nr - b.nr);
  }

  // Was ein Kunde ohne Handy von mehreren Losen auf einen Zettel braucht: Nummer und Prüfcode der Lose im Preistopf
  // und der Sofortgewinne. Zu einem reinen Getränke-Los braucht er nichts.
  function paketMitgeben(lose) {
    return (lose || [])
      .filter((l) => !l.storno && (l.erg === TOPF || l.erg === SOFORT))
      .map((l) => ({ nr: l.nr, pruef: l.pruef, erg: l.erg }));
  }

  // Storno geht nur, solange das Los nicht gezogen wurde.
  // Mit mehreren Geräten kann es trotzdem passieren, dass ein gezogenes Los storniert ist: wenn ein Gerät storniert,
  // bevor es von der Ziehung erfährt. Dann gilt das Storno – siehe gueltigGezogene.
  function stornieren(stand, nr) {
    const los = stand.lose.find((l) => l.nr === nr);
    if (!los || los.storno) return false;
    if (Object.values(stand.ziehung).some((liste) => liste.includes(nr))) return false;
    los.storno = true;
    return true;
  }

  const nrText = (nr) => String(nr).padStart(4, '0');

  // Rubbeln am Kundenlos: anteil = freigekratzter Teil der Folie (0 bis 1).
  // 'frei' deckt das Los auf. 'angefangen' heißt: Da rubbelt jemand – hört er auf, wird „Ganz aufdecken“ angeboten,
  // damit niemand mit halb offenem Los ohne Hinweise und ohne QR-Code zum Stand geht.
  const RUBBEL_FREI = 0.6;
  const RUBBEL_ANGEFANGEN = 0.2;
  const rubbelStand = (anteil) => (anteil >= RUBBEL_FREI ? 'frei' : anteil >= RUBBEL_ANGEFANGEN ? 'angefangen' : 'zu');

  // Die Adresse der Los-Seite, wie sie in die QR-Codes kommt. Auf der echten Adresse der Tombola (daten.js "adresse") ohne ".html":
  // Der Server dort leitet "los.html" auf "los" um, und bei dieser Umleitung verlieren ältere iPhones und iPads den Teil
  // nach dem # – also das Los. Die Los-Seite meldet dann „Kein gültiges Los“ (so am 1.12.2026 an einem iPad).
  // Ohne Umleitung kann nichts verloren gehen. Andere Adressen (Test am Rechner, eine eigene Los-Seite) bleiben, wie sie sind.
  function losSeite(adresse, echt) {
    const ohneLos = String(adresse || '').split('#')[0];
    if (!echt) return ohneLos;
    const basis = String(echt).replace(/\/?$/, '/');
    const [pfad, ...frage] = ohneLos.split('?');
    return pfad === basis + 'los.html' ? [basis + 'los', ...frage].join('?') : ohneLos;
  }

  function losLink(basis, los) {
    return basis.split('#')[0] + '#' + los.nr + '-' + los.erg + '-' + los.pruef;
  }

  // Der Link nennt Nummer, Art (G, T oder E) und Prüfcode. Lose der früheren Arten gelten nicht mehr.
  function linkLesen(hash) {
    const m = /^#?(\d{1,6})-([GTE])-([A-Z2-9]{4})$/.exec(String(hash || ''));
    if (!m) return null;
    const nr = Number(m[1]);
    if (nr < 1) return null;
    return { nr, erg: m[2], pruef: m[3] };
  }

  // Ein QR-Code für mehrere Lose: Die Lose stehen hintereinander, mit "_" getrennt. Das erste steht da wie im Link
  // eines einzelnen Loses; folgt die nächste Nummer direkt, wird sie nicht wiederholt ("8501-G-ECMG_T-ABCD").
  // "stelle" (ab 0) sagt, welches Los gerade offen ist – am Ende des Links steht sie ab 1 gezählt.
  const LINK_MAX = 20;
  function paketLink(basis, lose, stelle) {
    let davor = null;
    const teile = lose.map((l) => {
      const teil = (davor !== null && l.nr === davor + 1 ? '' : l.nr + '-') + l.erg + '-' + l.pruef;
      davor = l.nr;
      return teil;
    });
    if (stelle !== undefined) teile.push(String(stelle + 1));
    return basis.split('#')[0] + '#' + teile.join('_');
  }

  // Liest den Link eines oder mehrerer Lose: { lose, pos } oder null. pos (ab 0) ist das Los, das gerade offen ist.
  function paketLesen(hash) {
    const teile = String(hash || '').replace(/^#/, '').split('_');
    let pos = 0;
    if (teile.length > 1 && /^\d{1,2}$/.test(teile[teile.length - 1])) pos = Number(teile.pop()) - 1;
    if (teile.length > LINK_MAX) return null;
    const lose = [];
    for (const teil of teile) {
      const m = /^(?:(\d{1,6})-)?([GTE])-([A-Z2-9]{4})$/.exec(teil);
      if (!m) return null;
      const davor = lose.length ? lose[lose.length - 1].nr : 0;
      const nr = m[1] ? Number(m[1]) : davor + 1;
      if (!lose.length && !m[1]) return null;   // das erste Los nennt immer seine Nummer
      if (nr < 1 || nr <= davor) return null;   // aufsteigend, keine Nummer doppelt
      lose.push({ nr, erg: m[2], pruef: m[3] });
    }
    if (!lose.length || pos < 0 || pos >= lose.length) return null;
    return { lose, pos };
  }

  // Der QR-Code „Am Stand vorzeigen“ am offenen Los (und im gespeicherten Bild) trägt ein Kennzeichen: "_1" am Ende.
  // Scannt ihn ein Handy des Stands, springt die Los-Seite sofort zur Prüfung in der Stand-App.
  // Der QR-Code aus dem Verkaufsfenster hat das Kennzeichen nicht – damit kann auch ein Stand-Handy ein Los aufrubbeln.
  // "_1" heißt für die Los-Seite schlicht „das erste Los ist offen“: Auch Geräte mit einer älteren Fassung öffnen den Link.
  function vorzeigeLink(basis, los) {
    return losLink(basis, los) + '_1';
  }
  const vorzeigeLesen = (hash) => /^#?\d{1,6}-[GTE]-[A-Z2-9]{4}_1$/.test(String(hash || ''));

  // Gegencheck am Stand: Wer das Los eines Kunden mit einem Stand-Handy scannt, kommt von der Los-Seite
  // mit diesem Link in die Stand-App – dort wird das Los geprüft und das Getränk als ausgegeben vermerkt.
  function pruefLink(losAdresse, los) {
    const ordner = String(losAdresse).split('#')[0].split('?')[0].replace(/[^/]*$/, '');
    return ordner + '#pruefen=' + los.nr + '-' + los.pruef;
  }
  function pruefLinkLesen(hash) {
    const m = /^#pruefen=(\d{1,6})-([A-Z2-9]{4})$/.exec(String(hash || ''));
    if (!m) return null;
    const nr = Number(m[1]);
    if (nr < 1) return null;
    return { nr, pruef: m[2] };
  }

  // Die Ziehung wird je Preis geführt: Preis-id -> Liste der gezogenen Losnummern.
  function gezogene(stand, id) { return stand.ziehung[id] || []; }

  // Gezogene Nummern, deren Los storniert wurde. Sie zählen nicht als Gewinner.
  function stornoGezogen(stand, id) {
    const storniert = new Set(stand.lose.filter((l) => l.storno).map((l) => l.nr));
    return gezogene(stand, id).filter((nr) => storniert.has(nr));
  }
  function gueltigGezogene(stand, id) {
    const raus = stornoGezogen(stand, id);
    return raus.length ? gezogene(stand, id).filter((nr) => !raus.includes(nr)) : gezogene(stand, id);
  }

  const alleNummern = (listen) => Object.values(listen).reduce((alle, liste) => alle.concat(liste), []);

  // Lose, die im Preistopf liegen und noch gezogen werden können. Es gibt nur einen Topf für alle Preise:
  // Wer für einen Preis gezogen wurde oder verfallen ist, ist für alle weiteren Preise draußen.
  function imTopf(stand) {
    const raus = new Set(alleNummern(stand.ziehung).concat(alleNummern(stand.verfallen)));
    return stand.lose.filter((l) => l.erg === TOPF && !l.storno && !raus.has(l.nr));
  }

  // Für diesen Preis ist so oft gezogen worden wie vorgesehen.
  function topfFertig(stand, preis) {
    return gueltigGezogene(stand, preis.id).length >= preis.ziehungen;
  }

  // Die id des Preises, den dieses Los bei der Ziehung gewonnen hat – oder null.
  function gewinnVon(stand, nr) {
    const los = stand.lose.find((l) => l.nr === nr);
    if (!los || los.storno) return null;
    const id = Object.keys(stand.ziehung).find((k) => stand.ziehung[k].includes(nr));
    return id === undefined ? null : id;
  }

  // Zieht für diesen Preis ein Los aus dem Preistopf. Gibt die Losnummer zurück oder null.
  // Eine gezogene Nummer, deren Los inzwischen storniert ist, verfällt dabei.
  function ziehen(stand, preis, rand01) {
    const storniert = stornoGezogen(stand, preis.id);
    if (storniert.length) {
      stand.ziehung[preis.id] = gueltigGezogene(stand, preis.id);
      stand.verfallen[preis.id] = (stand.verfallen[preis.id] || []).concat(storniert);
    }
    if (topfFertig(stand, preis)) return null;
    const lose = imTopf(stand);
    if (!lose.length) return null;
    const los = lose[Math.floor(rand01() * lose.length)];
    stand.ziehung[preis.id] = gezogene(stand, preis.id).concat(los.nr);
    return los.nr;
  }

  // Preis nicht abgeholt: Die Nummer verfällt, eine andere wird gezogen.
  function neuZiehen(stand, preis, nr, rand01) {
    const liste = gezogene(stand, preis.id);
    if (!liste.includes(nr)) return null;
    stand.ziehung[preis.id] = liste.filter((n) => n !== nr);
    stand.verfallen[preis.id] = (stand.verfallen[preis.id] || []).concat(nr);
    return ziehen(stand, preis, rand01);
  }

  // Inhalt der Datei gewinner.json. Prüfcodes stehen absichtlich nicht drin.
  // "abgeschlossen" heißt: Die Ziehung ist vorbei – alle Preise sind vergeben oder der Topf ist leer.
  // Erst dann zeigt ein nicht gezogenes Los "Nicht gezogen".
  function gewinnerDatei(stand, config, preise, jetzt) {
    const gewinner = [];
    preise.forEach((p) => gueltigGezogene(stand, p.id).forEach((nr) => gewinner.push({ nr, preis: p.id })));
    const abgeschlossen = gewinner.length > 0 && (preise.every((p) => topfFertig(stand, p)) || !imTopf(stand).length);
    return { stand: new Date(jetzt).toISOString(), abholfrist: config.abholfrist, abgeschlossen, gewinner };
  }

  // Der Preis, den dieses Los laut Gewinner-Datei gewonnen hat – oder null.
  function losGewinn(los, datei) {
    if (los.erg !== TOPF || !datei || !Array.isArray(datei.gewinner)) return null;
    const g = datei.gewinner.find((e) => e.nr === los.nr);
    return g ? g.preis : null;
  }

  // Was die Los-Seite zeigt.
  function losStatus(los, datei) {
    if (los.erg === GETRAENK) return 'getraenk';
    if (los.erg === SOFORT) return 'sofort';
    if (losGewinn(los, datei)) return 'gewonnen';
    return datei && datei.abgeschlossen ? 'nichtGezogen' : 'imTopf';
  }

  // Was im Preistopf liegt, zum Aufzählen: jeder Preis einmal, mehrfache mit Anzahl.
  // Vom Sofortgewinn-Preis steht vorher nicht fest, wie viele übrig bleiben.
  function preisListe(preise, sofort) {
    return preise.map((p) => (sofort && p.id === sofort.preis ? p.name + ' – alle, die bis dahin niemand aufgerubbelt hat'
      : p.ziehungen > 1 ? p.ziehungen + ' × ' + p.name : p.name));
  }

  // Die Nachricht, mit der ein Kunde dem Verein sein Los schickt: sein Text, darunter Vorname und Nachname.
  // Die beiden Zeilen stehen immer da – wer sie am Los leer lässt, füllt sie in WhatsApp oder im Mail aus.
  function losNachricht(text, vorname, nachname) {
    const kurz = (w) => String(w == null ? '' : w).replace(/\s+/g, ' ').trim();
    const zeilen = 'Vorname: ' + kurz(vorname) + '\nNachname: ' + kurz(nachname);
    const t = String(text == null ? '' : text).trim();
    return t ? t + '\n\n' + zeilen : zeilen;
  }

  // Links, mit denen ein Kunde dem Verein sein Los schicken kann (E-Mail, WhatsApp).
  // Ohne gültige Adresse in daten.js gibt es keinen Link – und damit keinen Knopf am Los.
  function kontaktLinks(kontakt, betreff, text) {
    const k = kontakt && typeof kontakt === 'object' ? kontakt : {};
    const links = [];
    const mail = String(k.mail || '').trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      links.push({ art: 'mail', href: 'mailto:' + mail + '?subject=' + encodeURIComponent(betreff) + '&body=' + encodeURIComponent(text) });
    }
    // WhatsApp braucht die Nummer mit Ländervorwahl und ohne Zeichen. "0660 …" gilt als österreichische Nummer.
    let nummer = String(k.whatsapp || '').replace(/\D/g, '');
    if (nummer.startsWith('00')) nummer = nummer.slice(2);
    else if (nummer.startsWith('0')) nummer = '43' + nummer.slice(1);
    if (nummer.length >= 8) links.push({ art: 'whatsapp', href: 'https://wa.me/' + nummer + '?text=' + encodeURIComponent(text) });
    return links;
  }

  // Abholung am Stand: Nummer und Prüfcode gegen die Verkaufsliste prüfen.
  function losPruefen(stand, nr, pruef) {
    const los = stand.lose.find((l) => l.nr === Number(nr));
    if (!los) return { status: 'unbekannt' };
    if (los.pruef !== String(pruef || '').trim().toUpperCase()) return { status: 'falscherCode' };
    if (los.storno) return { status: 'storno', los };
    return { status: 'ok', los, gewinn: gewinnVon(stand, los.nr), sofort: los.erg === SOFORT };
  }

  // Etwas wurde übergeben: einmal vermerken, mit Uhrzeit. So fällt auf, wenn dasselbe Los zweimal kommt.
  // Jedes Los hat zwei Vermerke: "aus" fürs Getränk (das gibt es zu jedem Los, auch zum Topflos)
  // und "gew" für den Gewinn aus der Ziehung oder den Sofortgewinn. was = 'gewinn' vermerkt den Gewinn, sonst das Getränk.
  function ausgeben(stand, nr, jetzt, was) {
    const feld = was === 'gewinn' ? 'gew' : 'aus';
    const los = stand.lose.find((l) => l.nr === Number(nr));
    if (!los || los.storno || los[feld]) return false;
    los[feld] = jetzt;
    return true;
  }

  const tagVon = (t) => {
    const d = new Date(t);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  };

  function statistik(stand, jetzt) {
    const gueltig = stand.lose.filter((l) => !l.storno);
    const heute = tagVon(jetzt);
    return {
      gesamt: gueltig.length,
      heute: gueltig.filter((l) => tagVon(l.t) === heute).length,
      getraenk: gueltig.filter((l) => l.erg === GETRAENK).length,
      topf: gueltig.filter((l) => l.erg === TOPF).length,
      sofort: gueltig.filter((l) => l.erg === SOFORT).length,
      storniert: stand.lose.length - gueltig.length,
      einnahmen: gueltig.reduce((s, l) => s + (Number(l.preis) || 0), 0)
    };
  }

  // ---------- Board: wer wie viele Lose verkauft hat ----------
  // Gezählt wird nach dem Gerät, zu dem die Losnummer gehört; stornierte Lose zählen nicht.
  // geraete = die Geräte der gemeinsamen Liste ({ nr, name, weg }); eigenes = die Nummer dieses Geräts.
  // Reihenfolge: die meisten Lose zuerst, bei Gleichstand, wer heute mehr verkauft hat. Gleich viele Lose teilen sich den Platz.
  // Ein Gerät, das der Admin entfernt hat, bleibt mit seinen Losen stehen; ohne Lose fällt es heraus.
  // Geräte mit genau demselben Namen sind eine Zeile: Wer neu beitritt (anderes Handy, anderer Browser), bekommt eine neue
  // Gerätenummer und stünde sonst zweimal da. Geräte ohne Namen bleiben jedes für sich. geraet = die kleinste Nummer der Zeile.
  const geraetName = (geraete, nr) => {
    const g = (geraete || []).find((e) => e.nr === nr);
    return g && g.name ? g.name : nr ? 'Gerät ' + nr : 'Unbekannt';
  };
  function rangliste(stand, geraete, jetzt, eigenes) {
    const heute = tagVon(jetzt);
    const zeilen = new Map();
    const zeile = (nr) => {
      const g = (geraete || []).find((e) => e.nr === nr);
      const wer = g && g.name ? 'name:' + g.name : 'geraet:' + nr;
      if (!zeilen.has(wer)) zeilen.set(wer, { geraet: nr, name: geraetName(geraete, nr), lose: 0, heute: 0, platz: 0, ich: false });
      const z = zeilen.get(wer);
      z.geraet = Math.min(z.geraet, nr);
      if (nr === eigenes) z.ich = true;
      return z;
    };
    (geraete || []).forEach((g) => { if (!g.weg) zeile(g.nr); });
    stand.lose.forEach((l) => {
      if (l.storno) return;
      const z = zeile(besitzer(l.nr));
      z.lose++;
      if (tagVon(l.t) === heute) z.heute++;
    });
    const liste = Array.from(zeilen.values()).sort((a, b) => b.lose - a.lose || b.heute - a.heute || a.geraet - b.geraet);
    liste.forEach((z, i) => { z.platz = i > 0 && liste[i - 1].lose === z.lose ? liste[i - 1].platz : i + 1; });
    return liste;
  }
  // Alle verkauften Lose für das Board, die neuesten zuerst: nur Nummer, Zeit und wer verkauft hat.
  // Art und Prüfcode stehen bewusst nicht dabei – mit dieser Liste lässt sich kein Los öffnen.
  function boardLose(stand, geraete) {
    return stand.lose.filter((l) => !l.storno)
      .map((l) => ({ nr: l.nr, t: l.t, name: geraetName(geraete, besitzer(l.nr)) }))
      .sort((a, b) => b.t - a.t || b.nr - a.nr);
  }

  function sicherung(stand, config, jetzt) {
    return { art: 'tombola-sicherung', version: 1, erstellt: new Date(jetzt).toISOString(), config, stand };
  }

  function sicherungLesen(obj) {
    if (!obj || obj.art !== 'tombola-sicherung' || !obj.stand || !Array.isArray(obj.stand.lose)) {
      throw new Error('Das ist keine Sicherungsdatei der Tombola.');
    }
    const ok = obj.stand.lose.every((l) =>
      Number.isInteger(l.nr) && l.nr > 0 && typeof l.erg === 'string' && typeof l.pruef === 'string');
    if (!ok) throw new Error('Die Sicherungsdatei ist beschädigt.');
    return { stand: standPruefen(obj.stand), config: configPruefen(obj.config) };
  }

  // ---------- Mehrere Geräte: Team-Code und Abgleich mit der gemeinsamen Liste ----------
  // Jedes Gerät führt weiter seine eigene Liste und gleicht sie mit der Ablage im Internet ab (ablage/worker.js).
  // "sync" merkt sich je Gerät, was noch nicht abgegeben ist und was es von der Ablage schon kennt.

  const TEAM_LAENGE = 16;
  const PAKET = 50;   // so viele Lose gehen höchstens in eine Anfrage

  function teamCode(rand01) {
    let s = '';
    for (let i = 0; i < TEAM_LAENGE; i++) s += CODE_ZEICHEN[Math.floor(rand01() * CODE_ZEICHEN.length)];
    return s;
  }

  const codeText = (code) => String(code).replace(/(.{4})(?=.)/g, '$1-');

  function codeLesen(text) {
    const c = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return new RegExp('^[' + CODE_ZEICHEN + ']{' + TEAM_LAENGE + '}$').test(c) ? c : null;
  }

  // Team-Code beim Eintippen: Großbuchstaben in Vierergruppen mit Bindestrich, höchstens 16 Zeichen.
  // Was getippt wurde, bleibt stehen – auch Zeichen, die im Code gar nicht vorkommen (I, O, 0, 1); der Code gilt dann nicht.
  // "stelle" ist die Schreibmarke im getippten Text; zurück kommt, wo sie im geordneten Text hingehört.
  function codeTippen(text, stelle) {
    const nur = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const roh = String(text || '');
    const zeichen = nur(roh).slice(0, TEAM_LAENGE);
    const davor = Math.min(nur(stelle === undefined ? roh : roh.slice(0, stelle)).length, zeichen.length);
    return {
      text: codeText(zeichen),
      stelle: davor + Math.floor(Math.max(0, davor - 1) / 4),
      fehlen: TEAM_LAENGE - zeichen.length,
      gueltig: codeLesen(zeichen) !== null
    };
  }

  // Der Link im QR-Code "Gerät hinzufügen": die Internet-Adresse der Tombola (daten.js) mit dem Team-Code.
  // Ist keine hinterlegt, gilt die Adresse, unter der die App gerade läuft.
  // Mit Namen ist es der Link zum Verschicken: Beim Verkäufer ist der Name dann schon eingetragen.
  // Der Name steht hinter dem "#" – dieser Teil der Adresse wird nicht an den Server der Seite geschickt.
  function teamLink(adresse, seite, code, name) {
    const fest = String(adresse || '').trim();
    const basis = fest ? fest.replace(/\/?$/, '/') : new URL('./', seite).href;
    const n = nameSauber(name);
    // Auch Punkt, Klammer & Co. werden verschlüsselt: Manche Chat-Apps schneiden sie am Ende eines Links ab.
    const verpackt = encodeURIComponent(n).replace(/[!'()*.~]/g, (z) => '%' + z.charCodeAt(0).toString(16).toUpperCase());
    return basis.split('#')[0].split('?')[0] + '#team=' + code + (n ? '&name=' + verpackt : '');
  }

  // Name eines Geräts oder Verkäufers: ohne Steuerzeichen, einfache Leerzeichen, höchstens 40 Zeichen.
  function nameSauber(name) {
    const text = String(name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return Array.from(text).slice(0, 40).join('').trim();
  }

  // Liest den Teil der Adresse hinter dem "#": { code, name } oder null, wenn es kein Beitritts-Link ist.
  function teamLinkLesen(hash) {
    const m = /^#team=([^&]*)(?:&name=([^&]*))?(?:&.*)?$/.exec(String(hash || ''));
    if (!m) return null;
    let code = null;
    try { code = codeLesen(decodeURIComponent(m[1])); } catch (e) { /* kaputt kopiert */ }
    if (!code) return null;
    let name = '';
    try { name = nameSauber(decodeURIComponent(m[2] || '')); } catch (e) { /* der Name bleibt leer */ }
    return { code, name };
  }

  // "localhost" ist nur am selben Gerät erreichbar – ein Handy kommt dort nicht hin.
  function nurAmGeraet(adresse) {
    try {
      return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(adresse).hostname);
    } catch (e) {
      return false;
    }
  }

  // Diese Einstellungen gelten für alle Geräte gemeinsam. Die Adresse der Los-Seite bleibt je Gerät.
  function gemeinsameConfig(config) {
    const { preis, quoteGetraenk, abholfrist } = config;
    return { preis, quoteGetraenk, abholfrist };
  }

  // Neuer Merkzettel nach dem Anlegen der Liste oder dem Beitreten.
  // Wer die Liste anlegt, liefert seine vorhandenen Lose, die Ziehung und die Einstellungen nach.
  function abgleichNeu(code, beitritt, stand, anleger) {
    const eigene = anleger ? stand.lose.filter((l) => besitzer(l.nr) === beitritt.geraet) : [];
    const gezogen = Object.keys(stand.ziehung).length + Object.keys(stand.verfallen).length > 0;
    return {
      code, geraet: beitritt.geraet, name: beitritt.name || '', epoche: beitritt.epoche,
      // Kennung der Liste und der eigene Schlüssel dieses Geräts: Damit weist es sich bei jedem Abgleich aus.
      // codeV zählt, wie oft der Team-Code erneuert wurde; codeAlt = dieses Gerät kennt nur einen früheren Code.
      raum: beitritt.raum, schluessel: beitritt.schluessel, codeV: beitritt.codeV || 0, codeAlt: false,
      cursor: 0, ziehungV: 0, configV: 0, kontakt: 0, geraete: [],
      sofort: 0,   // so viele Sofortgewinne hat die Liste diesem Gerät in dieser Runde zugeteilt
      offen: {
        lose: eigene.map((l) => l.nr),
        storno: eigene.filter((l) => l.storno).map((l) => l.nr),
        aus: eigene.filter((l) => l.aus).map((l) => l.nr),
        gew: eigene.filter((l) => l.gew).map((l) => l.nr),
        ziehung: anleger && gezogen ? 1 : 0,
        config: anleger ? 1 : 0
      }
    };
  }

  // Wer sieht was? Das Gerät, das die gemeinsame Liste angelegt hat (Gerät 1), sieht alles.
  // Jedes weitere Gerät sieht nur Verkauf und Prüfen – außer es wurde mit dem Anlege-Passwort freigeschaltet.
  // Ein Gerät ohne gemeinsame Liste zeigt nur die Startseite ("Link öffnen oder Team-Code eintippen"),
  // bis jemand dort "Tombola einrichten" wählt (eingerichtet = true); dann sieht es alles und kann die Liste anlegen.
  // Das räumt die App für die Verkäufer auf; geschützt ist damit nichts, das macht die gemeinsame Liste selbst.
  function rolle(sync, eingerichtet) {
    if (!sync) return eingerichtet === true ? 'admin' : 'start';
    return sync.geraet === 1 || sync.admin === true ? 'admin' : 'verkauf';
  }
  function adminSetzen(sync, an) {
    if (an) sync.admin = true; else delete sync.admin;
  }

  // Merkzettel aus einer älteren Fassung der App kennen "ausgegeben" und "Gewinn übergeben" noch nicht.
  const ausOffen = (sync) => (Array.isArray(sync.offen.aus) ? sync.offen.aus : (sync.offen.aus = []));
  const gewOffen = (sync) => (Array.isArray(sync.offen.gew) ? sync.offen.gew : (sync.offen.gew = []));

  // Nach jeder Änderung am Gerät: vormerken, was die Ablage noch nicht hat.
  function abgleichVormerken(sync, was) {
    if (was.aus !== undefined && !ausOffen(sync).includes(was.aus)) ausOffen(sync).push(was.aus);
    if (was.gew !== undefined && !gewOffen(sync).includes(was.gew)) gewOffen(sync).push(was.gew);
    if (was.los !== undefined && !sync.offen.lose.includes(was.los)) sync.offen.lose.push(was.los);
    if (was.storno !== undefined && !sync.offen.storno.includes(was.storno)) sync.offen.storno.push(was.storno);
    if (was.ziehung) sync.offen.ziehung += 1;
    if (was.config) sync.offen.config += 1;
  }

  const abgleichOffen = (sync) =>
    sync.offen.lose.length > 0 || sync.offen.storno.length > 0 || ausOffen(sync).length > 0 || gewOffen(sync).length > 0
    || sync.offen.ziehung > 0 || sync.offen.config > 0;

  // Womit sich dieses Gerät bei der Ablage ausweist: Kennung der Liste, Gerätenummer und eigener Schlüssel.
  // Ein Merkzettel aus der Zeit davor hat nur den Team-Code – dann fordert das Gerät seinen Schlüssel an.
  function abgleichWer(sync) {
    const wer = sync.raum ? { raum: sync.raum, geraet: sync.geraet } : { code: sync.code, geraet: sync.geraet };
    if (sync.schluessel) wer.schluessel = sync.schluessel;
    else wer.will = 'schluessel';
    return wer;
  }

  // Der Admin hat an diesem Gerät den Team-Code erneuert: Es kennt als einziges gleich den neuen.
  function abgleichCodeNeu(sync, code, codeV) {
    sync.code = code;
    sync.codeV = codeV;
    sync.codeAlt = false;
  }

  // Was dieses Gerät der Ablage schickt.
  function abgleichAnfrage(sync, stand, config) {
    const paket = sync.offen.lose.slice(0, PAKET);
    const spaeter = sync.offen.lose.slice(PAKET);
    const nachNr = new Map(stand.lose.map((l) => [l.nr, l]));
    // Ein Storno geht erst mit, wenn auch sein Los bei der Ablage ist.
    const storno = sync.offen.storno.filter((nr) => !spaeter.includes(nr)).slice(0, PAKET);
    const aus = ausOffen(sync).filter((nr) => !spaeter.includes(nr)).slice(0, PAKET);
    const gew = gewOffen(sync).filter((nr) => !spaeter.includes(nr)).slice(0, PAKET);
    const a = {
      ...abgleichWer(sync), epoche: sync.epoche, seit: sync.cursor,
      sofort: 1,   // diese App kennt den Sofortgewinn – nur solche Geräte bekommen einen zugeteilt
      lose: paket.filter((nr) => nachNr.has(nr)).map((nr) => {
        const { t, preis, erg, pruef } = nachNr.get(nr);
        return { nr, t, preis, erg, pruef };
      }),
      storno
    };
    // Die Liste gibt es nur, wenn etwas vermerkt ist – eine ältere Ablage kennt sie nicht.
    if (aus.length) a.aus = aus.filter((nr) => nachNr.has(nr) && nachNr.get(nr).aus).map((nr) => ({ nr, t: nachNr.get(nr).aus }));
    if (gew.length) a.gew = gew.filter((nr) => nachNr.has(nr) && nachNr.get(nr).gew).map((nr) => ({ nr, t: nachNr.get(nr).gew }));
    if (sync.offen.ziehung) a.ziehung = { basis: sync.ziehungV, wert: { ziehung: stand.ziehung, verfallen: stand.verfallen } };
    if (sync.offen.config) a.config = gemeinsameConfig(config);
    // Merkt sich, was genau unterwegs ist – ohne dass es mitgeschickt wird.
    Object.defineProperty(a, 'merk', { value: { lose: paket, storno, aus, gew, ziehung: sync.offen.ziehung, config: sync.offen.config } });
    return a;
  }

  function standLeeren(stand) {
    stand.lose = [];
    stand.ziehung = {};
    stand.verfallen = {};
  }

  // Die Antwort der Ablage einarbeiten. Ändert stand und sync, gibt die gültigen Einstellungen
  // und gegebenenfalls eine Meldung zurück: 'geleert' oder 'ziehungAbgelehnt'.
  function abgleichAntwort(sync, stand, config, anfrage, antwort, jetzt) {
    const merk = anfrage.merk;
    const aktuell = antwort.epoche === sync.epoche;
    let meldung;
    let eigeneZiehungGilt = false;

    if (!aktuell) {
      // Ein anderes Gerät hat die Liste für alle geleert: Auch hier beginnt eine neue Runde.
      // Erhalten bleibt nur, was dieses Gerät erst nach dem Leeren verkauft und noch nicht abgegeben hat –
      // es wusste noch nichts vom Leeren, und diese Lose sind echte Verkäufe der neuen Runde.
      const behalten = typeof antwort.geleert === 'number'
        ? stand.lose.filter((l) => besitzer(l.nr) === sync.geraet && sync.offen.lose.includes(l.nr) && l.t > antwort.geleert)
        : [];
      standLeeren(stand);
      stand.lose = behalten;
      sync.epoche = antwort.epoche;
      sync.offen = {
        lose: behalten.map((l) => l.nr),
        storno: behalten.filter((l) => l.storno).map((l) => l.nr),
        aus: behalten.filter((l) => l.aus).map((l) => l.nr),
        gew: behalten.filter((l) => l.gew).map((l) => l.nr),
        ziehung: 0,
        config: sync.offen.config
      };
      meldung = 'geleert';
    } else {
      sync.offen.lose = sync.offen.lose.filter((nr) => !merk.lose.includes(nr));
      sync.offen.storno = sync.offen.storno.filter((nr) => !merk.storno.includes(nr));
      sync.offen.aus = ausOffen(sync).filter((nr) => !merk.aus.includes(nr));
      sync.offen.gew = gewOffen(sync).filter((nr) => !merk.gew.includes(nr));
      if (antwort.ziehungAbgelehnt) {
        // Ein anderes Gerät hat zuerst gezogen. Die eigene Ziehung wird verworfen.
        sync.offen.ziehung = 0;
        meldung = 'ziehungAbgelehnt';
      } else if (merk.ziehung) {
        eigeneZiehungGilt = true;
        if (sync.offen.ziehung === merk.ziehung) sync.offen.ziehung = 0;
      }
      if (merk.config && sync.offen.config === merk.config) sync.offen.config = 0;
    }

    const nachNr = new Map(stand.lose.map((l) => [l.nr, l]));
    antwort.lose.forEach((l) => {
      const da = nachNr.get(l.nr);
      if (!da) stand.lose.push(l);
      else {
        if (l.storno) da.storno = true;
        // Die Art des Loses legt die Liste fest: Ein Sofortgewinn, hinter dem keine Zuteilung steht, ist dort ein Getränke-Los.
        if (typeof l.erg === 'string' && l.erg !== da.erg) da.erg = l.erg;
        // Der bei der Ablage zuerst angekommene Vermerk gilt auf allen Geräten – auch vor einem eigenen, noch nicht abgegebenen.
        if (l.aus) da.aus = l.aus;
        if (l.gew) da.gew = l.gew;
      }
    });
    stand.lose.sort((a, b) => a.t - b.t || a.nr - b.nr);

    if (!sync.offen.ziehung) {
      if (antwort.ziehung.v !== sync.ziehungV || meldung) {
        const w = antwort.ziehung.wert || {};
        stand.ziehung = w.ziehung || {};
        stand.verfallen = w.verfallen || {};
      }
      sync.ziehungV = antwort.ziehung.v;
    } else if (eigeneZiehungGilt) {
      sync.ziehungV = antwort.ziehung.v;
    }
    // Sonst bleibt der bekannte Stand stehen: Hat inzwischen ein anderes Gerät gezogen,
    // lehnt die Ablage die eigene, noch offene Ziehung beim nächsten Abgleich ab.

    if (!sync.offen.config) {
      if (antwort.config.v !== sync.configV && antwort.config.wert) {
        config = configPruefen({ ...antwort.config.wert, losSeite: config.losSeite });
      }
      sync.configV = antwort.config.v;
    }

    // Ein Gerät aus der Zeit vor den Schlüsseln bekommt hier seinen eigenen und die Kennung der Liste.
    if (antwort.schluessel && !sync.schluessel) {
      sync.schluessel = antwort.schluessel;
      if (antwort.raum) sync.raum = antwort.raum;
    }
    // Hat der Admin den Team-Code an einem anderen Gerät erneuert, gilt der hier gemerkte nicht mehr zum Beitreten.
    if (typeof antwort.codeV === 'number') sync.codeAlt = antwort.codeV !== (sync.codeV || 0);
    // Sofortgewinn: Die Liste nennt, was diesem Gerät in dieser Runde zugeteilt ist. Mit einer neuen Runde beginnt das von vorn.
    if (Number.isInteger(antwort.sofort)) sync.sofort = antwort.sofort;
    else if (!aktuell) sync.sofort = 0;
    sync.cursor = antwort.cursor;
    sync.kontakt = jetzt;
    sync.geraete = antwort.geraete;
    return { config, meldung };
  }

  // Dieses Gerät hat die Liste selbst für alle geleert.
  function abgleichGeleert(sync, stand, epoche) {
    standLeeren(stand);
    sync.epoche = epoche;
    sync.cursor = 0;
    sync.sofort = 0;
    sync.offen = { lose: [], storno: [], aus: [], gew: [], ziehung: 0, config: sync.offen.config };
  }

  const api = {
    GETRAENK, TOPF, SOFORT, STANDARD_CONFIG,
    sofortGut, sofortGewonnen, preiseZurZiehung, sofortText,
    configPruefen, leererStand, standPruefen,
    auslosen, pruefcode, verkaufen, verkaufenMehrere, paketVon, paketMitgeben, PAKET_MIN, PAKET_MAX, mengeSchritt, stornieren,
    nrText, rubbelStand, losSeite, losLink, linkLesen, paketLink, paketLesen, vorzeigeLink, vorzeigeLesen, pruefLink, pruefLinkLesen,
    imTopf, gezogene, stornoGezogen, gueltigGezogene, topfFertig, gewinnVon, ziehen, neuZiehen,
    gewinnerDatei, losGewinn, losStatus, preisListe, losNachricht, kontaktLinks, losPruefen, ausgeben, statistik, rangliste, boardLose,
    sicherung, sicherungLesen,
    NUMMERN, besitzer, ersteNr, teamCode, codeText, codeLesen, codeTippen, teamLink, teamLinkLesen, nameSauber, nurAmGeraet, rolle, adminSetzen,
    abgleichNeu, abgleichVormerken, abgleichOffen, abgleichWer, abgleichCodeNeu, abgleichAnfrage, abgleichAntwort, abgleichGeleert
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Tombola = api;
})(typeof self !== 'undefined' ? self : this);
