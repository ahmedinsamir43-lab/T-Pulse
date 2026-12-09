import type { BookingOutcome, RemoteBookingRequest } from "@/components/booking/BookingForm";
import type { Session } from "@/engine/types";
import type { MobileOrder, MobileOrderStatus } from "@/integrations/mobileOrders";

const POLL_MS = 1000;
const TIMEOUT_MS = 25_000;

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function orderId(): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `app-${random}`.slice(0, 40);
}

/**
 * Übergibt einen Buchungsauftrag an die Leitstelle und wartet auf deren Ergebnis. Antwortet
 * sie nicht rechtzeitig, gilt der Auftrag als nicht gebucht („unreachable“).
 */
export async function bookViaLeitstelle(
  session: Session,
  { input, reason, quotedTotal }: RemoteBookingRequest,
): Promise<BookingOutcome> {
  if (session.role === "control" || !input.offerId) return { ok: false, errors: ["forbidden"] };
  const order: MobileOrder = {
    orderId: orderId(),
    actor: {
      role: session.role,
      orgId: session.role === "site" ? session.siteOrgId : session.sponsorOrgId,
    },
    studyId: input.studyId,
    originOrgId: input.originOrgId,
    readyAt: input.readyAt,
    kitNumbers: input.kitNumbers,
    subjectPseudonym: input.subject?.pseudonym,
    remarks: input.remarks || undefined,
    offerId: input.offerId,
    quotedTotal,
    reason,
  };
  try {
    const submitted = await fetch("/api/v1/app/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(order),
    });
    if (submitted.status === 422) {
      // Die Eingabe selbst ist unvollständig, z. B. keine Kit-Nummer
      return { ok: false, errors: [order.kitNumbers.length === 0 ? "kits_required" : "forbidden"] };
    }
    if (!submitted.ok) return { ok: false, errors: ["unreachable"] };
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
      await wait(POLL_MS);
      const response = await fetch(`/api/v1/app/orders/${order.orderId}`, { cache: "no-store" });
      if (!response.ok) continue;
      const status = (await response.json()) as MobileOrderStatus;
      if (status.status !== "done") continue;
      return status.result.ok
        ? {
            ok: true,
            id: status.result.bookingNumber,
            logger: status.result.loggerDeviceId,
            total: status.result.total,
          }
        : { ok: false, errors: status.result.errors };
    }
    return { ok: false, errors: ["unreachable"] };
  } catch {
    return { ok: false, errors: ["unreachable"] };
  }
}
