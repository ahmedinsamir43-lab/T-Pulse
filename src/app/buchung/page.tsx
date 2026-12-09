"use client";

import { BookingForm } from "@/components/booking/BookingForm";
import { useT } from "@/i18n/useT";

export default function BookingPage() {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("booking.title")}</h1>
        <p className="mt-1 text-sm text-fg-muted">{t("booking.subtitle")}</p>
      </div>
      <BookingForm />
    </div>
  );
}
