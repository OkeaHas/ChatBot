import { NextResponse } from "next/server";
import { logAdmin } from "@/src/server/admin-store";
import { ModelAdminError, syncGatewayModels } from "@/src/server/model-admin";
import { adminGuard, dbFail, originFail } from "@/src/server/http";

export async function POST(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;
  const cross = originFail(request);
  if (cross) return cross;

  try {
    const result = await syncGatewayModels();
    await logAdmin(guard.user, "model.sync", {
      targetType: "model",
      detail: `gateway=${result.gateway} ditambah=${result.ditambah.join(", ") || "-"}`,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ModelAdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
