// Minimaler Ersatz für next/server im Browser.
type CookieStore = {
  get: (n: string) => { name: string; value: string } | undefined;
  set: (...a: unknown[]) => void;
  delete: (...a: unknown[]) => void;
};
const cookieStub = (): CookieStore => ({
  get: (name) => ({ name, value: "demo" }),
  set: () => {},
  delete: () => {},
});

export class NextRequest extends Request {
  nextUrl: URL;
  cookies = cookieStub();
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, init);
    this.nextUrl = new URL(this.url, globalThis.location?.href ?? "http://demo.local/");
  }
}

export class NextResponse extends Response {
  cookies = cookieStub();
  static json(body: unknown, init?: ResponseInit) {
    const headers = new Headers(init?.headers);
    headers.set("content-type", "application/json");
    return new NextResponse(JSON.stringify(body), { ...init, headers });
  }
  static redirect(url: string | URL, status = 307) {
    return new NextResponse(null, { status, headers: { location: String(url) } });
  }
  static next() {
    return new NextResponse(null);
  }
}
