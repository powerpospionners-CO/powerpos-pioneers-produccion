'use client';

import { useRouter } from 'next/navigation';
import { ArrowLeft, ChefHat } from 'lucide-react';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import FichasRecetas from '@/components/FichasRecetas';
import { useAuthStore } from '@/store/authStore';

export default function RecetasPage() {
  const router = useRouter();
  const cocinero = useAuthStore((s) => s.usuario?.rol) === 'COCINERO';
  return <AuthGuard>
    {!cocinero && <Navbar />}
    <main className="mx-auto min-h-screen max-w-6xl space-y-4 bg-gray-950 p-4 text-white">
      <header className="flex flex-wrap items-center gap-3">
        {cocinero && <button type="button" onClick={() => router.push('/cocina')} className="flex items-center gap-1 rounded-xl bg-gray-800 px-3 py-2 text-sm"><ArrowLeft size={16} /> Cocina</button>}
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><ChefHat className="text-orange-300" /> Recetas</h1>
          <p className="text-sm text-gray-400">Fichas de cada plato con foto, gramos y pasos para que todos lo preparen igual.</p>
        </div>
      </header>
      <FichasRecetas />
    </main>
  </AuthGuard>;
}
