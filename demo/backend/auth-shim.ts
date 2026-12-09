// Demo: kein Passwort, immer eingeloggt.
export const issueSession = () => "demo";
export const isAuthed = () => true;
export const deleteSession = () => {};
export const isSetup = () => true;
export const setupPassword = () => {};
export const checkPassword = () => true;
export async function requireAuth(): Promise<null> {
  return null;
}
