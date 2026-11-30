export function withoutSessionCookies(response: Response): Response {
  const headers = new Headers([...response.headers.entries()]);
  const cookies = headers.getSetCookie();
  headers.delete("set-cookie");
  for (const cookie of cookies) {
    const name = cookie.slice(0, cookie.indexOf("="));
    if (!/^(?:__Secure-)?authjs\.session-token(?:\.\d+)?$/.test(name)) headers.append("set-cookie", cookie);
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

