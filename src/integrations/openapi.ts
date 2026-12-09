/** OpenAPI-3.1-Beschreibung der Schnittstellen; ausgeliefert unter GET /api/v1/openapi. */

const problem = { $ref: "#/components/schemas/Problem" };
const json = (schema: object) => ({ "application/json": { schema } });

export const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "T°Pulse API",
    version: "0.1.0",
    description:
      "Interfaces of the T°Pulse cold-chain engine: automated bookings (IWRS, SAP) and data logger telemetry. Demo system; data is held in memory.",
  },
  paths: {
    "/api/v1/bookings": {
      post: {
        summary: "Submit a booking order from IWRS or SAP",
        description:
          "Validates the order against study master data and returns a normalized order. The same externalOrderId always yields the same bookingRef.",
        parameters: [
          {
            name: "X-TPulse-Demo-Clock",
            in: "header",
            required: false,
            description:
              "Demo only: ISO-8601 time of the simulation clock, used as reference time for readyAt. Ignored when TPULSE_DEMO_CLOCK=off.",
            schema: { type: "string", format: "date-time" },
          },
        ],
        requestBody: {
          required: true,
          content: json({ $ref: "#/components/schemas/InboundBookingOrder" }),
        },
        responses: {
          "201": {
            description: "Order accepted",
            content: json({ $ref: "#/components/schemas/BookingAck" }),
          },
          "400": { description: "Invalid JSON", content: json(problem) },
          "422": { description: "Validation failed", content: json(problem) },
        },
      },
    },
    "/api/v1/telemetry": {
      post: {
        summary: "Data logger webhook",
        description:
          "Receives readings of one device. If TPULSE_WEBHOOK_SECRET is set, the header X-TPulse-Signature must carry 'sha256=' followed by the hex HMAC-SHA256 of the raw body. Readings are de-duplicated by seq.",
        parameters: [
          {
            name: "X-TPulse-Signature",
            in: "header",
            required: false,
            schema: { type: "string", example: "sha256=5d41402abc4b2a76b9719d911017c592…" },
          },
        ],
        requestBody: {
          required: true,
          content: json({ $ref: "#/components/schemas/TelemetryMessage" }),
        },
        responses: {
          "202": {
            description: "Readings stored",
            content: json({ $ref: "#/components/schemas/TelemetryAck" }),
          },
          "401": { description: "Missing or invalid signature", content: json(problem) },
          "413": { description: "Body larger than 512 KiB", content: json(problem) },
          "422": { description: "Validation failed", content: json(problem) },
        },
      },
    },
    "/api/v1/telemetry/{deviceId}": {
      get: {
        summary: "Readings of a device",
        parameters: [
          { name: "deviceId", in: "path", required: true, schema: { type: "string" } },
          {
            name: "since",
            in: "query",
            required: false,
            description: "Only readings recorded after this timestamp",
            schema: { type: "string", format: "date-time" },
          },
        ],
        responses: {
          "200": {
            description: "Buffered readings in ascending order of seq",
            content: json({
              type: "object",
              properties: {
                deviceId: { type: "string" },
                count: { type: "integer" },
                readings: { type: "array", items: { $ref: "#/components/schemas/Reading" } },
              },
            }),
          },
          "404": { description: "Unknown device", content: json(problem) },
        },
      },
    },
  },
  components: {
    schemas: {
      InboundBookingOrder: {
        type: "object",
        required: [
          "sourceSystem",
          "externalOrderId",
          "protocol",
          "originCode",
          "kitNumbers",
          "readyAt",
        ],
        properties: {
          sourceSystem: { enum: ["IWRS", "SAP"] },
          externalOrderId: { type: "string", example: "IWRS-2026-118204" },
          protocol: { type: "string", example: "HLX-ONC-301" },
          originCode: {
            type: "string",
            description: "IWRS site number or SAP plant",
            example: "DE-001",
          },
          subjectId: {
            type: "string",
            description: "Pseudonymous subject id; never a clear name",
            example: "DE-001-0142",
          },
          kitNumbers: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 50 },
          readyAt: { type: "string", format: "date-time" },
          remarks: { type: "string", maxLength: 500 },
        },
      },
      BookingAck: {
        type: "object",
        properties: {
          bookingRef: { type: "string", example: "BK-4F1C09A2D7" },
          status: { const: "ACCEPTED" },
          receivedAt: { type: "string", format: "date-time" },
          order: { type: "object" },
        },
      },
      TelemetryMessage: {
        type: "object",
        required: ["deviceId", "messageId", "sentAt", "readings"],
        properties: {
          deviceId: { type: "string", description: "Device serial", example: "RTC-240117" },
          messageId: { type: "string", description: "Unique per message, used for retries" },
          sentAt: { type: "string", format: "date-time" },
          readings: {
            type: "array",
            minItems: 1,
            maxItems: 500,
            items: { $ref: "#/components/schemas/Reading" },
          },
        },
      },
      Reading: {
        type: "object",
        required: ["seq", "recordedAt", "temperatureC"],
        properties: {
          seq: { type: "integer", minimum: 0, description: "Running number of the device" },
          recordedAt: { type: "string", format: "date-time" },
          temperatureC: { type: "number", minimum: -200, maximum: 100 },
          ambientC: { type: "number" },
          lightLux: { type: "number", minimum: 0 },
          shockG: { type: "number", minimum: 0 },
          batteryPct: { type: "number", minimum: 0, maximum: 100 },
          humidityPct: { type: "number", minimum: 0, maximum: 100 },
          location: {
            type: "object",
            required: ["lat", "lng", "source"],
            properties: {
              lat: { type: "number" },
              lng: { type: "number" },
              accuracyM: { type: "number" },
              source: { enum: ["gnss", "cell", "wifi"] },
            },
          },
          flags: {
            type: "object",
            properties: {
              flightMode: { type: "boolean" },
              lightAlarm: { type: "boolean" },
              shockAlarm: { type: "boolean" },
            },
          },
        },
      },
      TelemetryAck: {
        type: "object",
        properties: {
          deviceId: { type: "string" },
          messageId: { type: "string" },
          accepted: { type: "integer" },
          duplicates: { type: "integer" },
          signature: { enum: ["verified", "not_configured"] },
        },
      },
      Problem: {
        type: "object",
        properties: {
          status: { type: "integer" },
          code: { type: "string" },
          message: { type: "string" },
          errors: {
            type: "array",
            items: {
              type: "object",
              properties: {
                field: { type: "string" },
                code: { type: "string" },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
} as const;
