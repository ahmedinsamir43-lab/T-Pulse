import { OPENAPI } from "@/integrations/openapi";

export function GET() {
  return Response.json(OPENAPI);
}
