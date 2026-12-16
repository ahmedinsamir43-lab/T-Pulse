/**
 * Netzwerk: Standorte und Organisationen.
 *
 * Reale Adressen dienen der Verortung auf der Karte. Sponsoren, CROs und Labore sind
 * erfunden; Geschäftsbeziehungen zwischen den genannten Einrichtungen sind Demodaten. Die
 * Zentrale in Frankfurt am Main (Osthafen) ist ein angenommener Standort ohne Bezug zu einem
 * realen Unternehmen.
 * Koordinaten der europäischen und nordamerikanischen Standorte: OpenStreetMap (Nominatim),
 * Abruf 2026-12-09. Die Standorte in Südamerika, Afrika, Asien und Australien sind auf wenige
 * hundert Meter genäherte Lagen und dienen nur der Darstellung.
 */
import type { NetworkNode, Organization } from "@/engine/types";

export const HQ_NODE_ID = "hq-frankfurt";

export const NODES: NetworkNode[] = [
  {
    id: HQ_NODE_ID,
    kind: "hq",
    name: "Zentrale Frankfurt",
    city: "Frankfurt am Main",
    country: "DE",
    address: "Osthafen, 60314 Frankfurt am Main",
    lat: 50.10976,
    lng: 8.72277,
    tz: "Europe/Berlin",
    capabilities: ["control_tower", "conditioning", "gdp_depot"],
  },
  {
    id: "site-charite",
    kind: "site",
    name: "Charité – Universitätsmedizin Berlin",
    city: "Berlin",
    country: "DE",
    address: "Augustenburger Platz 1, 13353 Berlin",
    lat: 52.542,
    lng: 13.344,
    tz: "Europe/Berlin",
    capabilities: [],
  },
  {
    id: "ber",
    kind: "airport",
    name: "Flughafen Berlin Brandenburg · Cargo Center",
    city: "Schönefeld",
    country: "DE",
    iata: "BER",
    lat: 52.365,
    lng: 13.51,
    tz: "Europe/Berlin",
    capabilities: ["customs"],
    handling: { exportMin: 150, importMin: 180 },
  },
  {
    id: "fra-ccs",
    kind: "airport",
    name: "Flughafen Frankfurt · CargoCity Süd",
    city: "Frankfurt am Main",
    country: "DE",
    iata: "FRA",
    address: "CargoCity Süd, 60549 Frankfurt am Main",
    lat: 50.0272206,
    lng: 8.5631083,
    tz: "Europe/Berlin",
    capabilities: ["customs", "pharma_hub", "reicing"],
    handling: { exportMin: 120, importMin: 150, transferMin: 150, reicingMin: 90 },
  },
  {
    id: "fra-lcc",
    kind: "airport",
    name: "Flughafen Frankfurt · CargoCity Nord (Tor 26)",
    city: "Frankfurt am Main",
    country: "DE",
    iata: "FRA",
    address: "Airportring, Tor 26, 60549 Frankfurt am Main",
    lat: 50.040035,
    lng: 8.5328613,
    tz: "Europe/Berlin",
    capabilities: ["customs", "pharma_hub", "reicing"],
    handling: { exportMin: 120, importMin: 150, reicingMin: 90 },
  },
  {
    id: "bos",
    kind: "airport",
    name: "Boston Logan International · Cargo",
    city: "Boston, MA",
    country: "US",
    iata: "BOS",
    lat: 42.3656,
    lng: -71.0096,
    tz: "America/New_York",
    capabilities: ["customs", "reicing"],
    handling: { exportMin: 150, importMin: 210, reicingMin: 120 },
  },
  {
    id: "jfk",
    kind: "airport",
    name: "New York John F. Kennedy · Cargo",
    city: "New York, NY",
    country: "US",
    iata: "JFK",
    lat: 40.6413,
    lng: -73.7781,
    tz: "America/New_York",
    capabilities: ["customs", "pharma_hub", "reicing"],
    handling: { exportMin: 150, importMin: 240, transferMin: 180, reicingMin: 120 },
  },
  {
    id: "dxb",
    kind: "airport",
    name: "Dubai International · Cargo Village",
    city: "Dubai",
    country: "AE",
    iata: "DXB",
    lat: 25.2532,
    lng: 55.3657,
    tz: "Asia/Dubai",
    capabilities: ["customs", "pharma_hub", "reicing"],
    handling: { exportMin: 120, importMin: 150, transferMin: 150, reicingMin: 90 },
  },
  {
    id: "sin",
    kind: "airport",
    name: "Singapore Changi · Airfreight Centre",
    city: "Singapore",
    country: "SG",
    iata: "SIN",
    lat: 1.3644,
    lng: 103.9915,
    tz: "Asia/Singapore",
    capabilities: ["customs", "pharma_hub", "reicing"],
    handling: { exportMin: 120, importMin: 180, reicingMin: 90 },
  },
  {
    id: "lab-boston",
    kind: "lab",
    name: "NorthBridge Central Laboratory",
    city: "Cambridge, MA",
    country: "US",
    address: "Kendall Square, Cambridge, MA 02142",
    lat: 42.3629,
    lng: -71.0868,
    tz: "America/New_York",
    capabilities: [],
    receiving: { open: "07:00", close: "19:00" },
  },
  // --- Südamerika → Nordamerika --------------------------------------------------------------
  {
    id: "site-hcsp",
    kind: "site",
    name: "Hospital das Clínicas da FMUSP",
    city: "São Paulo",
    country: "BR",
    address: "Av. Dr. Enéas Carvalho de Aguiar 255, São Paulo",
    lat: -23.5574,
    lng: -46.6699,
    tz: "America/Sao_Paulo",
    capabilities: [],
  },
  {
    id: "gru",
    kind: "airport",
    name: "São Paulo Guarulhos · Terminal de Cargas",
    city: "Guarulhos",
    country: "BR",
    iata: "GRU",
    lat: -23.4281,
    lng: -46.479,
    tz: "America/Sao_Paulo",
    capabilities: ["customs", "reicing"],
    handling: { exportMin: 180, importMin: 240, reicingMin: 120 },
  },
  {
    id: "bog",
    kind: "airport",
    name: "Bogotá El Dorado · Terminal de Carga",
    city: "Bogotá",
    country: "CO",
    iata: "BOG",
    lat: 4.6975,
    lng: -74.142,
    tz: "America/Bogota",
    capabilities: ["customs", "pharma_hub", "reicing"],
    handling: { exportMin: 150, importMin: 210, transferMin: 180, reicingMin: 120 },
  },
  {
    id: "mia",
    kind: "airport",
    name: "Miami International · Cargo",
    city: "Miami, FL",
    country: "US",
    iata: "MIA",
    lat: 25.7953,
    lng: -80.309,
    tz: "America/New_York",
    capabilities: ["customs", "pharma_hub", "reicing"],
    handling: { exportMin: 150, importMin: 210, transferMin: 180, reicingMin: 120 },
  },
  {
    id: "lab-miami",
    kind: "lab",
    name: "Biscayne Reference Laboratory",
    city: "Miami, FL",
    country: "US",
    address: "Health District, Miami, FL 33136",
    lat: 25.7895,
    lng: -80.2117,
    tz: "America/New_York",
    capabilities: [],
    receiving: { open: "07:00", close: "19:00" },
  },
  // --- Afrika → Asien ------------------------------------------------------------------------
  {
    id: "jnb",
    kind: "airport",
    name: "Johannesburg O. R. Tambo · Cargo",
    city: "Kempton Park",
    country: "ZA",
    iata: "JNB",
    lat: -26.129,
    lng: 28.226,
    tz: "Africa/Johannesburg",
    capabilities: ["customs", "reicing"],
    handling: { exportMin: 180, importMin: 210, reicingMin: 120 },
  },
  // --- Asien → Australien --------------------------------------------------------------------
  {
    id: "depot-sin",
    kind: "depot",
    name: "Straits Clinical Supply Depot",
    city: "Singapore",
    country: "SG",
    address: "Changi South, Singapore 486000",
    lat: 1.3335,
    lng: 103.962,
    tz: "Asia/Singapore",
    capabilities: ["conditioning", "gdp_depot"],
  },
  {
    id: "syd",
    kind: "airport",
    name: "Sydney Kingsford Smith · Freight",
    city: "Mascot, NSW",
    country: "AU",
    iata: "SYD",
    lat: -33.932,
    lng: 151.178,
    tz: "Australia/Sydney",
    capabilities: ["customs", "reicing"],
    handling: { exportMin: 150, importMin: 240, reicingMin: 120 },
  },
  {
    id: "site-rpa",
    kind: "site",
    name: "Royal Prince Alfred Hospital",
    city: "Sydney, NSW",
    country: "AU",
    address: "Missenden Road, Camperdown NSW 2050",
    lat: -33.8893,
    lng: 151.183,
    tz: "Australia/Sydney",
    capabilities: [],
    receiving: { open: "07:00", close: "18:00" },
  },
  // --- Europa → Ostasien ---------------------------------------------------------------------
  {
    id: "nrt",
    kind: "airport",
    name: "Tokyo Narita · Cargo Terminal",
    city: "Narita",
    country: "JP",
    iata: "NRT",
    lat: 35.7767,
    lng: 140.386,
    tz: "Asia/Tokyo",
    capabilities: ["customs", "reicing"],
    handling: { exportMin: 150, importMin: 180, reicingMin: 90 },
  },
  {
    id: "site-utokyo",
    kind: "site",
    name: "The University of Tokyo Hospital",
    city: "Tokyo",
    country: "JP",
    address: "7-3-1 Hongo, Bunkyo-ku, Tokyo 113-8655",
    lat: 35.7126,
    lng: 139.765,
    tz: "Asia/Tokyo",
    capabilities: [],
    receiving: { open: "08:00", close: "18:00" },
  },
];

