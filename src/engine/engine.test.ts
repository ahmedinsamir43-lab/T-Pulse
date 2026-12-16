import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { HQ_ROUTES } from "@/data/hqRoutes";
import { LOGGER_DEVICES } from "@/data/equipment";
import { getNode, HQ_NODE_ID } from "@/data/network";
import { DEMO_SUBJECTS } from "@/data/studies";
import { de } from "@/i18n/de";
import { en } from "@/i18n/en";

import { appendAudit, verifyChain } from "./audit";
import {
  BookingRejected,
  createShipment,
  nextFreeDevice,
  prefill,
  validateBooking,
  type BookingInput,
} from "./booking";
import { greatCircle, haversineKm, pathKm } from "./geo";
import { can, projectShipment, visibleAudit, visibleShipments, visibleStudies } from "./rbac";
import { sha256Hex } from "./sha256";
import type { AuditEntry, Session, Shipment } from "./types";

vi.mock("@/data/network", async (original) =>
  (await import("@/test/world")).extendNetwork(await original()),
);
vi.mock("@/data/studies", async (original) =>
  (await import("@/test/world")).extendStudies(await original()),
);

const NOW = new Date("2026-12-09T10:00:00Z");
const READY = "2026-12-09T14:00:00.000Z";

const charite: BookingInput = {
  studyId: "study-hlx-onc-301",
  originOrgId: "org-charite",
  readyAt: READY,
  kitNumbers: ["KIT-301-04101"],
  subject: DEMO_SUBJECTS["org-charite"]![0],
  source: "manual",
};
const depot: BookingInput = {
  studyId: "study-nvr-api-112",
  originOrgId: "org-hq",
  readyAt: READY,
  kitNumbers: ["LOT-1"],
  source: "api_sap",
};

function book(inputs: BookingInput[]): Shipment[] {
  const shipments: Shipment[] = [];
  for (const input of inputs) shipments.push(createShipment(input, shipments, NOW, "site"));
  return shipments;
}

const session = (role: Session["role"], over: Partial<Session> = {}): Session => ({
  role,
  siteOrgId: "org-charite",
  sponsorOrgId: "org-helix",
  ...over,
});

describe("sha256", () => {
  it("stimmt mit node:crypto überein", () => {
    const samples = [
      "",
      "abc",
      "ColdChain Control – Kühlkette",
      "x".repeat(55),
      "x".repeat(56),
      "x".repeat(1000),
    ];
    for (const sample of samples) {
      expect(sha256Hex(sample)).toBe(createHash("sha256").update(sample, "utf8").digest("hex"));
    }
  });
});

