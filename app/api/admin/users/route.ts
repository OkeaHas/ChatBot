import { NextResponse } from "next/server";
import { AdminError, createUser, listUsers, logAdmin } from "@/src/server/admin-store";
import { adminGuard, dbFail, originFail } from "@/src/server/http";

export async function GET(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;

  const url = new URL(request.url);
  try {
    const users = await listUsers({
      q: url.searchParams.get("q") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      role: url.searchParams.get("role") ?? undefined,
    });
    return NextResponse.json({ users });
  } catch (err) {
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}

export async function POST(request: Request) {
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
    const result = await createUser(body);
    await logAdmin(guard.user, "user.create", {
      targetType: "user",
      targetId: result.user.id,
      detail: `${result.user.email} role=${result.user.role} status=${result.user.status} kuota=${result.user.kuotaHarian}/${result.user.kuotaBulanan}`,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof AdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
