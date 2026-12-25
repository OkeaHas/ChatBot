import { NextResponse } from "next/server";
import {
  AdminError,
  addWhitelist,
  listWhitelist,
  logAdmin,
  removeWhitelist,
} from "@/src/server/admin-store";
import { adminGuard, dbFail, originFail } from "@/src/server/http";

export async function GET() {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;

  try {
    const list = await listWhitelist();
    return NextResponse.json({ whitelist: list });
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
    const entry = await addWhitelist(body);
    await logAdmin(guard.user, "whitelist.add", {
      targetType: "email",
      targetId: entry.email,
      detail: `role=${entry.role}${entry.catatan ? ` catatan=${entry.catatan}` : ""}`,
    });
    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    if (err instanceof AdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}

export async function DELETE(request: Request) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;
  const cross = originFail(request);
  if (cross) return cross;

  const email = new URL(request.url).searchParams.get("email") ?? "";
  try {
    await removeWhitelist(email);
    await logAdmin(guard.user, "whitelist.remove", {
      targetType: "email",
      targetId: email.trim().toLowerCase(),
      detail: email.trim().toLowerCase(),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
