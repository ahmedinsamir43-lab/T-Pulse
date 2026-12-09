/**
 * Netzwerk: Standorte und Organisationen.
 *
 * Reale Adressen dienen der Verortung auf der Karte. Sponsoren, CROs und Labore sind
 * erfunden; Geschäftsbeziehungen zwischen den genannten Einrichtungen sind Demodaten.
 * Koordinaten: OpenStreetMap (Nominatim), Abruf 2026-12-09.
 */
import type { NetworkNode, Organization } from "@/engine/types";

export const HQ_NODE_ID = "tsafe-hq";

export const NODES: NetworkNode[] = [
  {
    id: HQ_NODE_ID,
    kind: "hq",
    name: "TSafe Logistics GmbH",
    city: "Schwalbach am Taunus",
    country: "DE",
    address: "Am Kronberger Hang 3, 65824 Schwalbach am Taunus",
    lat: 50.1591608,
    lng: 8.5363859,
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
    id: "site-ukf",
    kind: "site",
    name: "Universitätsklinikum Frankfurt",
    city: "Frankfurt am Main",
    country: "DE",
    address: "Theodor-Stern-Kai 7, 60590 Frankfurt am Main",
    lat: 50.094,
    lng: 8.661,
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
  {
    id: "lab-princeton",
    kind: "lab",
    name: "Carnegie Analytical Laboratories",
    city: "Princeton, NJ",
    country: "US",
    address: "Princeton, NJ 08540",
    lat: 40.344,
    lng: -74.6514,
    tz: "America/New_York",
    capabilities: [],
    receiving: { open: "07:00", close: "19:00" },
  },
  {
    id: "lab-singapore",
    kind: "lab",
    name: "Lion City BioLab",
    city: "Singapore",
    country: "SG",
    address: "Biopolis, Singapore 138667",
    lat: 1.3036,
    lng: 103.7917,
    tz: "Asia/Singapore",
    capabilities: [],
    receiving: { open: "07:00", close: "19:00" },
  },
];

export const ORGANIZATIONS: Organization[] = [
  {
    id: "org-tsafe",
    kind: "logistics",
    name: "TSafe Logistics GmbH",
    country: "DE",
    nodeId: HQ_NODE_ID,
    externalCode: "DE-DEPOT-01",
  },
  { id: "org-helix", kind: "sponsor", name: "Helix Biotherapeutics Inc.", country: "US" },
  { id: "org-novarelis", kind: "sponsor", name: "Novarelis Pharma AG", country: "CH" },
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
    id: "org-ukf",
    kind: "site",
    name: "Universitätsklinikum Frankfurt",
    country: "DE",
    nodeId: "site-ukf",
    externalCode: "DE-014",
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
    id: "org-lab-princeton",
    kind: "lab",
    name: "Carnegie Analytical Laboratories",
    country: "US",
    nodeId: "lab-princeton",
    externalCode: "US-AL-03",
  },
  {
    id: "org-lab-singapore",
    kind: "lab",
    name: "Lion City BioLab",
    country: "SG",
    nodeId: "lab-singapore",
    externalCode: "SG-CL-02",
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
