'use client';

import { ClipboardList } from 'lucide-react';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import ConteoFisico from '@/components/ConteoFisico';
import { useAuthStore } from '@/store/authStore';

export default function ConteoInventarioPage() {
  const rol = useAuthStore((s) => s.usuario?.rol);
  return <AuthGuard>
    <Navbar />
    <main className="mx-auto max-w-2xl space-y-4 p-4 text-white">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><ClipboardList className="text-orange-300" /> Contar inventario</h1>
        <p className="text-sm text-gray-400">Cuenta desde el celular, zona por zona. Cada cantidad se guarda al instante.</p>
      </header>
      <ConteoFisico supervisor={rol === 'ADMIN_EMPRESA' || rol === 'GERENTE'} />
    </main>
  </AuthGuard>;
}
