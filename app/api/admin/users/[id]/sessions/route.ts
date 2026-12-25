import { NextResponse } from "next/server";
import { AdminError, logAdmin, revokeSessions } from "@/src/server/admin-store";
import { adminGuard, dbFail, originFail } from "@/src/server/http";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: Request, { params }: Ctx) {
  const guard = await adminGuard();
  if ("response" in guard) return guard.response;
  const cross = originFail(request);
  if (cross) return cross;

  const { id } = await params;
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });
  }

  try {
    const dihapus = await revokeSessions(userId);
    await logAdmin(guard.user, "user.sessions_revoke", {
      targetType: "user",
      targetId: userId,
      detail: `${dihapus} sesi dicabut`,
    });
    return NextResponse.json({ ok: true, dihapus });
  } catch (err) {
    if (err instanceof AdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
