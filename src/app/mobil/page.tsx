"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { useMyBookings } from "@/components/mobile/myBookings";
import { Button } from "@/components/ui/Button";
import { normalizeBookingNumber } from "@/engine/tracking";
import { useT } from "@/i18n/useT";
import { formatMoney } from "@/lib/format";

/** Startseite der Handy-App: Buchungsnummer eingeben, darunter die Buchungen dieses Geräts. */
export default function TrackEntryPage() {
  const { t, lang } = useT();
  const router = useRouter();
  const bookings = useMyBookings((state) => state.bookings);
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const bookingNumber = normalizeBookingNumber(value);
    if (!bookingNumber) {
      setInvalid(true);
      return;
    }
    router.push(`/mobil/tour/${bookingNumber}`);
  };

  return (
    <div className="flex flex-col gap-5 pt-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("track.title")}</h1>
        <p className="mt-1 text-sm text-fg-muted">{t("track.intro")}</p>
      </div>
      <form
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="booking-number" className="text-sm font-medium text-fg">
            {t("track.number")}
          </label>
          <input
            id="booking-number"
            name="booking-number"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setInvalid(false);
            }}
            placeholder="TP-2026-00003"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-invalid={invalid}
            aria-describedby={invalid ? "booking-number-error" : "booking-number-hint"}
            className={`h-14 w-full rounded-xl border bg-surface-2 px-4 font-mono text-lg text-fg placeholder:text-fg-subtle ${
              invalid ? "border-bad" : "border-line-strong"
            }`}
          />
          {invalid ? (
            <p id="booking-number-error" role="alert" className="text-sm text-bad-text">
              {t("track.invalid")}
            </p>
          ) : (
            <p id="booking-number-hint" className="text-xs text-fg-muted">
              {t("track.whereToFind")}
            </p>
          )}
        </div>
        <Button
          type="submit"
          variant="primary"
          className="h-12! text-base"
          icon={<Search className="h-4 w-4" aria-hidden />}
        >
          {t("track.submit")}
        </Button>
      </form>
      <p className="text-xs text-fg-subtle">{t("track.demoHint")}</p>

      {bookings.length > 0 && (
        <section aria-labelledby="my-bookings">
          <h2 id="my-bookings" className="text-sm font-semibold text-fg">
            {t("mobile.myBookings")}
          </h2>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {bookings.map((booking) => (
              <li key={booking.bookingNumber}>
                <Link
                  href={`/mobil/tour/${booking.bookingNumber}`}
                  className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-sm font-semibold text-fg">
                      {booking.bookingNumber}
                    </span>
                    <span className="block truncate text-xs text-fg-muted">
                      {booking.from} → {booking.to} · {booking.bookedBy}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-semibold text-fg">
                      {formatMoney(booking.total, lang)}
                    </span>
                    <span className="block text-[11px] text-fg-muted">{t("mobile.net")}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-fg-subtle">{t("mobile.myBookingsHint")}</p>
        </section>
      )}
    </div>
  );
}
