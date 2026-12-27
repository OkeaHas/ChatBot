import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { deleteProject, getProject, updateProject } from "@/src/server/project-store";

interface Ctx {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Ctx) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  const { id } = await params;
  const projectId = Number(id);
  if (!Number.isFinite(projectId)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const project = await getProject(user.id, projectId);
  if (!project) return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ project });
}

export async function PATCH(request: Request, { params }: Ctx) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  const { id } = await params;
  const projectId = Number(id);
  if (!Number.isFinite(projectId)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  let body: { nama?: string; deskripsi?: string; instruksi?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const ok = await updateProject(user.id, projectId, body);
  if (!ok) return NextResponse.json({ error: "Tidak ada perubahan / proyek tidak ditemukan." }, { status: 404 });
  const project = await getProject(user.id, projectId);
  return NextResponse.json({ project });
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  const { id } = await params;
  const projectId = Number(id);
  if (!Number.isFinite(projectId)) return NextResponse.json({ error: "ID tidak valid." }, { status: 400 });

  const ok = await deleteProject(user.id, projectId);
  if (!ok) return NextResponse.json({ error: "Proyek tidak ditemukan." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
