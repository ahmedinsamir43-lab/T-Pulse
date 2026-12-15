"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { INPUT_CLASS } from "@/components/ui/Field";
import { clampTarget, TARGET_MARGIN_RANGE } from "@/engine/costing";
import { useT } from "@/i18n/useT";
import { useApp } from "@/store";

/**
 * Ziel-Deckungsbeitrag der Leitstelle. Der Wert gilt für alle Auswertungen; übernommen wird
 * er ausdrücklich, damit im Audit Trail genau ein Eintrag je Änderung steht.
 */
export function TargetControl() {
  const { t } = useT();
  const target = useApp((state) => state.targetMarginPct);
  const setTarget = useApp((state) => state.setTargetMargin);
  // null: Feld zeigt den gespeicherten Wert
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? String(target);
  const parsed = Number(value);
  const valid = value.trim() !== "" && Number.isFinite(parsed) && clampTarget(parsed) === parsed;
  const apply = () => {
    if (valid && parsed !== target) setTarget(parsed);
    setDraft(null);
  };

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <label htmlFor="target-margin" className="text-xs font-medium text-fg-muted">
        {t("costing.target.label")}
      </label>
      <div className="flex items-center gap-2">
        <span className="relative block w-24">
          <input
            id="target-margin"
            type="number"
            inputMode="numeric"
            min={TARGET_MARGIN_RANGE.min}
            max={TARGET_MARGIN_RANGE.max}
            step={1}
            value={value}
            aria-invalid={!valid}
            aria-describedby="target-margin-hint"
            onChange={(event) => setDraft(event.target.value)}
            className={`${INPUT_CLASS} pr-8 text-right font-mono`}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-fg-subtle"
          >
            %
          </span>
        </span>
        <Button
          type="submit"
          variant="primary"
          icon={<Check className="h-4 w-4" aria-hidden />}
          disabled={!valid || parsed === target}
        >
          {t("costing.target.apply")}
        </Button>
      </div>
      <p
        id="target-margin-hint"
        className={`text-xs ${valid ? "text-fg-subtle" : "text-bad-text"}`}
      >
        {t("costing.target.hint", TARGET_MARGIN_RANGE)}
      </p>
    </form>
  );
}
