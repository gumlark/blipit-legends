import { manifestPaths, migrationSite } from "./src/shared/utils/migrationManifest";

export const config = {
  runtime: "nodejs",
  matcher: [
    "/staging.webmanifest",
    "/manifest.webmanifest",
    "/.well-known/web-app-origin-association",
    "/installwebapp",
  ],
};

export default function middleware(request: Request): Response {
  const url = new URL(request.url);
  const site = migrationSite(url.origin);
  if (!site) return new Response(null, { headers: { "x-middleware-next": "1" } });
  const headers = { "Cache-Control": "no-store" };
  if (url.pathname === "/installwebapp") {
    return new Response(
      `<html><head><link rel="manifest" href="/${site.manifest}" crossorigin="use-credentials"></head></html>`,
      {
        headers: {
          ...headers,
          "Content-Type": "text/html; charset=utf-8",
          "X-Robots-Tag": "noindex",
        },
      },
    );
  }
  if (url.pathname === "/.well-known/web-app-origin-association") {
    if (!site.source) return new Response(null, { status: 404, headers });
    return Response.json({ [site.pair.to + "/"]: { allow_migration: true } }, { headers });
  }
  if (manifestPaths(url.origin).includes(url.pathname.slice(1))) {
    return new Response(null, {
      headers: { ...headers, "x-middleware-rewrite": new URL("/" + site.file, url).href },
    });
  }
  return new Response(null, { headers: { "x-middleware-next": "1" } });
}
