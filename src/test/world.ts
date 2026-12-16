/**
 * Erweiterter Datenbestand für Tests: drei Studien eines weiteren Sponsors mit Trockeneis,
 * Re-Icing und Zwei-Flug-Ketten (Frankfurt → Singapur, Frankfurt → Princeton, Johannesburg →
 * Singapur). Der Demobestand der Anwendung ist bewusst klein; die Engine wird hier weiter an
 * den anspruchsvolleren Ketten geprüft.
 *
 * Einbinden in einer Testdatei:
 *   vi.mock("@/data/network", async (original) =>
 *     (await import("@/test/world")).extendNetwork(await original()));
 *   vi.mock("@/data/studies", async (original) =>
 *     (await import("@/test/world")).extendStudies(await original()));
 */
import type { NetworkNode, Organization, Study } from "@/engine/types";

const EXTRA_NODES: NetworkNode[] = [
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
    id: "site-cmjah",
    kind: "site",
    name: "Charlotte Maxeke Johannesburg Academic Hospital",
    city: "Johannesburg",
    country: "ZA",
    address: "17 Jubilee Road, Parktown, Johannesburg 2193",
    lat: -26.1748,
    lng: 28.0437,
    tz: "Africa/Johannesburg",
    capabilities: [],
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

const EXTRA_ORGS: Organization[] = [
  { id: "org-novarelis", kind: "sponsor", name: "Novarelis Pharma AG", country: "CH" },
  {
    id: "org-ukf",
    kind: "site",
    name: "Universitätsklinikum Frankfurt",
    country: "DE",
    nodeId: "site-ukf",
    externalCode: "DE-014",
  },
  {
    id: "org-cmjah",
    kind: "site",
    name: "Charlotte Maxeke Johannesburg Academic Hospital",
    country: "ZA",
    nodeId: "site-cmjah",
    externalCode: "ZA-007",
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

const EXTRA_STUDIES: Study[] = [
  {
    id: "study-nvr-imm-207",
    protocol: "NVR-IMM-207",
    title: {
      de: "Phase II: Biomarker-Substudie bei systemischem Lupus erythematodes",
      en: "Phase II: biomarker substudy in systemic lupus erythematosus",
    },
    phase: "II",
    indication: { de: "Immunologie", en: "Immunology" },
    sponsorId: "org-novarelis",
    croId: "org-meridian",
    originOrgIds: ["org-ukf", "org-charite"],
    destOrgId: "org-lab-singapore",
    material: "biosample",
    materialLabel: {
      de: "Biologische Proben (PBMC, tiefgefroren), −80 °C auf Trockeneis",
      en: "Biological samples (PBMC, frozen), −80 °C on dry ice",
    },
    packagingId: "pkg-dry-ice-120",
    loggerTypeId: "log-rt-cryo",
    lane: { originAirportId: "fra-lcc", destAirportId: "sin" },
    bookingSystem: "IWRS",
    subjectBased: true,
  },
  {
    id: "study-nvr-api-112",
    protocol: "NVR-API-112",
    title: {
      de: "Wirkstoff-Stabilitätsmuster für die klinische Herstellung",
      en: "Drug substance stability samples for clinical manufacturing",
    },
    phase: "CMC",
    indication: { de: "Wirkstoffversorgung", en: "Drug substance supply" },
    sponsorId: "org-novarelis",
    croId: "org-meridian",
    originOrgIds: ["org-hq"],
    destOrgId: "org-lab-princeton",
    material: "API",
    materialLabel: {
      de: "Wirkstoff (API), Stabilitätsmuster, 2–8 °C",
      en: "Drug substance (API), stability samples, 2–8 °C",
    },
    packagingId: "pkg-2-8-72",
    loggerTypeId: "log-rt-cell",
    lane: { originAirportId: "fra-ccs", destAirportId: "jfk" },
    bookingSystem: "SAP",
    subjectBased: false,
  },
  {
    id: "study-nvr-inf-409",
    protocol: "NVR-INF-409",
    title: {
      de: "Phase III: Immunantwort unter Tuberkulose-Kombinationstherapie",
      en: "Phase III: immune response under tuberculosis combination therapy",
    },
    phase: "III",
    indication: { de: "Infektiologie", en: "Infectious diseases" },
    sponsorId: "org-novarelis",
    croId: "org-meridian",
    originOrgIds: ["org-cmjah"],
    destOrgId: "org-lab-singapore",
    material: "biosample",
    materialLabel: {
      de: "Biologische Proben (PBMC, tiefgefroren), −80 °C auf Trockeneis",
      en: "Biological samples (PBMC, frozen), −80 °C on dry ice",
    },
    packagingId: "pkg-dry-ice-120",
    loggerTypeId: "log-rt-cryo",
    lane: { originAirportId: "jnb", destAirportId: "sin" },
    bookingSystem: "IWRS",
    subjectBased: true,
  },
];

const EXTRA_SUBJECTS: Record<string, { pseudonym: string; name: string }[]> = {
  "org-ukf": [
    { pseudonym: "DE-014-0031", name: "Henrik Baumgarten" },
    { pseudonym: "DE-014-0044", name: "Ines Castellani" },
  ],
  "org-cmjah": [
    { pseudonym: "ZA-007-0096", name: "Thandiwe Mokoena" },
    { pseudonym: "ZA-007-0103", name: "Pieter van Rensburg" },
  ],
};

type Network = typeof import("@/data/network");
type Studies = typeof import("@/data/studies");

export function extendNetwork(actual: Network): Network {
  const NODES = [...actual.NODES, ...EXTRA_NODES];
  const ORGANIZATIONS = [...actual.ORGANIZATIONS, ...EXTRA_ORGS];
  const nodeIndex = new Map(NODES.map((node) => [node.id, node]));
  const orgIndex = new Map(ORGANIZATIONS.map((org) => [org.id, org]));
  return {
    ...actual,
    NODES,
    ORGANIZATIONS,
    getNode: (id) => {
      const node = nodeIndex.get(id);
      if (!node) throw new Error(`Unbekannter Knoten: ${id}`);
      return node;
    },
    getOrg: (id) => {
      const org = orgIndex.get(id);
      if (!org) throw new Error(`Unbekannte Organisation: ${id}`);
      return org;
    },
    findOrg: (id) => orgIndex.get(id),
    orgNode: (orgId) => {
      const nodeId = orgIndex.get(orgId)?.nodeId;
      return nodeId ? nodeIndex.get(nodeId) : undefined;
    },
    SITES: ORGANIZATIONS.filter((org) => org.kind === "site"),
    SPONSORS: ORGANIZATIONS.filter((org) => org.kind === "sponsor"),
  };
}

export function extendStudies(actual: Studies): Studies {
  const STUDIES = [...actual.STUDIES, ...EXTRA_STUDIES];
  const index = new Map(STUDIES.map((study) => [study.id, study]));
  return {
    ...actual,
    STUDIES,
    getStudy: (id) => {
      const study = index.get(id);
      if (!study) throw new Error(`Unbekannte Studie: ${id}`);
      return study;
    },
    findStudyByProtocol: (protocol) => STUDIES.find((study) => study.protocol === protocol),
    DEMO_SUBJECTS: { ...actual.DEMO_SUBJECTS, ...EXTRA_SUBJECTS },
  };
}
