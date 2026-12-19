// Stammdaten der Tombola. Stand-App und Los-Seite lesen beide diese Datei.
// Preise hier ändern. Alle Preise liegen in einem gemeinsamen Preistopf und werden bei der Ziehung
// nacheinander gezogen; "ziehungen" sagt, wie oft ein Preis vergeben wird.
// Die "id" eines Preises steht in der Ziehung und darf sich nach der ersten Ziehung nicht mehr ändern.
(function (root) {
  const DATEN = {
    titel: 'Glühwein-Tombola',
    // Steht auf der Los-Seite unter dem Titel.
    verein: 'der Vöcklabrucker Tafelrunde',
    // Der gute Zweck: ein Satz, der auf jedem aufgedeckten Los steht. Leer = die Zeile entfällt.
    zweck: 'Dein Los tut Gutes: Die Vöcklabrucker Tafelrunde unterstützt damit hilfsbedürftige Kinder.',
    // Steht auf jedem Los, das im Preistopf liegt.
    ziehung: 'Die Ziehung ist am Samstag, 19. Dezember, um 17 Uhr am Stand.',
    // Wer bei der Ziehung nicht dabei ist, kann dem Verein sein Los schicken und wird bei einem Gewinn verständigt.
    // Hier die Adresse des Vereins eintragen – eine oder beide. Bleibt beides leer, gibt es den Knopf am Los nicht.
    kontakt: {
      mail: 'gregor.hoeller.vtr@gmail.com',
      whatsapp: '+436648543200'    // Handynummer mit Ländervorwahl
    },
    // Adresse der Stand-App im Internet. Dorthin führt der QR-Code "Gerät hinzufügen".
    adresse: 'https://vtr-gluehwein-tombola.pages.dev/',
    // Adresse der gemeinsamen Liste für mehrere Verkaufsgeräte (das Programm im Ordner "ablage", bei Cloudflare).
    // Leer = jedes Gerät verkauft nur für sich.
    ablage: 'https://tombola-ablage.tombola-ablage.workers.dev',
    // Sofortgewinn: Diese Stücke eines Preises werden nicht gezogen, sondern gleich aufgerubbelt – verteilt auf die ersten Lose.
    // Zugeteilt werden sie von der gemeinsamen Liste (ablage/worker.js); dort stehen dieselben zwei Zahlen, beide müssen gleich bleiben.
    // Ohne gemeinsame Liste gibt es keinen Sofortgewinn. Was bis zur Ziehung niemand aufgerubbelt hat, wird aus dem Preistopf gezogen.
    sofort: { preis: 'earbuds', anzahl: 17, lose: 250 },
    // Steht am Los mit Sofortgewinn: wo und wann er abzuholen ist.
    sofortAbholung: 'Hol deinen Gewinn am Glühweinstand ab: von Donnerstag, 17., bis Samstag, 19. Dezember.',
    preise: [
      { id: 'hotel',    name: 'Hotelgutschein – 2 Übernachtungen (kontor Boutiquehotel – Tirol)', ziehungen: 1 },
      { id: 'pool',     name: 'Poolroboter Cosmy One by BWT',            ziehungen: 1 },
      { id: 'ski',      name: 'Fischer Ski – The Curv GT 76',            ziehungen: 1 },
      { id: 'reifen',   name: '400 € Reifengutschein von RWA',           ziehungen: 1 },
      { id: 'gastro',   name: 'Gastrogutschein',                         ziehungen: 6 },
      { id: 'kochgeschirr', name: 'Kochgeschirr',                        ziehungen: 1 },
      { id: 'vip',      name: '2 VIP-Karten Heimspiel Blau-Weiß Linz',   ziehungen: 1 },
      { id: 'stella',   name: '2 Karten für Parov Stelar in Linz',       ziehungen: 1 },
      // "bild" zeigt das Los beim Sofortgewinn. Es ist nur ein Beispiel (verschiedene Modelle liegen bereit) – das sagt "bildHinweis".
      { id: 'earbuds',  name: 'Skullcandy Earbuds',                      ziehungen: 17, bild: 'motive/earbuds.jpg', bildHinweis: 'Symbolfoto' },
      { id: 'autocare', name: 'Mercedes Pappas Auto-Care Paket',         ziehungen: 1 },
      { id: 'scooter',  name: '2 Karten Scooter – Schloss Neuwartenburg', ziehungen: 1 },
      { id: 'canyoning', name: 'Gutschein für ein Canyoning-Erlebnis',   ziehungen: 1 }
    ]
  };
  // Die Tombola ist umgezogen. Wer noch die frühere Adresse öffnet (github.io), wird zur neuen geschickt –
  // samt dem Teil nach dem #, in dem das Los oder der Team-Code steckt.
  if (typeof location !== 'undefined' && /(^|\.)github\.io$/.test(location.hostname) && DATEN.adresse) {
    // Ohne ".html": Sonst leitet der Server noch einmal um, und ältere iPhones und iPads verlieren dabei den Teil nach dem #.
    const seite = location.pathname.split('/').pop().replace(/^index\.html$/, '').replace(/\.html$/, '');
    location.replace(DATEN.adresse.replace(/\/?$/, '/') + seite + location.search + location.hash);
  }
  if (typeof module === 'object' && module.exports) module.exports = DATEN;
  else root.TOMBOLA_DATEN = DATEN;
})(typeof self !== 'undefined' ? self : this);
