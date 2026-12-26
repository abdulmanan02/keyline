import { NextResponse, type NextRequest } from "next/server";

import { REQUEST_ID_HEADER, requestIdFrom } from "@/lib/request-id";

/** Give every request an id, visible to the handlers and returned to the caller. */
export function middleware(request: NextRequest) {
  const id = requestIdFrom(request.headers.get(REQUEST_ID_HEADER));
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, id);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set(REQUEST_ID_HEADER, id);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