export const ORGANIZATIONS: Organization[] = [
  {
    id: "org-hq",
    kind: "logistics",
    name: "Zentrale Frankfurt",
    country: "DE",
    nodeId: HQ_NODE_ID,
    externalCode: "DE-DEPOT-01",
  },
  { id: "org-helix", kind: "sponsor", name: "Helix Biotherapeutics Inc.", country: "US" },
  { id: "org-aurora", kind: "sponsor", name: "Aurora Pacific Therapeutics Pty Ltd", country: "AU" },
  { id: "org-clinpath", kind: "cro", name: "ClinPath Research GmbH", country: "DE" },
  { id: "org-meridian", kind: "cro", name: "Meridian Clinical Ltd.", country: "GB" },
  {
    id: "org-charite",
    kind: "site",
    name: "Charité – Universitätsmedizin Berlin",
    country: "DE",
    nodeId: "site-charite",
    externalCode: "DE-001",
  },
  {
    id: "org-lab-boston",
    kind: "lab",
    name: "NorthBridge Central Laboratory",
    country: "US",
    nodeId: "lab-boston",
    externalCode: "US-CL-01",
  },
  {
    id: "org-hcsp",
    kind: "site",
    name: "Hospital das Clínicas da FMUSP",
    country: "BR",
    nodeId: "site-hcsp",
    externalCode: "BR-031",
  },
  {
    id: "org-rpa",
    kind: "site",
    name: "Royal Prince Alfred Hospital",
    country: "AU",
    nodeId: "site-rpa",
    externalCode: "AU-005",
  },
  {
    id: "org-utokyo",
    kind: "site",
    name: "The University of Tokyo Hospital",
    country: "JP",
    nodeId: "site-utokyo",
    externalCode: "JP-012",
  },
  {
    id: "org-depot-sin",
    kind: "logistics",
    name: "Straits Clinical Supply Depot Pte. Ltd.",
    country: "SG",
    nodeId: "depot-sin",
    externalCode: "SG-DEPOT-02",
  },
  {
    id: "org-lab-miami",
    kind: "lab",
    name: "Biscayne Reference Laboratory",
    country: "US",
    nodeId: "lab-miami",
    externalCode: "US-CL-04",
  },
];

const nodeIndex = new Map(NODES.map((node) => [node.id, node]));
const orgIndex = new Map(ORGANIZATIONS.map((org) => [org.id, org]));

export function getNode(id: string): NetworkNode {
  const node = nodeIndex.get(id);
  if (!node) throw new Error(`Unbekannter Knoten: ${id}`);
  return node;
}

export function getOrg(id: string): Organization {
  const org = orgIndex.get(id);
  if (!org) throw new Error(`Unbekannte Organisation: ${id}`);
  return org;
}

export function findOrg(id: string): Organization | undefined {
  return orgIndex.get(id);
}

/** Standort einer Organisation; Organisationen ohne Standort (Sponsor, CRO) liefern undefined. */
export function orgNode(orgId: string): NetworkNode | undefined {
  const nodeId = orgIndex.get(orgId)?.nodeId;
  return nodeId ? nodeIndex.get(nodeId) : undefined;
}

export const SITES = ORGANIZATIONS.filter((org) => org.kind === "site");
export const SPONSORS = ORGANIZATIONS.filter((org) => org.kind === "sponsor");
