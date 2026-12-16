/** OpenAPI-3.1-Beschreibung der Schnittstellen; ausgeliefert unter GET /api/v1/openapi. */

const problem = { $ref: "#/components/schemas/Problem" };
const json = (schema: object) => ({ "application/json": { schema } });

export const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "ColdChain Control API",
    version: "0.1.0",
    description:
      "Interfaces of the ColdChain Control cold-chain engine: price quotes, automated bookings (IWRS, SAP), data logger telemetry and shipment tracking. Demo system; data is held in memory.",
  },
  paths: {
    "/api/v1/bookings": {
      post: {
        summary: "Submit a booking order from IWRS or SAP",
        description:
          "Validates the order against study master data and returns a normalized order. The same externalOrderId always yields the same bookingRef.",
        parameters: [
          {
            name: "X-ColdChain-Demo-Clock",
            in: "header",
            required: false,
            description:
              "Demo only: ISO-8601 time of the simulation clock, used as reference time for readyAt. Ignored when COLDCHAIN_DEMO_CLOCK=off.",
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
    "/api/v1/quotes": {
      post: {
        summary: "Request bookable offers with prices",
        description:
          "Returns up to four bookable transport chains for a study and origin: schedule, hold-time margin and net price per line of the demo tariff. Pass an offerId to /api/v1/bookings to book exactly that chain. Offers are computed for the moment of the request; an offer whose pickup or flight has passed is no longer bookable.",
        parameters: [
          {
            name: "X-ColdChain-Demo-Clock",
            in: "header",
            required: false,
            description:
              "Demo only: ISO-8601 time of the simulation clock, used as reference time. Ignored when COLDCHAIN_DEMO_CLOCK=off.",
            schema: { type: "string", format: "date-time" },
          },
        ],
        requestBody: {
          required: true,
          content: json({ $ref: "#/components/schemas/QuoteRequest" }),
        },
        responses: {
          "200": {
            description: "Offers, best first",
            content: json({ $ref: "#/components/schemas/QuoteResponse" }),
          },
          "400": { description: "Invalid JSON", content: json(problem) },
          "422": { description: "Validation failed or no route", content: json(problem) },
        },
      },
    },
    "/api/v1/telemetry": {
      post: {
        summary: "Data logger webhook",
        description:
          "Receives readings of one device. If COLDCHAIN_WEBHOOK_SECRET is set, the header X-ColdChain-Signature must carry 'sha256=' followed by the hex HMAC-SHA256 of the raw body. Readings are de-duplicated by seq.",
        parameters: [
          {
            name: "X-ColdChain-Signature",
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
    "/api/v1/app/orders": {
      post: {
        summary: "Phone app submits a booking order",
        description:
          "The order is booked by the control tower application, which checks permissions, study, shipper, offer and price. Poll GET /api/v1/app/orders/{orderId} for the result. Demo: no authentication.",
        requestBody: {
          required: true,
          content: json({ $ref: "#/components/schemas/MobileOrder" }),
        },
        responses: {
          "202": { description: "Order accepted for processing" },
          "413": { description: "Body larger than 16 KiB", content: json(problem) },
          "422": { description: "Validation failed", content: json(problem) },
          "503": { description: "Too many open orders", content: json(problem) },
        },
      },
      get: {
        summary: "Open orders for the control tower",
        responses: {
          "200": {
            description: "Orders without a result",
            content: json({
              type: "object",
              properties: {
                orders: { type: "array", items: { $ref: "#/components/schemas/MobileOrder" } },
              },
            }),
          },
        },
      },
    },
    "/api/v1/app/orders/{orderId}": {
      get: {
        summary: "Result of a booking order",
        parameters: [{ name: "orderId", in: "path", required: true, schema: { type: "string" } }],
        responses: {
          "200": {
            description: "pending, or done with the result",
            content: json({ $ref: "#/components/schemas/MobileOrderStatus" }),
          },
          "404": { description: "Unknown or expired order", content: json(problem) },
        },
      },
      put: {
        summary: "Control tower reports the result of an order",
        parameters: [{ name: "orderId", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: json({ $ref: "#/components/schemas/MobileOrderResult" }),
        },
        responses: {
          "200": {
            description: "Result stored; the first result wins",
            content: json({ $ref: "#/components/schemas/MobileOrderStatus" }),
          },
          "404": { description: "Unknown or expired order", content: json(problem) },
          "422": { description: "Validation failed", content: json(problem) },
        },
      },
    },
    "/api/v1/tracking": {
      get: {
        summary: "Whether a control tower is publishing",
        responses: {
          "200": {
            description: "Connection status and the control tower's clock",
            content: json({
              type: "object",
              properties: {
                live: { type: "boolean" },
                asOf: { type: ["string", "null"], format: "date-time" },
                ageMs: { type: ["integer", "null"] },
                shipments: { type: "integer" },
              },
            }),
          },
        },
      },
      put: {
        summary: "Publish the tracking status of all shipments",
        description:
          "Called by the control tower application. Replaces the previously published status completely. Only the reduced tracking view is accepted: no patient, study, kit numbers, organisations, prices or audit entries; unknown fields are dropped. Demo: no authentication, state is held in memory of one instance.",
        requestBody: {
          required: true,
          content: json({
            type: "object",
            required: ["asOf", "views"],
            properties: {
              asOf: {
                type: "string",
                format: "date-time",
                description: "Clock of the control tower (simulation time in the demo)",
              },
              views: {
                type: "array",
                maxItems: 100,
                items: { $ref: "#/components/schemas/TrackingView" },
              },
            },
          }),
        },
        responses: {
          "200": {
            description: "Status stored",
            content: json({
              type: "object",
              properties: {
                stored: { type: "integer" },
                publishedAt: { type: "string", format: "date-time" },
              },
            }),
          },
          "413": { description: "Body larger than 1 MiB", content: json(problem) },
          "422": { description: "Validation failed", content: json(problem) },
        },
      },
    },
    "/api/v1/tracking/{bookingNumber}": {
      get: {
        summary: "Tracking status of one shipment",
        description:
          "Used by the tracking app. Returns the status last published by the control tower. Spaces, lower case and missing hyphens in the booking number are tolerated.",
        parameters: [
          {
            name: "bookingNumber",
            in: "path",
            required: true,
            schema: { type: "string", pattern: "^CC-\\d{4}-\\d{5}$", example: "CC-2026-00003" },
          },
        ],
        responses: {
          "200": {
            description: "Published status",
            content: json({
              type: "object",
              properties: {
                view: { $ref: "#/components/schemas/TrackingView" },
                publishedAt: { type: "string", format: "date-time" },
                ageMs: {
                  type: "integer",
                  description: "Age of the publication by the server clock",
                },
              },
            }),
          },
          "400": { description: "Not a booking number", content: json(problem) },
          "404": { description: "Nothing published for this number", content: json(problem) },
        },
      },
    },
  },
  components: {
    schemas: {
      MobileOrder: {
        type: "object",
        required: [
          "orderId",
          "actor",
          "studyId",
          "originOrgId",
          "readyAt",
          "kitNumbers",
          "offerId",
          "quotedTotal",
          "reason",
        ],
        properties: {
          orderId: {
            type: "string",
            pattern: "^[A-Za-z0-9-]{8,40}$",
            description: "Chosen by the app; an order id is accepted only once",
          },
          actor: {
            type: "object",
            properties: {
              role: { type: "string", enum: ["site", "sponsor"] },
              orgId: { type: "string" },
            },
          },
          studyId: { type: "string" },
          originOrgId: { type: "string" },
          readyAt: { type: "string", format: "date-time" },
          kitNumbers: { type: "array", maxItems: 50, items: { type: "string" } },
          subjectPseudonym: { type: "string", description: "Pseudonym only, never a name" },
          remarks: { type: "string", maxLength: 500 },
          offerId: { type: "string", example: "OF-10E30AE0" },
          quotedTotal: {
            type: "number",
            description: "Net price shown to the customer; booked only at this price",
          },
          reason: { type: "string", maxLength: 200 },
        },
      },
      MobileOrderResult: {
        oneOf: [
          {
            type: "object",
            properties: {
              ok: { const: true },
              bookingNumber: { type: "string", example: "CC-2026-00008" },
              loggerDeviceId: { type: "string" },
              total: { type: "number" },
            },
          },
          {
            type: "object",
            properties: {
              ok: { const: false },
              errors: {
                type: "array",
                items: {
                  type: "string",
                  enum: [
                    "origin_not_in_study",
                    "subject_required",
                    "kits_required",
                    "no_logger_available",
                    "ready_in_past",
                    "offer_unavailable",
                    "forbidden",
                  ],
                },
              },
            },
          },
        ],
      },
      MobileOrderStatus: {
        type: "object",
        properties: {
          orderId: { type: "string" },
          status: { type: "string", enum: ["pending", "done"] },
          result: { $ref: "#/components/schemas/MobileOrderResult" },
        },
      },
      TrackingView: {
        type: "object",
        description:
          "Reduced view of a shipment for recipients and shippers. Times are ISO 8601 in UTC.",
        required: [
          "bookingNumber",
          "status",
          "asOf",
          "origin",
          "destination",
          "pickupAt",
          "plannedEta",
          "position",
          "steps",
          "milestones",
          "temperature",
        ],
        properties: {
          bookingNumber: { type: "string", example: "CC-2026-00003" },
          status: {
            type: "string",
            enum: [
              "unconfirmed",
              "booked",
              "in_transit",
              "delivered",
              "released",
              "quarantined",
              "cancelled",
            ],
          },
          asOf: { type: "string", format: "date-time" },
          origin: { $ref: "#/components/schemas/TrackingPlace" },
          destination: { $ref: "#/components/schemas/TrackingPlace" },
          pickupAt: { type: "string", format: "date-time" },
          plannedEta: { type: "string", format: "date-time" },
          eta: {
            type: ["string", "null"],
            format: "date-time",
            description: "Forecast; null while a connection is open",
          },
          deliveredAt: { type: ["string", "null"], format: "date-time" },
          delayMin: { type: ["integer", "null"] },
          position: {
            type: "object",
            properties: {
              phase: {
                type: "string",
                enum: ["before_pickup", "moving", "ground", "waiting", "delivered"],
              },
              lat: { type: "number" },
              lng: { type: "number" },
              place: { type: "string" },
              stepIndex: { type: "integer", description: "Running step, -1 outside a step" },
            },
          },
          steps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                kind: {
                  type: "string",
                  enum: ["road", "export", "flight", "transfer", "reicing", "import"],
                },
                stage: { type: "string", enum: ["first_mile", "main_leg", "last_mile"] },
                from: { type: "string" },
                to: { type: "string" },
                flightNo: { type: "string" },
                longHaul: { type: "boolean" },
                start: { type: ["string", "null"], format: "date-time" },
                end: { type: ["string", "null"], format: "date-time" },
                state: { type: "string", enum: ["done", "active", "pending", "open"] },
                lost: { type: "boolean" },
                path: {
                  type: "array",
                  maxItems: 64,
                  description: "Polyline [lat, lng] for road and flight steps",
                  items: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
                },
              },
            },
          },
          milestones: {
            type: "array",
            items: {
              type: "object",
              properties: {
                kind: {
                  type: "string",
                  enum: [
                    "booked",
                    "pickup",
                    "airport",
                    "departure",
                    "hub",
                    "landed",
                    "cleared",
                    "delivered",
                  ],
                },
                state: { type: "string", enum: ["done", "next", "pending", "open"] },
                planned: { type: "string", format: "date-time" },
                at: { type: ["string", "null"], format: "date-time" },
                delayMin: { type: "integer" },
                place: { type: "string" },
                timeZone: { type: "string" },
                flightNo: { type: "string" },
              },
            },
          },
          temperature: {
            type: "object",
            properties: {
              minC: { type: "number" },
              maxC: { type: "number" },
              state: { type: "string", enum: ["pending", "ok", "warning", "excursion"] },
              lastC: { type: ["number", "null"] },
              lastAt: { type: ["string", "null"], format: "date-time" },
              flightMode: { type: "boolean" },
              offline: { type: "boolean" },
            },
          },
        },
      },
      TrackingPlace: {
        type: "object",
        properties: {
          code: { type: "string", description: "IATA code of an airport, otherwise the city" },
          city: { type: "string" },
          country: { type: "string" },
          lat: { type: "number" },
          lng: { type: "number" },
          timeZone: { type: "string", example: "Europe/Berlin" },
        },
      },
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
          offerId: {
            type: "string",
            pattern: "^OF-[0-9A-F]{8}$",
            description:
              "Optional: offer from /api/v1/quotes; without it the recommended chain is booked",
            example: "OF-3FA91C07",
          },
        },
      },
      QuoteRequest: {
        type: "object",
        required: ["protocol", "originCode", "readyAt"],
        properties: {
          protocol: { type: "string", example: "HLX-ONC-301" },
          originCode: {
            type: "string",
            description: "IWRS site number or SAP plant",
            example: "DE-001",
          },
          readyAt: { type: "string", format: "date-time" },
        },
      },
      QuoteResponse: {
        type: "object",
        properties: {
          quotedAt: { type: "string", format: "date-time" },
          tariffId: { type: "string", example: "DEMO-2026-1" },
          chargeableKg: { type: "number", example: 21 },
          offers: {
            type: "array",
            maxItems: 4,
            items: {
              type: "object",
              properties: {
                offerId: { type: "string", example: "OF-3FA91C07" },
                badges: {
                  type: "array",
                  items: { enum: ["recommended", "fastest", "cheapest"] },
                },
                route: { type: "string", example: "BER → FRA → BOS" },
                flights: { type: "array", items: { type: "string" } },
                pickupAt: { type: "string", format: "date-time" },
                deliveryAt: { type: "string", format: "date-time" },
                transitMin: { type: "integer" },
                holdMarginMin: {
                  type: ["integer", "null"],
                  description: "Hold-time reserve at delivery in minutes",
                },
                risk: { enum: ["ok", "at_risk", "breach", "missed"] },
                price: {
                  type: "object",
                  properties: {
                    currency: { const: "EUR" },
                    total: { type: "number", description: "Net amount" },
                    lines: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          key: { type: "string" },
                          code: { type: "string", example: "air" },
                          group: { enum: ["equipment", "road", "air", "handling", "service"] },
                          qty: { type: "number" },
                          amount: { type: "number" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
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
