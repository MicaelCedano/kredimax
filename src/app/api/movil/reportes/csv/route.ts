import type { NextRequest } from "next/server";
import { getMobileAccess } from "@/lib/mobile/access.server";
import { reportCsvResponse } from "@/lib/reports/report-csv.server";

export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  return reportCsvResponse(request, (permission) => getMobileAccess(request, permission));
}
