import { NextResponse } from "next/server";
import { AdminError, logAdmin, updateUser } from "@/src/server/admin-store";
import { adminGuard, dbFail, originFail } from "@/src/server/http";

interface Ctx {
  params: Promise<{ id: string }>;
}

type Body = {
  nama?: unknown;
  role?: unknown;
  status?: unknown;
  kuotaHarian?: unknown;
  kuotaBulanan?: unknown;
};

export async function PATCH(request: Request, { params }: Ctx) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;
  const cross = originFail(request);
  if (cross) return cross;

  const { id } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  // Admin tidak boleh menurunkan role atau memblokir dirinya sendiri.
  if (userId === guard.user.id) {
    if (body.role !== undefined && body.role !== "admin") {
      return NextResponse.json({ error: "Tidak bisa menurunkan role sendiri." }, { status: 400 });
    }
    if (body.status !== undefined && body.status !== "aktif") {
      return NextResponse.json({ error: "Tidak bisa menonaktifkan akun sendiri." }, { status: 400 });
    }
  }

  try {
    const user = await updateUser(userId, body);
    const defined = Object.entries(body).filter(([, value]) => value !== undefined);
    const changes = defined.map(([key, value]) => `${key}=${String(value).slice(0, 40)}`).join(" ");
    const onlyStatus = defined.length === 1 && defined[0][0] === "status";
    const aksi = onlyStatus
      ? user.status === "aktif"
        ? "user.approve"
        : user.status === "blokir"
          ? "user.reject"
          : "user.update"
      : "user.update";
    await logAdmin(guard.user, aksi, {
      targetType: "user",
      targetId: userId,
      detail: `${user.email} ${changes}`,
    });
    return NextResponse.json({ user });
  } catch (err) {
    if (err instanceof AdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
