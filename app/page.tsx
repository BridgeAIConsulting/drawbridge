import { redirect } from "next/navigation";
import { hasAdmin } from "@/lib/company";

export default async function Home() {
  redirect((await hasAdmin()) ? "/admin" : "/setup");
}
