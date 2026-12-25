import type { Metadata } from "next";
import { PhoneExplorer } from "@/components/phone/phone-explorer";
import { PageHeader } from "@/components/ui/page-header";
import { requireMember } from "@/lib/auth";

export const metadata: Metadata = { title: "Phone records" };

export default async function PhoneRecordsPage() {
  await requireMember("/dashboard/phone-records");
  return (
    <div className="space-y-4">
      <PageHeader title="Phone records">Homes, flows and the hours that nobody recorded, from CDR and MPD files. Everything is calculated in this browser: no row leaves it.</PageHeader>
      <PhoneExplorer />
    </div>
  );
}
