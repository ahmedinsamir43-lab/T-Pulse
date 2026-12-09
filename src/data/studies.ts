/**
 * Klinische Studien (Demodaten). Prüfplannummern, Sponsoren und Indikationen sind erfunden.
 */
import type { Study } from "@/engine/types";

export const STUDIES: Study[] = [
  {
    id: "study-hlx-onc-301",
    protocol: "HLX-ONC-301",
    title: {
      de: "Phase III: Zelltherapie bei rezidiviertem B-Zell-Lymphom",
      en: "Phase III: cell therapy in relapsed B-cell lymphoma",
    },
    phase: "III",
    indication: { de: "Onkologie", en: "Oncology" },
    sponsorId: "org-helix",
    croId: "org-clinpath",
    originOrgIds: ["org-charite"],
    destOrgId: "org-lab-boston",
    material: "biosample",
    materialLabel: {
      de: "Biologische Proben (Serum, Plasma), 2–8 °C",
      en: "Biological samples (serum, plasma), 2–8 °C",
    },
    packagingId: "pkg-2-8-48",
    loggerTypeId: "log-rt-cell",
    lane: { originAirportId: "ber", destAirportId: "bos", altDestAirportIds: ["jfk"] },
    bookingSystem: "IWRS",
    subjectBased: true,
  },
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
    originOrgIds: ["org-tsafe"],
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
];

const index = new Map(STUDIES.map((study) => [study.id, study]));

export function getStudy(id: string): Study {
  const study = index.get(id);
  if (!study) throw new Error(`Unbekannte Studie: ${id}`);
  return study;
}

export function findStudyByProtocol(protocol: string): Study | undefined {
  return STUDIES.find((study) => study.protocol === protocol);
}

/** Fiktive Patienten je Zentrum für die Buchungsmaske (Pseudonym aus dem IWRS, Klartext nur lokal). */
export const DEMO_SUBJECTS: Record<string, { pseudonym: string; name: string }[]> = {
  "org-charite": [
    { pseudonym: "DE-001-0142", name: "Martha Lindqvist" },
    { pseudonym: "DE-001-0157", name: "Jonas Wetterau" },
    { pseudonym: "DE-001-0163", name: "Selin Aydoğan" },
  ],
  "org-ukf": [
    { pseudonym: "DE-014-0031", name: "Henrik Baumgarten" },
    { pseudonym: "DE-014-0044", name: "Ines Castellani" },
  ],
};
