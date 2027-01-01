import { getSession } from "../../server/core.js";

// Member pages require a signed-in session. Styles, scripts and images stay public.
const ASSET = /\.(css|js|png|jpe?g|gif|svg|webp|ico|json|woff2?)$/i;
const PUBLIC_PAGES = /\/guild-live-(terms-of-service|privacy-agreement)(\.html)?$/;

export async function onRequest({ request, env, next }) {
  const { pathname } = new URL(request.url);
  if (ASSET.test(pathname) || PUBLIC_PAGES.test(pathname)) return next();

  const session = await getSession(request, env);
  if (!session) return Response.redirect(new URL("/pages/login", request.url), 302);
  if (/\/portal\/master(\.html)?$/.test(pathname) && !session.master) {
    return Response.redirect(new URL("/guild/portal/student", request.url), 302);
  }
  const response = await next();
  const copy = new Response(response.body, response);
  copy.headers.set("Cache-Control", "private, no-store");
  return copy;
}
