import { Link } from 'react-router-dom';
import { CalendarDays, ImageOff, MapPin } from 'lucide-react';
import { Badge, fmtDate } from './ui.jsx';

export default function ItemCard({ item }) {
  const img = item.item_images?.[0]?.url;
  return (
    <Link to={`/items/${item.id}`} className="card group fade-in block overflow-hidden !p-0 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative flex aspect-[4/3] items-center justify-center bg-slate-100 dark:bg-white/5">
        {img ? <img src={img} alt={item.title} loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="text-slate-400" />}
        <div className="absolute left-3 top-3 flex gap-1.5">
          <Badge value={item.type} tone={item.type} />{item.status !== 'active' && <Badge value={item.status} />}
        </div>
      </div>
      <div className="space-y-1.5 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-leaf-600 dark:text-leaf-300">{item.category?.name}</p>
        <h3 className="truncate font-bold group-hover:underline">{item.title}</h3>
        <p className="muted flex items-center gap-1.5"><MapPin size={14} />{item.location?.name}</p>
        <p className="muted flex items-center gap-1.5"><CalendarDays size={14} />{fmtDate(item.event_date)}</p>
      </div>
    </Link>
  );
}

export const ItemGrid = ({ items }) => (
  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{items.map((i) => <ItemCard key={i.id} item={i} />)}</div>
);
