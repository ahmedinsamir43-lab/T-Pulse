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
    id: "study-hlx-vac-118",
    protocol: "HLX-VAC-118",
    title: {
      de: "Phase III: Immunogenität eines Dengue-Impfstoffs",
      en: "Phase III: immunogenicity of a dengue vaccine",
    },
    phase: "III",
    indication: { de: "Infektiologie", en: "Infectious diseases" },
    sponsorId: "org-helix",
    croId: "org-clinpath",
    originOrgIds: ["org-hcsp"],
    destOrgId: "org-lab-miami",
    material: "biosample",
    materialLabel: {
      de: "Biologische Proben (Serum), 2–8 °C",
      en: "Biological samples (serum), 2–8 °C",
    },
    packagingId: "pkg-2-8-48",
    loggerTypeId: "log-rt-cell",
    lane: { originAirportId: "gru", destAirportId: "mia" },
    bookingSystem: "IWRS",
    subjectBased: true,
  },
  {
    id: "study-apt-rsp-055",
    protocol: "APT-RSP-055",
    title: {
      de: "Phase II: Antikörper bei schwerem Asthma",
      en: "Phase II: antibody in severe asthma",
    },
    phase: "II",
    indication: { de: "Pneumologie", en: "Respiratory" },
    sponsorId: "org-aurora",
    croId: "org-meridian",
    originOrgIds: ["org-depot-sin"],
    destOrgId: "org-rpa",
    material: "IMP",
    materialLabel: {
      de: "Prüfpräparat (IMP), Fertigspritzen, 2–8 °C",
      en: "Investigational medicinal product (IMP), prefilled syringes, 2–8 °C",
    },
    packagingId: "pkg-2-8-72",
    loggerTypeId: "log-rt-cell",
    lane: { originAirportId: "sin", destAirportId: "syd" },
    bookingSystem: "SAP",
    subjectBased: false,
  },
  {
    id: "study-hlx-cgt-220",
    protocol: "HLX-CGT-220",
    title: {
      de: "Phase I/II: Antikörper-Wirkstoff-Konjugat bei soliden Tumoren",
      en: "Phase I/II: antibody-drug conjugate in solid tumours",
    },
    phase: "I/II",
    indication: { de: "Onkologie", en: "Oncology" },
    sponsorId: "org-helix",
    croId: "org-clinpath",
    originOrgIds: ["org-hq"],
    destOrgId: "org-utokyo",
    material: "IMP",
    materialLabel: {
      de: "Prüfpräparat (IMP), Durchstechflaschen, 2–8 °C",
      en: "Investigational medicinal product (IMP), vials, 2–8 °C",
    },
    packagingId: "pkg-2-8-48",
    loggerTypeId: "log-rt-cell",
    lane: { originAirportId: "fra-ccs", destAirportId: "nrt" },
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
  "org-hcsp": [
    { pseudonym: "BR-031-0218", name: "Rafael Monteiro" },
    { pseudonym: "BR-031-0224", name: "Camila Figueiredo" },
  ],
};
