export function requestOrigin(request: Request) {
  const requestUrl = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host") || requestUrl.host;
  const protocol = request.headers.get("x-forwarded-proto") || requestUrl.protocol.replace(":", "");
  return `${protocol}://${host}`;
}

export function isSameOriginRequest(request: Request) {
  return request.headers.get("sec-fetch-site") === "same-origin" && request.headers.get("origin") === requestOrigin(request);
}
