"use client";

import { MasterData } from "@/components/masterdata/MasterData";
import { useT } from "@/i18n/useT";

export default function MasterDataPage() {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("md.title")}</h1>
        <p className="mt-1 text-sm text-fg-muted">{t("md.subtitle")}</p>
      </div>
      <MasterData />
    </div>
  );
}
