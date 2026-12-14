var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var KOPF = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400"
};
var SCHEMA = [
  `CREATE TABLE IF NOT EXISTS raeume (
     raum TEXT PRIMARY KEY, angelegt INTEGER NOT NULL,
     rev INTEGER NOT NULL DEFAULT 0, epoche INTEGER NOT NULL DEFAULT 1, geleert INTEGER NOT NULL DEFAULT 0,
     geraete INTEGER NOT NULL DEFAULT 0,
     ziehung TEXT, ziehung_v INTEGER NOT NULL DEFAULT 0, config TEXT, config_v INTEGER NOT NULL DEFAULT 0,
     tor TEXT, code_v INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS lose (
     raum TEXT NOT NULL, epoche INTEGER NOT NULL, nr INTEGER NOT NULL,
     daten TEXT NOT NULL, storno INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL,
     aus INTEGER NOT NULL DEFAULT 0, gew INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (raum, epoche, nr))`,
  "CREATE INDEX IF NOT EXISTS lose_rev ON lose (raum, epoche, rev)",
  `CREATE TABLE IF NOT EXISTS geraete (
     raum TEXT NOT NULL, nr INTEGER NOT NULL, name TEXT NOT NULL,
     kontakt INTEGER NOT NULL, lose INTEGER NOT NULL DEFAULT 0,
     schluessel TEXT, weg INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (raum, nr))`,
  // Die Sofortgewinne einer Runde: k = der wievielte, schwelle = bei welchem Los der Liste er fällig wird,
  // geraet = wem er zugeteilt ist (0 = noch niemandem), nr = welches Los ihn bekommen hat (0 = noch keines).
  `CREATE TABLE IF NOT EXISTS sofort (
     raum TEXT NOT NULL, epoche INTEGER NOT NULL, k INTEGER NOT NULL, schwelle INTEGER NOT NULL,
     geraet INTEGER NOT NULL DEFAULT 0, nr INTEGER NOT NULL DEFAULT 0, zeit INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (raum, epoche, k))`
];
var SPAETER = [
  ["lose", "aus", "INTEGER NOT NULL DEFAULT 0"],
  ["lose", "gew", "INTEGER NOT NULL DEFAULT 0"],
  ["raeume", "tor", "TEXT"],
  ["raeume", "code_v", "INTEGER NOT NULL DEFAULT 0"],
  ["geraete", "schluessel", "TEXT"],
  ["geraete", "weg", "INTEGER NOT NULL DEFAULT 0"],
  // 1 = dieses Gerät hat sich mit dem Anlege-Passwort als Admin ausgewiesen (Gerät 1 ist es immer).
  ["geraete", "admin", "INTEGER NOT NULL DEFAULT 0"]
];
var MAX_LISTEN = 500;
var MAX_GERAETE = 99;
var MAX_LOSE = 100;
var MAX_ANFRAGE = 1e5;
var Fehler = class extends Error {
  static {
    __name(this, "Fehler");
  }
  constructor(status, kurz) {
    super(kurz);
    this.status = status;
    this.kurz = kurz;
  }
};
function antwort(status, daten) {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { ...KOPF, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
__name(antwort, "antwort");
async function ergaenzen(db) {
  for (const [tabelle, spalte, art] of SPAETER) {
    try {
      await db.prepare("SELECT " + spalte + " FROM " + tabelle + " LIMIT 1").all();
    } catch (e) {
      try {
        await db.prepare("ALTER TABLE " + tabelle + " ADD COLUMN " + spalte + " " + art).run();
      } catch (e2) {
        await db.prepare("SELECT " + spalte + " FROM " + tabelle + " LIMIT 1").all();
      }
    }
  }
}
__name(ergaenzen, "ergaenzen");
var eingerichtet = /* @__PURE__ */ new WeakSet();
async function einrichten(db) {
  if (eingerichtet.has(db)) return;
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  await ergaenzen(db);
  eingerichtet.add(db);
}
__name(einrichten, "einrichten");
var hex = /* @__PURE__ */ __name((bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join(""), "hex");
var fingerabdruck = /* @__PURE__ */ __name(async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), "fingerabdruck");
async function raumVon(code) {
  const c = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-HJ-NP-Z2-9]{16}$/.test(c)) throw new Fehler(400, "code");
  return fingerabdruck("tombola:" + c);
}
__name(raumVon, "raumVon");
async function raumAus(b) {
  if (typeof b.raum === "string" && /^[0-9a-f]{64}$/.test(b.raum)) return b.raum;
  return raumVon(b.code);
}
__name(raumAus, "raumAus");
function neuerSchluessel() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return hex(b);
}
__name(neuerSchluessel, "neuerSchluessel");
var schluesselAbdruck = /* @__PURE__ */ __name((schluessel) => fingerabdruck("geraet:" + schluessel), "schluesselAbdruck");
var NUMMERN = 2;
var ERSTER_BLOCK = 2e3;
var BLOCK = 500;
var WEITERE = 18;
var NACH_ERSTEN = ERSTER_BLOCK + (MAX_GERAETE - 1) * BLOCK;
var HOECHSTE_NR = NACH_ERSTEN + WEITERE * MAX_GERAETE * BLOCK;
function besitzer(nr) {
  if (!Number.isInteger(nr) || nr < 1 || nr > HOECHSTE_NR) return 0;
  if (nr <= ERSTER_BLOCK) return 1;
  if (nr <= NACH_ERSTEN) return 2 + Math.floor((nr - ERSTER_BLOCK - 1) / BLOCK);
  return Math.floor((nr - NACH_ERSTEN - 1) / BLOCK) % MAX_GERAETE + 1;
}
__name(besitzer, "besitzer");
function ersterBlock(geraet) {
  return geraet === 1 ? [1, ERSTER_BLOCK] : [ERSTER_BLOCK + (geraet - 2) * BLOCK + 1, ERSTER_BLOCK + (geraet - 1) * BLOCK];
}
__name(ersterBlock, "ersterBlock");
var ganz = /* @__PURE__ */ __name((x) => Number.isInteger(x) && x >= 0, "ganz");
var SOFORT = "E";
var SOFORT_ANZAHL = 17;
var SOFORT_LOSE = 250;
var SOFORT_AB = 3;
function sofortSchwellen() {
  const zufall = new Uint32Array(SOFORT_ANZAHL);
  crypto.getRandomValues(zufall);
  return Array.from(zufall, (z, i) => {
    const von = Math.max(2, Math.floor(i * SOFORT_LOSE / SOFORT_ANZAHL) + 1);
    const bis = Math.floor((i + 1) * SOFORT_LOSE / SOFORT_ANZAHL);
    return von + z % (bis - von + 1);
  });
}
__name(sofortSchwellen, "sofortSchwellen");
function ziehungBegonnen(text) {
  const w = lesenJson(text);
  if (!w || typeof w !== "object") return false;
  return [w.ziehung, w.verfallen].some((listen) => listen && typeof listen === "object" && Object.values(listen).some((liste) => Array.isArray(liste) && liste.length > 0));
}
__name(ziehungBegonnen, "ziehungBegonnen");
function losPruefen(l, geraet) {
  const ok = l && typeof l === "object" && ganz(l.nr) && ganz(l.t) && l.t > 0 && typeof l.preis === "number" && l.preis >= 0 && l.preis <= 1e4 && typeof l.erg === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(l.erg) && typeof l.pruef === "string" && /^[A-Z0-9]{4}$/.test(l.pruef);
  if (!ok) throw new Fehler(400, "los");
  if (besitzer(l.nr) !== geraet) throw new Fehler(400, "bereich");
}
__name(losPruefen, "losPruefen");
function nummernListen(o) {
  return o && typeof o === "object" && !Array.isArray(o) && Object.values(o).every((liste) => Array.isArray(liste) && liste.every(ganz));
}
__name(nummernListen, "nummernListen");
function lesenJson(text) {
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}
__name(lesenJson, "lesenJson");
async function raumUndGeraet(db, raum, b) {
  const [r, g, sf] = await db.batch([
    db.prepare("SELECT epoche, code_v, ziehung FROM raeume WHERE raum = ?").bind(raum),
    db.prepare("SELECT nr, kontakt, schluessel, weg, admin FROM geraete WHERE raum = ? AND nr = ?").bind(raum, b.geraet),
    db.prepare("SELECT COUNT(*) AS n FROM sofort WHERE raum = ? AND epoche = (SELECT epoche FROM raeume WHERE raum = ?)").bind(raum, raum)
  ]);
  if (!r.results[0]) throw new Fehler(404, "unbekannt");
  const ger = g.results[0];
  if (!ger) throw new Fehler(403, "geraet");
  if (ger.weg) throw new Fehler(403, "entfernt");
  if (ger.schluessel) {
    if (typeof b.schluessel !== "string" || !await gleich(await schluesselAbdruck(b.schluessel), ger.schluessel)) throw new Fehler(403, "geraet");
  } else if (r.results[0].code_v > 0) {
    throw new Fehler(403, "entfernt");
  }
  return {
    epoche: r.results[0].epoche,
    codeV: r.results[0].code_v,
    kontakt: ger.kontakt,
    ohneSchluessel: !ger.schluessel,
    // Admin ist nur ein Gerät mit eigenem Schlüssel: Gerät 1 oder ein mit dem Anlege-Passwort freigeschaltetes.
    // Ein Gerät ohne Schlüssel weist sich nur mit dem Team-Code aus, den alle Verkäufer kennen.
    admin: !!ger.schluessel && (ger.nr === 1 || ger.admin === 1),
    sofortDa: sf.results[0].n >= SOFORT_ANZAHL,
    gezogen: ziehungBegonnen(r.results[0].ziehung)
  };
}
__name(raumUndGeraet, "raumUndGeraet");
var GERAETE_SQL = "SELECT nr, name, lose, kontakt, weg, (schluessel IS NULL) AS alt FROM geraete WHERE raum = ? ORDER BY nr";
async function gleich(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const fp = /* @__PURE__ */ __name(async (t) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))), "fp");
  const [x, y] = await Promise.all([fp(a), fp(b)]);
  let ungleich = 0;
  for (let i = 0; i < x.length; i++) ungleich |= x[i] ^ y[i];
  return ungleich === 0;
}
__name(gleich, "gleich");
async function beitreten(db, b, env) {
  if (b.nummern !== NUMMERN) throw new Fehler(426, "veraltet");
  const tor = await raumVon(b.code);
  const jetzt = Date.now();
  if (b.neu === true) {
    const [zahl, da] = await db.batch([
      db.prepare("SELECT COUNT(*) AS n FROM raeume"),
      db.prepare("SELECT 1 AS da FROM raeume WHERE COALESCE(tor, raum) = ?").bind(tor)
    ]);
    if (!da.results[0]) {
      const passwort = env && typeof env.ANLEGEN === "string" ? env.ANLEGEN : "";
      if (passwort && !await gleich(b.anlegen, passwort)) throw new Fehler(403, "anlegen");
      if (zahl.results[0].n >= MAX_LISTEN) throw new Fehler(507, "voll");
    }
    await db.prepare("INSERT OR IGNORE INTO raeume (raum, angelegt, tor) VALUES (?, ?, ?)").bind(tor, jetzt, tor).run();
  }
  const r = await db.prepare("UPDATE raeume SET geraete = geraete + 1 WHERE COALESCE(tor, raum) = ? AND geraete < ? RETURNING raum, geraete, epoche, code_v").bind(tor, MAX_GERAETE).first();
  if (!r) {
    const da = await db.prepare("SELECT 1 AS da FROM raeume WHERE COALESCE(tor, raum) = ?").bind(tor).first();
    throw da ? new Fehler(409, "voll") : new Fehler(404, "unbekannt");
  }
  const name = String(b.name || "").trim().slice(0, 40) || "Ger\xE4t " + r.geraete;
  const schluessel = b.will === "schluessel" ? neuerSchluessel() : null;
  await db.prepare("INSERT INTO geraete (raum, nr, name, kontakt, lose, schluessel) VALUES (?, ?, ?, ?, 0, ?)").bind(r.raum, r.geraete, name, jetzt, schluessel ? await schluesselAbdruck(schluessel) : null).run();
  const aus = { geraet: r.geraete, epoche: r.epoche, name, raum: r.raum, codeV: r.code_v };
  if (schluessel) aus.schluessel = schluessel;
  return aus;
}
__name(beitreten, "beitreten");
async function abgleich(db, b) {
  const raum = await raumAus(b);
  if (!ganz(b.geraet) || !ganz(b.epoche) || !ganz(b.seit)) throw new Fehler(400, "anfrage");
  const lose = b.lose === void 0 ? [] : b.lose;
  const storno = b.storno === void 0 ? [] : b.storno;
  const ausgaben = b.aus === void 0 ? [] : b.aus;
  const gewinne = b.gew === void 0 ? [] : b.gew;
  if (!Array.isArray(lose) || !Array.isArray(storno) || !Array.isArray(ausgaben) || !Array.isArray(gewinne) || lose.length > MAX_LOSE || storno.length > MAX_LOSE || ausgaben.length > MAX_LOSE || gewinne.length > MAX_LOSE) throw new Fehler(400, "anfrage");
  lose.forEach((l) => losPruefen(l, b.geraet));
  if (!storno.every(ganz)) throw new Fehler(400, "anfrage");
  const vermerk = /* @__PURE__ */ __name((a) => a && typeof a === "object" && ganz(a.nr) && ganz(a.t) && a.t > 0, "vermerk");
  if (!ausgaben.every(vermerk) || !gewinne.every(vermerk)) throw new Fehler(400, "anfrage");
  let ziehung = null;
  if (b.ziehung !== void 0) {
    const w = b.ziehung && b.ziehung.wert;
    if (!ganz(b.ziehung && b.ziehung.basis) || !w || !nummernListen(w.ziehung) || !nummernListen(w.verfallen)) throw new Fehler(400, "ziehung");
    ziehung = { basis: b.ziehung.basis, text: JSON.stringify({ ziehung: w.ziehung, verfallen: w.verfallen }) };
    if (ziehung.text.length > 5e4) throw new Fehler(400, "ziehung");
  }
  let config = null;
  if (b.config !== void 0) {
    if (!b.config || typeof b.config !== "object" || Array.isArray(b.config)) throw new Fehler(400, "config");
    config = JSON.stringify(b.config);
    if (config.length > 5e3) throw new Fehler(400, "config");
  }
  const stand = await raumUndGeraet(db, raum, b);
  const aktuell = b.epoche === stand.epoche;
  const jetzt = Date.now();
  const st = [];
  let ziehungAn = -1;
  let schluessel = null;
  let schluesselAn = -1;
  if (stand.ohneSchluessel && b.will === "schluessel") {
    schluessel = neuerSchluessel();
    schluesselAn = st.length;
    st.push(db.prepare("UPDATE geraete SET schluessel = ? WHERE raum = ? AND nr = ? AND schluessel IS NULL").bind(await schluesselAbdruck(schluessel), raum, b.geraet));
  }
  if (aktuell) {
    if (lose.length || storno.length || ausgaben.length || gewinne.length) {
      st.push(db.prepare("UPDATE raeume SET rev = rev + 1 WHERE raum = ?").bind(raum));
      if (lose.length && !stand.sofortDa) {
        sofortSchwellen().forEach((schwelle, i) => {
          st.push(db.prepare(
            "INSERT OR IGNORE INTO sofort (raum, epoche, k, schwelle) VALUES (?, ?, ?, ? + (SELECT COUNT(*) FROM lose WHERE raum = ? AND epoche = ?))"
          ).bind(raum, stand.epoche, i + 1, schwelle, raum, stand.epoche));
        });
      }
      for (const l of lose) {
        const daten = /* @__PURE__ */ __name((erg2) => JSON.stringify({ t: l.t, preis: l.preis, erg: erg2, pruef: l.pruef }), "daten");
        if (l.erg !== SOFORT) {
          st.push(db.prepare(
            "INSERT OR IGNORE INTO lose (raum, epoche, nr, daten, storno, rev) VALUES (?, ?, ?, ?, 0, (SELECT rev FROM raeume WHERE raum = ?))"
          ).bind(raum, stand.epoche, l.nr, daten(l.erg), raum));
          continue;
        }
        st.push(db.prepare(
          "UPDATE sofort SET nr = ? WHERE raum = ? AND epoche = ? AND k = (SELECT MIN(k) FROM sofort WHERE raum = ? AND epoche = ? AND geraet = ? AND nr = 0) AND NOT EXISTS (SELECT 1 FROM sofort WHERE raum = ? AND epoche = ? AND nr = ?) AND NOT EXISTS (SELECT 1 FROM lose WHERE raum = ? AND epoche = ? AND nr = ?)"
        ).bind(l.nr, raum, stand.epoche, raum, stand.epoche, b.geraet, raum, stand.epoche, l.nr, raum, stand.epoche, l.nr));
        st.push(db.prepare(
          "INSERT OR IGNORE INTO lose (raum, epoche, nr, daten, storno, rev) VALUES (?, ?, ?, CASE WHEN EXISTS (SELECT 1 FROM sofort WHERE raum = ? AND epoche = ? AND nr = ?) THEN ? ELSE ? END, 0, (SELECT rev FROM raeume WHERE raum = ?))"
        ).bind(raum, stand.epoche, l.nr, raum, stand.epoche, l.nr, daten(SOFORT), daten("G"), raum));
      }
      for (const nr of storno) {
        st.push(db.prepare(
          "UPDATE lose SET storno = 1, rev = (SELECT rev FROM raeume WHERE raum = ?) WHERE raum = ? AND epoche = ? AND nr = ? AND storno = 0"
        ).bind(raum, raum, stand.epoche, nr));
      }
      for (const a of ausgaben) {
        st.push(db.prepare(
          "UPDATE lose SET aus = ?, rev = (SELECT rev FROM raeume WHERE raum = ?) WHERE raum = ? AND epoche = ? AND nr = ? AND aus = 0"
        ).bind(a.t, raum, raum, stand.epoche, a.nr));
      }
      for (const g of gewinne) {
        st.push(db.prepare(
          "UPDATE lose SET gew = ?, rev = (SELECT rev FROM raeume WHERE raum = ?) WHERE raum = ? AND epoche = ? AND nr = ? AND gew = 0"
        ).bind(g.t, raum, raum, stand.epoche, g.nr));
      }
      const [von, bis] = ersterBlock(b.geraet);
      st.push(db.prepare(
        "UPDATE geraete SET lose = (SELECT COUNT(*) FROM lose WHERE raum = ? AND epoche = ? AND (nr BETWEEN ? AND ? OR (nr > ? AND ((nr - ? - 1) / ?) % ? = ?))) WHERE raum = ? AND nr = ?"
      ).bind(raum, stand.epoche, von, bis, NACH_ERSTEN, NACH_ERSTEN, BLOCK, MAX_GERAETE, b.geraet - 1, raum, b.geraet));
      if (lose.length && b.sofort === 1 && !stand.gezogen) {
        st.push(db.prepare(
          "UPDATE sofort SET geraet = ?, zeit = ? WHERE raum = ? AND epoche = ? AND k = (SELECT MIN(k) FROM sofort WHERE raum = ? AND epoche = ? AND geraet = 0   AND schwelle <= (SELECT COUNT(*) FROM lose WHERE raum = ? AND epoche = ?) + 1) AND NOT EXISTS (SELECT 1 FROM sofort WHERE raum = ? AND epoche = ? AND geraet = ? AND nr = 0) AND (SELECT lose FROM geraete WHERE raum = ? AND nr = ?) >= ?"
        ).bind(b.geraet, jetzt, raum, stand.epoche, raum, stand.epoche, raum, stand.epoche, raum, stand.epoche, b.geraet, raum, b.geraet, SOFORT_AB));
      }
    }
    if (ziehung && stand.admin) {
      ziehungAn = st.length;
      st.push(db.prepare("UPDATE raeume SET ziehung = ?, ziehung_v = ziehung_v + 1 WHERE raum = ? AND ziehung_v = ?").bind(ziehung.text, raum, ziehung.basis));
    }
    if (config && stand.admin) st.push(db.prepare("UPDATE raeume SET config = ?, config_v = config_v + 1 WHERE raum = ?").bind(config, raum));
  }
  if (st.length || jetzt - stand.kontakt > 6e4) {
    st.push(db.prepare("UPDATE geraete SET kontakt = ? WHERE raum = ? AND nr = ?").bind(jetzt, raum, b.geraet));
  }
  const lesen = st.length;
  st.push(db.prepare("SELECT rev, epoche, geleert, ziehung, ziehung_v, config, config_v, code_v FROM raeume WHERE raum = ?").bind(raum));
  st.push(db.prepare(
    "SELECT nr, daten, storno, aus, gew FROM lose WHERE raum = ? AND epoche = (SELECT epoche FROM raeume WHERE raum = ?) AND rev > ? ORDER BY nr"
  ).bind(raum, raum, aktuell ? b.seit : 0));
  st.push(db.prepare(GERAETE_SQL).bind(raum));
  st.push(db.prepare(
    "SELECT COUNT(*) AS n FROM sofort WHERE raum = ? AND epoche = (SELECT epoche FROM raeume WHERE raum = ?) AND geraet = ?"
  ).bind(raum, raum, b.geraet));
  const erg = await db.batch(st);
  const r = erg[lesen].results[0];
  const aus = {
    epoche: r.epoche,
    geleert: r.geleert,
    // wann die Liste zuletzt für alle geleert wurde (0 = nie)
    cursor: r.rev,
    lose: erg[lesen + 1].results.map((z) => {
      const l = { nr: z.nr, ...lesenJson(z.daten) };
      if (z.storno) l.storno = true;
      if (z.aus) l.aus = z.aus;
      if (z.gew) l.gew = z.gew;
      return l;
    }),
    ziehung: { v: r.ziehung_v, wert: lesenJson(r.ziehung) },
    config: { v: r.config_v, wert: lesenJson(r.config) },
    geraete: erg[lesen + 2].results,
    codeV: r.code_v,
    // wie oft der Team-Code erneuert wurde
    sofort: erg[lesen + 3].results[0].n
    // so viele Sofortgewinne sind diesem Gerät in dieser Runde bisher zugeteilt
  };
  if (schluessel && erg[schluesselAn].meta.changes === 1) {
    aus.schluessel = schluessel;
    aus.raum = raum;
  }
  // Ziehung von einem Gerät, das nicht Admin ist, wird verworfen – die App übernimmt dann die der Liste.
  // Einstellungen eines solchen Geräts bleiben ebenso liegen; die App holt sich die der Liste zurück.
  if (ziehung && (!aktuell || ziehungAn < 0 || erg[ziehungAn].meta.changes === 0)) aus.ziehungAbgelehnt = true;
  return aus;
}
__name(abgleich, "abgleich");
async function leeren(db, b) {
  const raum = await raumAus(b);
  if (!ganz(b.geraet) || !ganz(b.epoche)) throw new Fehler(400, "anfrage");
  const stand = await raumUndGeraet(db, raum, b);
  if (!stand.admin) throw new Fehler(403, "keinAdmin");
  const [neu] = await db.batch([
    db.prepare("UPDATE raeume SET epoche = epoche + 1, geleert = ?, rev = rev + 1, ziehung = NULL, ziehung_v = ziehung_v + 1 WHERE raum = ? AND epoche = ? RETURNING epoche").bind(Date.now(), raum, b.epoche),
    db.prepare("UPDATE geraete SET lose = 0 WHERE raum = ? AND EXISTS (SELECT 1 FROM raeume WHERE raum = ? AND epoche = ?)").bind(raum, raum, b.epoche + 1)
  ]);
  if (!neu.results[0]) throw new Fehler(409, "veraltet");
  return { epoche: neu.results[0].epoche };
}
__name(leeren, "leeren");
async function verwalten(db, b, env) {
  const raum = await raumAus(b);
  if (!ganz(b.geraet)) throw new Fehler(400, "anfrage");
  const stand = await raumUndGeraet(db, raum, b);
  const passwort = env && typeof env.ANLEGEN === "string" ? env.ANLEGEN : "";
  if (!passwort) throw new Fehler(403, "keinAdmin");
  if (!await gleich(b.anlegen, passwort)) throw new Fehler(403, "anlegen");
  // Passwort stimmt: Dieses Gerät darf ab jetzt auch ziehen, Einstellungen ändern und die Liste leeren.
  if (!stand.ohneSchluessel) await db.prepare("UPDATE geraete SET admin = 1 WHERE raum = ? AND nr = ?").bind(raum, b.geraet).run();
  const geraete = /* @__PURE__ */ __name(async () => (await db.prepare(GERAETE_SQL).bind(raum).all()).results, "geraete");
  if (b.aktion === "pruefen") return { codeV: stand.codeV, geraete: await geraete() };
  if (b.aktion !== "entfernen" && b.aktion !== "code") throw new Fehler(400, "anfrage");
  if (stand.ohneSchluessel) throw new Fehler(409, "alt");
  const tor = await raumVon(b.neuerCode);
  const vergeben = await db.prepare("SELECT 1 AS da FROM raeume WHERE raum = ? OR tor = ?").bind(tor, tor).first();
  if (vergeben) throw new Fehler(409, "code");
  const st = [];
  if (b.aktion === "entfernen") {
    if (!ganz(b.ziel) || b.ziel === b.geraet) throw new Fehler(400, "anfrage");
    const ziel = await db.prepare("SELECT 1 AS da FROM geraete WHERE raum = ? AND nr = ?").bind(raum, b.ziel).first();
    if (!ziel) throw new Fehler(404, "geraet");
    st.push(db.prepare("UPDATE geraete SET weg = 1 WHERE raum = ? AND nr = ?").bind(raum, b.ziel));
  }
  st.push(db.prepare("UPDATE raeume SET tor = ?, code_v = code_v + 1 WHERE raum = ? RETURNING code_v").bind(tor, raum));
  const erg = await db.batch(st);
  return { codeV: erg[erg.length - 1].results[0].code_v, geraete: await geraete() };
}
__name(verwalten, "verwalten");
var WEGE = { "/v1/beitreten": beitreten, "/v1/abgleich": abgleich, "/v1/leeren": leeren, "/v1/verwalten": verwalten };
var worker_default = {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: KOPF });
    const weg = WEGE[new URL(request.url).pathname];
    if (!weg || request.method !== "POST") return antwort(404, { fehler: "adresse" });
    try {
      const text = await request.text();
      if (text.length > MAX_ANFRAGE) throw new Fehler(413, "gross");
      let b;
      try {
        b = JSON.parse(text);
      } catch (e) {
        throw new Fehler(400, "anfrage");
      }
      if (!b || typeof b !== "object") throw new Fehler(400, "anfrage");
      await einrichten(env.DB);
      return antwort(200, await weg(env.DB, b, env));
    } catch (e) {
      if (e instanceof Fehler) return antwort(e.status, { fehler: e.kurz });
      console.error(e);
      return antwort(500, { fehler: "intern" });
    }
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map
