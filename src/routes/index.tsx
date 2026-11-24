import { createFileRoute } from "@tanstack/react-router";
import { Link } from '@tanstack/react-router';
import { ArrowRight,ArrowUpRight,Sparkles,Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { images,meta } from '@/features/events/model';
import { InspirationGrid,Steps,StartBand } from '@/features/events/inspiration';

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => meta('The art of celebration','Imagine your next celebration with three personalized, photorealistic event styling concepts from WAHAJ.'),
  component: Index,
});

// IMPORTANT: Replace this placeholder. See ./README.md for routing conventions.
function Index() {
  return (
    <main>
      <section className="hero">
        <img className="hero-image" src={images[0]} alt="An elegantly styled candlelit wedding reception in a garden conservatory" fetchPriority="high" />
        <div className="shell"><div className="eyebrow flex items-center gap-2"><Sparkles className="size-3"/> A LITTLE IMAGINATION. AN EXTRAORDINARY OCCASION.</div>
          <h1>The art of<br/><em>celebration.</em></h1>
          <p className="hero-description">Your occasion deserves more than ordinary.<br/>Transform your ideas into beautifully styled events —<br className="hidden sm:block"/> imagined by AI, made uniquely yours.</p>
          <div className="flex flex-wrap gap-4 items-center"><Button asChild size="lg"><Link to="/create">Start designing your event <ArrowRight className="ml-3"/></Link></Button><Button asChild variant="ghost" size="lg" className="px-1"><Link to="/inspiration">Explore inspiration <ArrowUpRight/></Link></Button></div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 mt-7 text-[10px] text-muted-foreground"><span className="flex gap-1.5 items-center"><Check className="size-3 text-primary"/>3 personalized concepts</span><span className="flex gap-1.5 items-center"><Check className="size-3 text-primary"/>Your style. Your budget.</span><span className="flex gap-1.5 items-center"><Check className="size-3 text-primary"/>Every detail considered</span></div>
        </div>
        <div className="hero-caption"><span className="flex items-center justify-end gap-1.5 text-primary text-[9px] mb-2"><Sparkles className="size-3"/>IMAGINED WITH WAHAJ</span><p className="font-display text-xl">An evening under the stars</p><span className="text-muted-foreground text-[9px]">CLASSIC ELEGANCE · IVORY & GOLD</span></div>
      </section>
      <section className="shell inspiration"><div className="flex items-end justify-between gap-4"><div><p className="eyebrow mb-3">THE POSSIBILITIES ARE BEAUTIFUL</p><h2 className="section-heading">A glimpse of what could be.</h2></div><Link to="/inspiration" className="text-[11px] text-muted-foreground flex items-center gap-2 shrink-0 hidden sm:flex">View inspiration <ArrowUpRight className="size-3 text-primary"/></Link></div><InspirationGrid/></section>
      <Steps/><StartBand/>
    </main>
  );
}
