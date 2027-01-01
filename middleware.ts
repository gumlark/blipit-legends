import { legends, manifestFile, original } from "./src/shared/utils/migrationManifest";

export const config = {
  matcher: ["/manifest.webmanifest", "/.well-known/web-app-origin-association", "/installwebapp"],
};

export default function middleware(request: Request): Response {
  const url = new URL(request.url);
  const file = manifestFile(url.origin);
  if (!file) return new Response(null, { headers: { "x-middleware-next": "1" } });
  const headers = { "Cache-Control": "no-store" };
  if (url.pathname === "/installwebapp") {
    return new Response(
      '<html><head><link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"></head></html>',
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
    if (url.origin !== original) return new Response(null, { status: 404, headers });
    return Response.json({ [legends + "/"]: { allow_migration: true } }, { headers });
  }
  if (url.pathname === "/manifest.webmanifest") {
    return new Response(null, {
      headers: { ...headers, "x-middleware-rewrite": new URL("/" + file, url).href },
    });
  }
  return new Response(null, { headers: { "x-middleware-next": "1" } });
}
