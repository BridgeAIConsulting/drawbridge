import type { Company } from "@/lib/db/schema";
import { withBase } from "@/lib/base";

export function Brand({ company, onAccent = false }: { company: Company; onAccent?: boolean }) {
  if (!company.logo) return <span className="text-lg font-bold">{company.name}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={withBase("/logo")} alt={company.name} className={`max-h-12 max-w-52 object-contain ${onAccent ? "rounded bg-white p-2" : ""}`} />
  );
}