describe("audit trail", () => {
  const build = (): AuditEntry[] => {
    let log: AuditEntry[] = [];
    for (let i = 0; i < 5; i++) {
      log = appendAudit(log, {
        at: new Date(NOW.getTime() + i * 1000).toISOString(),
        actorRole: "control",
        actor: "Leitstelle",
        action: "shipment.book",
        entityType: "shipment",
        entityId: `CC-${i}`,
        reason: "Test",
        details: { b: i, a: "x" },
      });
    }
    return log;
  };

  it("verkettet Einträge und besteht die Prüfung", () => {
    const log = build();
    expect(log.map((entry) => entry.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(log[1]!.prevHash).toBe(log[0]!.hash);
    expect(verifyChain(log)).toEqual({ ok: true, checked: 5 });
  });

  it("erkennt geänderte, entfernte und umsortierte Einträge", () => {
    const log = build();
    const changed = log.map((entry) => (entry.seq === 3 ? { ...entry, reason: "anders" } : entry));
    expect(verifyChain(changed)).toMatchObject({ ok: false, brokenAtSeq: 3, problem: "hash" });
    const detail = log.map((entry) =>
      entry.seq === 2 ? { ...entry, details: { ...entry.details, b: 99 } } : entry,
    );
    expect(verifyChain(detail)).toMatchObject({ ok: false, brokenAtSeq: 2 });
    expect(verifyChain(log.filter((entry) => entry.seq !== 2))).toMatchObject({
      ok: false,
      problem: "sequence",
    });
  });

  it("verlangt eine Begründung und lässt die Eingabeliste unverändert", () => {
    const log = build();
    expect(() =>
      appendAudit(log, {
        at: NOW.toISOString(),
        actorRole: "site",
        actor: "x",
        action: "shipment.cancel",
        entityType: "shipment",
        entityId: "CC-1",
        reason: "  ",
      }),
    ).toThrow();
    expect(log).toHaveLength(5);
  });
});

describe("booking", () => {
  it("belegt aus den Stammdaten der Studie vor", () => {
    const info = prefill("study-hlx-onc-301", "org-charite", []);
    expect(info.originAirport.iata).toBe("BER");
    expect(info.destAirport.iata).toBe("BOS");
    expect(info.packaging.holdTimeH).toBe(48);
    expect(info.destination.name).toContain("NorthBridge");
    expect(info.device?.typeId).toBe("log-rt-cell");
  });

  it("legt Sendungen mit fortlaufender Nummer und eigenem Logger an", () => {
    const shipments = book([charite, depot, charite]);
    expect(shipments.map((s) => s.id)).toEqual(["CC-2026-00001", "CC-2026-00002", "CC-2026-00003"]);
    expect(new Set(shipments.map((s) => s.loggerDeviceId)).size).toBe(3);
    expect(shipments[0]).toMatchObject({ minC: 2, maxC: 8, holdTimeH: 48, status: "booked" });
    expect(shipments[1]!.subject).toBeUndefined();
  });

  it("weist ungültige Buchungen ab", () => {
    expect(validateBooking({ ...charite, originOrgId: "org-ukf" }, [], NOW)).toContain(
      "origin_not_in_study",
    );
    expect(validateBooking({ ...charite, subject: undefined }, [], NOW)).toContain(
      "subject_required",
    );
    expect(validateBooking({ ...charite, kitNumbers: [" "] }, [], NOW)).toContain("kits_required");
    expect(validateBooking({ ...charite, readyAt: "2026-12-09T08:00:00Z" }, [], NOW)).toContain(
      "ready_in_past",
    );
    expect(() => createShipment({ ...charite, kitNumbers: [] }, [], NOW, "site")).toThrow(
      BookingRejected,
    );
  });

  it("meldet einen erschöpften Gerätepool und gibt stornierte Geräte frei", () => {
    const cryo = LOGGER_DEVICES.filter((device) => device.typeId === "log-rt-cryo").length;
    const input: BookingInput = {
      studyId: "study-nvr-imm-207",
      originOrgId: "org-ukf",
      readyAt: READY,
      kitNumbers: ["K"],
      subject: { pseudonym: "DE-014-0031" },
      source: "manual",
    };
    const shipments = book(Array.from({ length: cryo }, () => input));
    expect(nextFreeDevice("log-rt-cryo", shipments)).toBeUndefined();
    expect(validateBooking(input, shipments, NOW)).toContain("no_logger_available");
    const released = shipments.map((s, i) =>
      i === 0 ? { ...s, status: "cancelled" as const } : s,
    );
    expect(nextFreeDevice("log-rt-cryo", released)?.id).toBe(shipments[0]!.loggerDeviceId);
  });
});

describe("rbac", () => {
  const shipments = book([charite, depot]);

  it("zeigt den Patientennamen nur dem eigenen Studienzentrum", () => {
    const own = projectShipment(session("site"), shipments[0]!);
    expect(own?.subject?.name).toBe("Martha Lindqvist");
    for (const other of [session("sponsor"), session("control")]) {
      const view = projectShipment(other, shipments[0]!);
      expect(view?.subject).toEqual({ pseudonym: "DE-001-0142" });
      expect(JSON.stringify(view)).not.toContain("Lindqvist");
    }
    expect(
      projectShipment(session("site", { siteOrgId: "org-ukf" }), shipments[0]!),
    ).toBeUndefined();
  });

  it("begrenzt Sendungen und Studien je Rolle", () => {
    expect(visibleShipments(session("control"), shipments)).toHaveLength(2);
    expect(visibleShipments(session("site"), shipments).map((s) => s.id)).toEqual([
      "CC-2026-00001",
    ]);
    expect(visibleShipments(session("sponsor"), shipments).map((s) => s.id)).toEqual([
      "CC-2026-00001",
    ]);
    expect(
      visibleShipments(session("sponsor", { sponsorOrgId: "org-novarelis" }), shipments).map(
        (s) => s.id,
      ),
    ).toEqual(["CC-2026-00002"]);
    expect(visibleStudies(session("site")).map((s) => s.protocol)).toEqual([
      "HLX-ONC-301",
      "NVR-IMM-207",
    ]);
  });

  it("gibt nur der Leitstelle Storno und den vollen Audit Trail", () => {
    expect(can("control", "shipment.cancel")).toBe(true);
    expect(can("site", "shipment.cancel")).toBe(false);
    expect(can("sponsor", "shipment.book")).toBe(true);
    expect(can("sponsor", "disruption.report")).toBe(false);
    expect(can("sponsor", "cost.view")).toBe(false);
    expect(can("site", "price.view")).toBe(true);
    expect(can("control", "cost.view")).toBe(true);
    let log: AuditEntry[] = [];
    for (const [entityType, entityId] of [
      ["shipment", "CC-2026-00001"],
      ["shipment", "CC-2026-00002"],
      ["session", "demo-session"],
    ] as const) {
      log = appendAudit(log, {
        at: NOW.toISOString(),
        actorRole: "system",
        actor: "x",
        action: "shipment.book",
        entityType,
        entityId,
        reason: "Test",
      });
    }
    expect(visibleAudit(session("control"), log, shipments)).toHaveLength(3);
    expect(visibleAudit(session("site"), log, shipments).map((e) => e.entityId)).toEqual([
      "CC-2026-00001",
    ]);
  });
});

describe("geo und Routendaten", () => {
  it("rechnet Großkreisdistanzen", () => {
    const ber = getNode("ber");
    const bos = getNode("bos");
    expect(haversineKm(ber.lat, ber.lng, bos.lat, bos.lng)).toBeGreaterThan(6000);
    expect(haversineKm(ber.lat, ber.lng, bos.lat, bos.lng)).toBeLessThan(6200);
    const arc = greatCircle([ber.lat, ber.lng], [bos.lat, bos.lng], 32);
    expect(arc).toHaveLength(33);
    expect(Math.max(...arc.map((p) => p[0]))).toBeGreaterThan(ber.lat);
  });

  it("enthält plausible Routen von der Zentrale zum Flughafen Frankfurt", () => {
    const hq = getNode(HQ_NODE_ID);
    expect(HQ_ROUTES).toHaveLength(4);
    for (const route of HQ_ROUTES) {
      const target = getNode(route.toNodeId);
      const first = route.path[0]!;
      const last = route.path[route.path.length - 1]!;
      expect(haversineKm(first[0], first[1], hq.lat, hq.lng)).toBeLessThan(0.3);
      expect(haversineKm(last[0], last[1], target.lat, target.lng)).toBeLessThan(0.5);
      // Die vereinfachte Geometrie weicht höchstens 3 % von der OSRM-Strecke ab
      expect(Math.abs(pathKm(route.path) - route.distanceKm) / route.distanceKm).toBeLessThan(0.03);
    }
  });
});

describe("i18n", () => {
  it("führt in beiden Sprachen dieselben Schlüssel und Platzhalter", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
    const vars = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(de) as (keyof typeof de)[]) {
      expect(vars(en[key]), key).toEqual(vars(de[key]));
    }
  });
});
