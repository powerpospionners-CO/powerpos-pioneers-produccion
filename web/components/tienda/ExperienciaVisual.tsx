'use client';
import { useEffect } from 'react';

/** Mejora progresiva: el contenido siempre existe y no se secuestra el desplazamiento. */
export default function ExperienciaVisual() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.figma-store');
    if (!root) return;
    const preferencia = matchMedia('(prefers-reduced-motion: reduce)');
    let observer: IntersectionObserver | undefined;
    let raf = 0;
    const limpiar = () => {
      observer?.disconnect();
      root.querySelectorAll('[data-revelar]').forEach(el => el.removeAttribute('data-revelar'));
    };
    const iniciar = () => {
      limpiar();
      if (preferencia.matches || !('IntersectionObserver' in window)) return;
      observer = new IntersectionObserver(entries => entries.forEach(e => {
        if (e.isIntersecting) { e.target.setAttribute('data-revelar', 'visible'); observer?.unobserve(e.target); }
      }), { rootMargin: '0px 0px 40px 0px', threshold: 0.05 });
      root.querySelectorAll<HTMLElement>('.section, .about-section, .contact-section').forEach(el => {
        // Nunca ocultar lo que el visitante ya está leyendo.
        if (el.getBoundingClientRect().top > innerHeight) el.dataset.revelar = 'pendiente';
        observer?.observe(el);
      });
    };
    const actualizar = () => {
      raf = 0;
      const recorrido = document.documentElement.scrollHeight - innerHeight;
      root.style.setProperty('--lectura', String(recorrido > 0 ? Math.min(1, Math.max(0, scrollY / recorrido)) : 0));
      const hero = root.querySelector('.hero');
      const desplazamiento = hero && !preferencia.matches && innerWidth > 900 ? Math.max(-16, Math.min(16, -hero.getBoundingClientRect().top * .035)) : 0;
      root.style.setProperty('--hero-desplazamiento', `${desplazamiento}px`);
    };
    const scroll = () => { if (!raf) raf = requestAnimationFrame(actualizar); };
    iniciar(); actualizar();
    addEventListener('scroll', scroll, { passive: true });
    preferencia.addEventListener('change', iniciar);
    return () => { limpiar(); cancelAnimationFrame(raf); removeEventListener('scroll', scroll); preferencia.removeEventListener('change', iniciar); root.style.removeProperty('--hero-desplazamiento'); };
  }, []);
  return <div className="store-reading-progress" aria-hidden="true" />;
}
