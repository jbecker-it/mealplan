const norm = (p: string) => p.replace(/\/+/g, "/");
export const sep = "/";
export function join(...parts: string[]) {
  return norm(parts.filter(Boolean).join("/"));
}
export const resolve = join;
export function dirname(p: string) {
  const i = p.lastIndexOf("/");
  return i <= 0 ? "/" : p.slice(0, i);
}
export function basename(p: string, ext?: string) {
  const b = p.slice(p.lastIndexOf("/") + 1);
  return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
}
export function extname(p: string) {
  const b = basename(p);
  const i = b.lastIndexOf(".");
  return i > 0 ? b.slice(i) : "";
}
export default { sep, join, resolve, dirname, basename, extname };
