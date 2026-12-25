import { redirect } from "next/navigation";
import AdminPanel from "@/components/admin/admin-panel";
import { getSessionUser } from "@/src/server/auth";

// Halaman admin membaca cookie sesi (tidak bisa diprerender).
export const instant = false;

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "admin") redirect("/");

  return (
    <AdminPanel
      admin={{ id: String(user.id), email: user.email, nama: user.nama }}
    />
  );
}
