import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isAuthed, isSetup } from "@/lib/auth";

export default async function Home() {
  if (process.env.MP_DEMO === "1") redirect("/plan");
  const store = await cookies();
  if (!isSetup() || !isAuthed(store.get("mp")?.value)) redirect("/login");
  redirect("/plan");
}
