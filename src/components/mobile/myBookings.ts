"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface MyBooking {
  bookingNumber: string;
  /** Zeitpunkt der Buchung nach der Uhr dieses Geräts */
  bookedAt: string;
  from: string;
  to: string;
  /** Gebuchter Nettopreis in Euro */
  total: number;
  /** Organisation, in deren Namen gebucht wurde */
  bookedBy: string;
}

const MAX_BOOKINGS = 30;

interface MyBookingsState {
  bookings: MyBooking[];
  add: (booking: MyBooking) => void;
  clear: () => void;
}

/**
 * Buchungen, die auf diesem Gerät ausgelöst wurden, mit Nummer und Preis. Die Liste liegt nur
 * im Speicher des Geräts und dient dem schnellen Wiederfinden; maßgeblich ist die Leitstelle.
 */
export const useMyBookings = create<MyBookingsState>()(
  persist(
    (set) => ({
      bookings: [],
      add: (booking) =>
        set((state) => ({
          bookings: [
            booking,
            ...state.bookings.filter((item) => item.bookingNumber !== booking.bookingNumber),
          ].slice(0, MAX_BOOKINGS),
        })),
      clear: () => set({ bookings: [] }),
    }),
    { name: "coldchain:mobile:v1", version: 1 },
  ),
);
