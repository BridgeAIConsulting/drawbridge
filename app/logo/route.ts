import { getCompany } from "@/lib/company";

export async function GET() {
  const { logo, logoType } = await getCompany();
  if (!logo || !logoType) return new Response(null, { status: 404 });
  return new Response(Buffer.from(logo, "base64"), { headers: { "Content-Type": logoType, "Cache-Control": "public, max-age=300" } });
}
