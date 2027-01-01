import { openApiDocument } from "@/lib/api/openapi";

/*
  GET /developers/openapi.json. The OpenAPI file behind /developers, for Swagger,
  Postman and code generators. Public, like the page, and kept out of search
  engines in the same way. Any site may read it, so a developer can paste the
  address into an online Swagger editor. It holds no secrets.
*/

export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(openApiDocument, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
