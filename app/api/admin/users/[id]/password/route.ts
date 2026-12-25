import { NextResponse } from "next/server";
import { AdminError, logAdmin, resetPassword } from "@/src/server/admin-store";
import { adminGuard, dbFail, originFail } from "@/src/server/http";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: Ctx) {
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
    const result = await resetPassword(userId);
    await logAdmin(guard.user, "user.password_reset", {
      targetType: "user",
      targetId: userId,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AdminError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const fail = dbFail(err);
    if (fail) return fail;
    throw err;
  }
}
