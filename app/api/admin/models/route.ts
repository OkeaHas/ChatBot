import { NextResponse } from "next/server";
import { logAdmin } from "@/src/server/admin-store";
import { ModelAdminError, listAdminModels, updateModel } from "@/src/server/model-admin";
import { adminGuard, dbFail, originFail } from "@/src/server/http";

export async function GET() {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;

  try {
    const models = await listAdminModels();
    return NextResponse.json({ models });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}

export async function PATCH(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;
  const cross = originFail(request);
  if (cross) return cross;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  try {
    const model = await updateModel(body);
    const changes = Object.entries(body)
      .filter(([key, value]) => key !== "id" && value !== undefined)
      .map(([key, value]) => `${key}=${String(value).slice(0, 40)}`)
      .join(" ");
    await logAdmin(guard.user, "model.update", {
      targetType: "model",
      targetId: model.id,
      detail: `${model.id} ${changes}`,
    });
    return NextResponse.json({ model });
  } catch (err) {
    if (err instanceof ModelAdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
