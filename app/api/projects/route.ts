import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth";
import { createProject, listProjects } from "@/src/server/project-store";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });
  try {
    const projects = await listProjects(user.id);
    return NextResponse.json({ projects });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat proyek." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Belum login." }, { status: 401 });

  let body: { nama?: string; deskripsi?: string; instruksi?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body tidak valid." }, { status: 400 });
  }

  const nama = (body.nama ?? "").trim();
  if (!nama) return NextResponse.json({ error: "Nama proyek wajib diisi." }, { status: 400 });

  try {
    const id = await createProject(user.id, {
      nama,
      deskripsi: body.deskripsi ?? "",
      instruksi: body.instruksi ?? "",
    });
    const projects = await listProjects(user.id);
    const project = projects.find((p) => p.id === id) ?? null;
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal membuat proyek." },
      { status: 500 },
    );
  }
}
