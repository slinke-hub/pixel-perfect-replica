import { createFileRoute } from '@tanstack/react-router';
import { InspirationGrid,StartBand } from '@/features/events/inspiration';
import { meta } from '@/features/events/model';
export const Route=createFileRoute('/inspiration')({head:()=>meta('Event inspiration','Explore candlelit, romantic and contemporary event styling inspiration.'),component:()=> <><section className="shell page-section"><p className="eyebrow mb-4">A WORLD OF POSSIBILITIES</p><h1 className="section-heading">Find your kind of extraordinary.</h1><p className="text-muted-foreground text-sm mt-4">A little inspiration for your next big moment.</p><InspirationGrid/></section><StartBand/></>});
