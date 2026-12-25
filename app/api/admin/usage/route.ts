import { NextResponse } from "next/server";
import { listUsage, usageCsv, type UsageFilter } from "@/src/server/admin-store";
import { adminGuard, dbFail } from "@/src/server/http";

function parseFilter(params: URLSearchParams): UsageFilter {
  const userIdRaw = Number(params.get("userId") ?? 0);
  return {
    userId: Number.isInteger(userIdRaw) && userIdRaw > 0 ? userIdRaw : null,
    model: params.get("model"),
    from: params.get("from"),
    to: params.get("to"),
    status: params.get("status"),
  };
}

export async function GET(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;

  const params = new URL(request.url).searchParams;
  const filter = parseFilter(params);
  const wantCsv = params.get("format") === "csv";
  const limitParam = Number(params.get("limit") ?? 200);
  const limit = Number.isFinite(limitParam) ? limitParam : 200;

  try {
    const data = await listUsage(filter, wantCsv ? 5000 : limit);
    if (wantCsv) {
      const filename = `pemakaian-${filter.from ?? "awal"}-${filter.to ?? "akhir"}.csv`;
      return new NextResponse(`\uFEFF${usageCsv(data.logs)}`, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json(data);
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
