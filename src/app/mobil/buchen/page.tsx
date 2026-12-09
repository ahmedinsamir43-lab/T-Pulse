"use client";

import { Radio, Smartphone } from "lucide-react";

import { BookingForm } from "@/components/booking/BookingForm";
import { useLeitstelle } from "@/components/mobile/leitstelle";
import { useMyBookings } from "@/components/mobile/myBookings";
import { bookViaLeitstelle } from "@/components/mobile/remoteBooking";
import { INPUT_CLASS } from "@/components/ui/Field";
import { SITES, SPONSORS } from "@/data/network";
import { actorLabel } from "@/engine/rbac";
import { useT } from "@/i18n/useT";
import { useApp } from "@/store";
import { simDate } from "@/store/clock";

/** Buchen in der Handy-App: Kunde wählen, Angebote mit Preisen vergleichen, buchen. */
export default function MobileBookingPage() {
  const { t } = useT();
  const session = useApp((state) => state.session);
  const setRole = useApp((state) => state.setRole);
  const setIdentity = useApp((state) => state.setIdentity);
  const { checked, live, nowMs } = useLeitstelle();
  const addBooking = useMyBookings((state) => state.add);

  const customer = session.role !== "control";
  const identity =
    session.role === "site"
      ? `site:${session.siteOrgId}`
      : session.role === "sponsor"
        ? `sponsor:${session.sponsorOrgId}`
        : "";

  const choose = (value: string) => {
    const [role, orgId] = value.split(":");
    if ((role !== "site" && role !== "sponsor") || !orgId) return;
    setRole(role);
    setIdentity(orgId);
  };

  return (
    <div className="flex flex-col gap-5 pt-2">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("mobile.bookTitle")}</h1>
        <p className="mt-1 text-sm text-fg-muted">{t("mobile.bookIntro")}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="mobile-identity" className="text-sm font-medium text-fg">
          {t("mobile.bookAs")}
        </label>
        <select
          id="mobile-identity"
          className={`${INPUT_CLASS} h-12!`}
          value={identity}
          onChange={(event) => choose(event.target.value)}
        >
          {!customer && <option value="">{t("mobile.bookAsChoose")}</option>}
          <optgroup label={t("role.site")}>
            {SITES.map((org) => (
              <option key={org.id} value={`site:${org.id}`}>
                {org.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={t("role.sponsor")}>
            {SPONSORS.map((org) => (
              <option key={org.id} value={`sponsor:${org.id}`}>
                {org.name}
              </option>
            ))}
          </optgroup>
        </select>
        <p className="text-xs text-fg-muted">{t("mobile.bookAsHint")}</p>
      </div>

      {customer && checked && (
        <>
          <p
            role="status"
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
              live ? "border-good/40 bg-good-soft text-fg" : "border-line bg-surface text-fg-muted"
            }`}
          >
            {live ? (
              <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-good-text" aria-hidden />
            ) : (
              <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            )}
            {t(live ? "mobile.bookLive" : "mobile.bookDevice")}
          </p>
          {/* key: Wechselt der Buchungsweg, beginnt das Formular mit der passenden Uhr neu */}
          <BookingForm
            key={live ? "live" : "device"}
            mobile
            nowMs={live ? nowMs : undefined}
            remote={live ? (request) => bookViaLeitstelle(session, request) : undefined}
            onBooked={(booking) =>
              addBooking({
                bookingNumber: booking.id,
                bookedAt: (live && nowMs ? new Date(nowMs) : simDate()).toISOString(),
                from: booking.from,
                to: booking.to,
                total: booking.total,
                bookedBy: actorLabel(session),
              })
            }
          />
        </>
      )}
    </div>
  );
}
