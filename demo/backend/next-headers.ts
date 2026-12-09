export async function cookies() {
  return {
    get: (name: string) => ({ name, value: "demo" }),
    set: () => {},
    delete: () => {},
    has: () => true,
  };
}
export async function headers() {
  return new Headers();
}
