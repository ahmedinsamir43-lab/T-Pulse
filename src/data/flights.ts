/**
 * Demo-Flugplan. Die Relationen und Flugzeiten sind realistisch, die Flugnummern und
 * Abflugzeiten sind erfunden; es besteht keine Verbindung zu Airline-Systemen. Alle
 * Verbindungen verkehren täglich, Zeiten in Ortszeit des Abflughafens.
 */
import type { FlightService, NetworkNode } from "@/engine/types";

import { getNode } from "./network";

export const FLIGHT_SERVICES: FlightService[] = [
  // Zubringer Berlin → Frankfurt
  { id: "ccx101", flightNo: "CCX 101", fromIata: "BER", toIata: "FRA", depLocal: "06:45", durationMin: 70 },
  { id: "ccx103", flightNo: "CCX 103", fromIata: "BER", toIata: "FRA", depLocal: "13:10", durationMin: 70 },
  { id: "ccx105", flightNo: "CCX 105", fromIata: "BER", toIata: "FRA", depLocal: "18:30", durationMin: 70 },
  // Nordatlantik
  { id: "ccx401", flightNo: "CCX 401", fromIata: "FRA", toIata: "BOS", depLocal: "10:55", durationMin: 500 },
  { id: "ccx411", flightNo: "CCX 411", fromIata: "FRA", toIata: "JFK", depLocal: "13:40", durationMin: 530 },
  { id: "ccx413", flightNo: "CCX 413", fromIata: "FRA", toIata: "JFK", depLocal: "17:15", durationMin: 530 },
  // Asien, direkt und über Dubai
  { id: "ccx721", flightNo: "CCX 721", fromIata: "FRA", toIata: "SIN", depLocal: "21:50", durationMin: 745 },
  { id: "ccx631", flightNo: "CCX 631", fromIata: "FRA", toIata: "DXB", depLocal: "08:30", durationMin: 380 },
  { id: "ccx633", flightNo: "CCX 633", fromIata: "FRA", toIata: "DXB", depLocal: "15:20", durationMin: 380 },
  { id: "ccx741", flightNo: "CCX 741", fromIata: "DXB", toIata: "SIN", depLocal: "03:15", durationMin: 445 },
  { id: "ccx743", flightNo: "CCX 743", fromIata: "DXB", toIata: "SIN", depLocal: "10:05", durationMin: 445 },
  { id: "ccx641", flightNo: "CCX 641", fromIata: "FRA", toIata: "NRT", depLocal: "11:20", durationMin: 780 },
  { id: "ccx745", flightNo: "CCX 745", fromIata: "DXB", toIata: "NRT", depLocal: "03:40", durationMin: 570 },
  // Südamerika → Nordamerika, direkt und über Bogotá
  { id: "ccx811", flightNo: "CCX 811", fromIata: "GRU", toIata: "MIA", depLocal: "23:55", durationMin: 510 },
  { id: "ccx813", flightNo: "CCX 813", fromIata: "GRU", toIata: "MIA", depLocal: "10:20", durationMin: 510 },
  { id: "ccx821", flightNo: "CCX 821", fromIata: "GRU", toIata: "BOG", depLocal: "06:40", durationMin: 375 },
  { id: "ccx823", flightNo: "CCX 823", fromIata: "BOG", toIata: "MIA", depLocal: "15:30", durationMin: 225 },
  // Afrika → Asien, direkt und über Dubai
  { id: "ccx911", flightNo: "CCX 911", fromIata: "JNB", toIata: "DXB", depLocal: "14:10", durationMin: 485 },
  { id: "ccx913", flightNo: "CCX 913", fromIata: "JNB", toIata: "DXB", depLocal: "20:10", durationMin: 485 },
  { id: "ccx915", flightNo: "CCX 915", fromIata: "JNB", toIata: "SIN", depLocal: "13:45", durationMin: 625 },
  // Asien → Australien
  { id: "ccx751", flightNo: "CCX 751", fromIata: "SIN", toIata: "SYD", depLocal: "13:10", durationMin: 470 },
  { id: "ccx753", flightNo: "CCX 753", fromIata: "SIN", toIata: "SYD", depLocal: "20:15", durationMin: 470 },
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
