import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';
import { MorphGallery } from '@/components/ui/morph-gallery';
import { gallery } from '@/lib/gallery';

export function GalleryGrid({ category = 'Todos', preview = false }: { category?: string; preview?: boolean }) {
  const filtered = useMemo(
    () => gallery.filter((item) => category === 'Todos' || item.category === category).slice(0, preview ? 4 : 8),
    [category, preview],
  );

  const items = useMemo(
    () => filtered.map((item) => ({
      src: item.src,
      alt: `Tatuagem autoral: ${item.title}`,
      title: item.title,
      caption: `${item.category} · REIZA TATTOO`,
    })),
    [filtered],
  );

  if (items.length === 0) {
    return <div className="empty-state"><p>Nenhum trabalho encontrado nesta categoria.</p></div>;
  }

  return <MorphGallery items={items} tint="#171717" duration={1.05} spread={0.58} className="reiza-morph-gallery" />;
}

export function GalleryPreview() {
  return (
    <section className="section portfolio">
      <div className="section-heading">
        <div>
          <span className="eyebrow">UM POUCO DO MEU UNIVERSO</span>
          <h2>Traços que contam<br/><em>histórias.</em></h2>
        </div>
        <div className="section-aside">
          <p>Da delicadeza do fine line à intensidade do preto.<br/>Cada trabalho, uma expressão única.</p>
          <Link to="/galeria" className="text-link">Explorar todos os trabalhos <ArrowUpRight size={18}/></Link>
        </div>
      </div>
      <GalleryGrid preview />
    </section>
  );
}
