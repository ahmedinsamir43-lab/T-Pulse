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
  { id: "tpx641", flightNo: "TPX 641", fromIata: "FRA", toIata: "NRT", depLocal: "11:20", durationMin: 780 },
  { id: "tpx745", flightNo: "TPX 745", fromIata: "DXB", toIata: "NRT", depLocal: "03:40", durationMin: 570 },
  // Südamerika → Nordamerika, direkt und über Bogotá
  { id: "tpx811", flightNo: "TPX 811", fromIata: "GRU", toIata: "MIA", depLocal: "23:55", durationMin: 510 },
  { id: "tpx813", flightNo: "TPX 813", fromIata: "GRU", toIata: "MIA", depLocal: "10:20", durationMin: 510 },
  { id: "tpx821", flightNo: "TPX 821", fromIata: "GRU", toIata: "BOG", depLocal: "06:40", durationMin: 375 },
  { id: "tpx823", flightNo: "TPX 823", fromIata: "BOG", toIata: "MIA", depLocal: "15:30", durationMin: 225 },
  // Afrika → Asien, direkt und über Dubai
  { id: "tpx911", flightNo: "TPX 911", fromIata: "JNB", toIata: "DXB", depLocal: "14:10", durationMin: 485 },
  { id: "tpx913", flightNo: "TPX 913", fromIata: "JNB", toIata: "DXB", depLocal: "20:10", durationMin: 485 },
  { id: "tpx915", flightNo: "TPX 915", fromIata: "JNB", toIata: "SIN", depLocal: "13:45", durationMin: 625 },
  // Asien → Australien
  { id: "tpx751", flightNo: "TPX 751", fromIata: "SIN", toIata: "SYD", depLocal: "13:10", durationMin: 470 },
  { id: "tpx753", flightNo: "TPX 753", fromIata: "SIN", toIata: "SYD", depLocal: "20:15", durationMin: 470 },
];

/** Frachtstandort je Flughafen für Umladungen */
const HUB_NODE: Record<string, string> = {
  BER: "ber",
  FRA: "fra-ccs",
  BOS: "bos",
  JFK: "jfk",
  DXB: "dxb",
  SIN: "sin",
  NRT: "nrt",
  GRU: "gru",
  BOG: "bog",
  MIA: "mia",
  JNB: "jnb",
  SYD: "syd",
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
