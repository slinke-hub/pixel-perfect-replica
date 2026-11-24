import { createFileRoute } from '@tanstack/react-router';
import { Steps,StartBand } from '@/features/events/inspiration';
import { meta } from '@/features/events/model';
export const Route=createFileRoute('/how-it-works')({head:()=>meta('How it works','Turn your event details into three personalized styling concepts and a décor checklist.'),component:()=> <><Steps/><StartBand/></>});
