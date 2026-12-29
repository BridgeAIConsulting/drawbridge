import type { Company } from "@/lib/db/schema";
import { withBase } from "@/lib/base";

export function Brand({ company, large = false }: { company: Company; large?: boolean }) {
  if (!company.logo) return <span className={`font-bold ${large ? "text-xl" : "text-lg"}`}>{company.name}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={withBase("/logo")} alt={company.name} className={`rounded-md object-contain ${large ? "max-h-16 max-w-56 lg:max-h-24" : "max-h-12 max-w-52"}`} />
  );
}
