import type { NextRequest } from "next/server";
import { reportCsvResponse } from "@/lib/reports/report-csv.server";
import { getTenantAccess } from "@/lib/security/tenant-access";

export async function GET(request: NextRequest) {
  return reportCsvResponse(request, getTenantAccess);
}
