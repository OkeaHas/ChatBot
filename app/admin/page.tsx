import AdminPanel from "@/components/admin/admin-panel";

// Halaman dirender statis; cek sesi + role admin dilakukan di klien lewat /api/auth/me.
// Semua API admin tetap dijaga adminGuard di server.
export default function AdminPage() {
  return <AdminPanel />;
}
