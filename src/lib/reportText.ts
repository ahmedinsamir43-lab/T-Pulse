import type { Tone } from "@/components/ui/Pill";
import type { Assessment, Recommendation } from "@/engine/report";
import type { DispositionDecision } from "@/engine/types";
import type { TKey } from "@/i18n";

export const ASSESSMENT_KEY: Record<Assessment, TKey> = {
  pending: "report.assessment.pending",
  compliant: "report.assessment.compliant",
  deviation: "report.assessment.deviation",
  excursion: "report.assessment.excursion",
};

export const ASSESSMENT_TONE: Record<Assessment, Tone> = {
  pending: "idle",
  compliant: "good",
  deviation: "warn",
  excursion: "bad",
};

export const RECOMMENDATION_KEY: Record<Recommendation, TKey> = {
  pending: "report.recommendation.pending",
  release: "report.recommendation.release",
  review: "report.recommendation.review",
  quarantine: "report.recommendation.quarantine",
};

export const DECISION_KEY: Record<DispositionDecision, TKey> = {
  released: "disposition.released",
  quarantined: "disposition.quarantined",
};

export const DECISION_TONE: Record<DispositionDecision, Tone> = {
  released: "good",
  quarantined: "bad",
};
