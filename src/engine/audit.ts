/**
 * Audit Trail: nur anfügbar, jeder Eintrag enthält den Hash seines Vorgängers
 * (angelehnt an FDA 21 CFR Part 11, § 11.10(e): zeitgestempelte, nachvollziehbare
 * Aufzeichnung von Aktionen). Die Verkettung macht nachträgliche Änderungen erkennbar;
 * sie ersetzt keine serverseitige, zugriffsgeschützte Speicherung.
 *
 * Herkunft: Struktur nach AuditEntry in route-optimizer (backend/app/tms/domain.py),
 * erweitert um Begründung und Hash-Kette.
 */
import { sha256Hex } from "./sha256";
import type { AuditAction, AuditDetails, AuditEntry, Iso, Role } from "./types";

export const GENESIS_HASH = "0".repeat(64);

export interface AuditInput {
  at: Iso;
  actorRole: Role | "system";
  actor: string;
  action: AuditAction;
  entityType: AuditEntry["entityType"];
  entityId: string;
  reason: string;
  details?: AuditDetails;
}

/** Kanonische Darstellung: feste Feldreihenfolge, Details nach Schlüssel sortiert. */
export function canonical(entry: Omit<AuditEntry, "hash">): string {
  const details = Object.keys(entry.details)
    .sort()
    .map((key) => [key, entry.details[key]]);
  return JSON.stringify([
    entry.seq,
    entry.at,
    entry.actorRole,
    entry.actor,
    entry.action,
    entry.entityType,
    entry.entityId,
    entry.reason,
    details,
    entry.prevHash,
  ]);
}

/** Liefert eine neue Liste; die übergebene bleibt unverändert. */
export function appendAudit(log: readonly AuditEntry[], input: AuditInput): AuditEntry[] {
  const reason = input.reason.trim();
  if (!reason) throw new Error("Audit-Eintrag ohne Begründung");
  const last = log[log.length - 1];
  const base: Omit<AuditEntry, "hash"> = {
    seq: last ? last.seq + 1 : 1,
    at: input.at,
    actorRole: input.actorRole,
    actor: input.actor,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    reason,
    details: input.details ?? {},
    prevHash: last ? last.hash : GENESIS_HASH,
  };
  return [...log, { ...base, hash: sha256Hex(canonical(base)) }];
}

export interface ChainCheck {
  ok: boolean;
  checked: number;
  /** Laufende Nummer des ersten fehlerhaften Eintrags */
  brokenAtSeq?: number;
  problem?: "hash" | "link" | "sequence";
}

export function verifyChain(log: readonly AuditEntry[]): ChainCheck {
  let prevHash = GENESIS_HASH;
  let prevSeq = 0;
  for (const entry of log) {
    if (entry.seq !== prevSeq + 1) {
      return { ok: false, checked: prevSeq, brokenAtSeq: entry.seq, problem: "sequence" };
    }
    if (entry.prevHash !== prevHash) {
      return { ok: false, checked: prevSeq, brokenAtSeq: entry.seq, problem: "link" };
    }
    const { hash, ...base } = entry;
    if (sha256Hex(canonical(base)) !== hash) {
      return { ok: false, checked: prevSeq, brokenAtSeq: entry.seq, problem: "hash" };
    }
    prevHash = hash;
    prevSeq = entry.seq;
  }
  return { ok: true, checked: log.length };
}
