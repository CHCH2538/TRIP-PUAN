// SUC-68: builds src/domain/airports.json, the airport list the Create trip destination search uses.
//
// Source: OurAirports (https://ourairports.com/data/), the airports.csv and countries.csv files from
// https://github.com/davidmegginson/ourairports-data, downloaded 6 Dec 2026. OurAirports releases the
// data into the public domain ("no guarantee of accuracy"), so the derived file needs no attribution.
//
//   node scripts/make-airports.mjs <folder holding the downloaded airports.csv and countries.csv>
//
// Keeps only large and medium airports with an IATA code and scheduled service. Each row is
// [IATA code, English city, English airport name, country code, 1 when large / 0 when medium].
// Thai names are not copied here: the search joins them from src/domain/trip-code.ts at run time.
// The CSVs are read as data only; nothing in them is run.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const folder = process.argv[2];
if (!folder) throw new Error("Usage: node scripts/make-airports.mjs <folder with airports.csv and countries.csv>");
const OUT = resolve("src/domain/airports.json");

/** RFC 4180 rows: quoted fields may hold commas, doubled quotes and line breaks. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    rows.push(row);
    row = [];
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else field += c;
  }
  if (field || row.length) endRow();
  const [header, ...body] = rows;
  return body.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

const read = (name) => parseCsv(readFileSync(join(folder, name), "utf8"));

/** "Taipei (Songshan)", "Honolulu, Oahu" → the city alone. */
const cityOf = (municipality) => municipality.split(/[,(]/)[0].trim();

/**
 * Where OurAirports names the town an airport stands in rather than the city it serves. Only cities a
 * Thai group flies to, so the search finds the airport under the city's name.
 */
const CITY_SERVED = { NRT: "Tokyo" };

const IATA = /^[A-Z]{3}$/;
const airports = read("airports.csv")
  .filter((a) => (a.type === "large_airport" || a.type === "medium_airport") && a.scheduled_service === "yes" && IATA.test(a.iata_code))
  .map((a) => [a.iata_code, CITY_SERVED[a.iata_code] ?? (cityOf(a.municipality) || a.name), a.name, a.iso_country, a.type === "large_airport" ? 1 : 0])
  .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

const used = new Set(airports.map((a) => a[3]));
const countries = Object.fromEntries(
  read("countries.csv")
    .filter((c) => used.has(c.code))
    .map((c) => [c.code, c.name])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
);

// One airport per line keeps the diff readable when the list is rebuilt.
const lines = airports.map((a) => JSON.stringify(a));
writeFileSync(OUT, `{"countries":${JSON.stringify(countries)},\n"airports":[\n${lines.join(",\n")}\n]}\n`);
console.log(`${airports.length} airports, ${Object.keys(countries).length} countries → ${OUT}`);
