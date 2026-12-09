/**
 * Demo-Flugplan. Die Relationen und Flugzeiten sind realistisch, die Flugnummern und
 * Abflugzeiten sind erfunden; es besteht keine Verbindung zu Airline-Systemen. Alle
 * Verbindungen verkehren täglich, Zeiten in Ortszeit des Abflughafens.
 */
import type { FlightService, NetworkNode } from "@/engine/types";

import { getNode } from "./network";

export const FLIGHT_SERVICES: FlightService[] = [
  // Zubringer Berlin → Frankfurt
  { id: "tpx101", flightNo: "TPX 101", fromIata: "BER", toIata: "FRA", depLocal: "06:45", durationMin: 70 },
  { id: "tpx103", flightNo: "TPX 103", fromIata: "BER", toIata: "FRA", depLocal: "13:10", durationMin: 70 },
  { id: "tpx105", flightNo: "TPX 105", fromIata: "BER", toIata: "FRA", depLocal: "18:30", durationMin: 70 },
  // Nordatlantik
  { id: "tpx401", flightNo: "TPX 401", fromIata: "FRA", toIata: "BOS", depLocal: "10:55", durationMin: 500 },
  { id: "tpx411", flightNo: "TPX 411", fromIata: "FRA", toIata: "JFK", depLocal: "13:40", durationMin: 530 },
  { id: "tpx413", flightNo: "TPX 413", fromIata: "FRA", toIata: "JFK", depLocal: "17:15", durationMin: 530 },
  // Asien, direkt und über Dubai
  { id: "tpx721", flightNo: "TPX 721", fromIata: "FRA", toIata: "SIN", depLocal: "21:50", durationMin: 745 },
  { id: "tpx631", flightNo: "TPX 631", fromIata: "FRA", toIata: "DXB", depLocal: "08:30", durationMin: 380 },
  { id: "tpx633", flightNo: "TPX 633", fromIata: "FRA", toIata: "DXB", depLocal: "15:20", durationMin: 380 },
  { id: "tpx741", flightNo: "TPX 741", fromIata: "DXB", toIata: "SIN", depLocal: "03:15", durationMin: 445 },
  { id: "tpx743", flightNo: "TPX 743", fromIata: "DXB", toIata: "SIN", depLocal: "10:05", durationMin: 445 },
];

/** Frachtstandort je Flughafen für Umladungen */
const HUB_NODE: Record<string, string> = {
  BER: "ber",
  FRA: "fra-ccs",
  BOS: "bos",
  JFK: "jfk",
  DXB: "dxb",
  SIN: "sin",
};

const index = new Map(FLIGHT_SERVICES.map((service) => [service.id, service]));

export function getService(id: string): FlightService {
  const service = index.get(id);
  if (!service) throw new Error(`Unbekannte Flugverbindung: ${id}`);
  return service;
}

export function hubNode(iata: string): NetworkNode {
  const nodeId = HUB_NODE[iata];
  if (!nodeId) throw new Error(`Kein Frachtstandort für ${iata}`);
  return getNode(nodeId);
}
