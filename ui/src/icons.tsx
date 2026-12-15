import type { SVGProps } from "react";

const S = (props: SVGProps<SVGSVGElement>) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" {...props} />
);

export const Icon = {
  Torii: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M3 5c6 1.3 12 1.3 18 0M5 9h14M7 7v13M17 7v13M12 9v3" /></S>,
  Shelf: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M5 4v16M9 4v16M13 5l4 15M3 20h18" /></S>,
  Bell: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" /></S>,
  Compass: (p: SVGProps<SVGSVGElement>) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></S>,
  User: (p: SVGProps<SVGSVGElement>) => <S {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></S>,
  Search: (p: SVGProps<SVGSVGElement>) => <S {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></S>,
  Back: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M15 5l-7 7 7 7" /></S>,
  Heart: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" /></S>,
  HeartFilled: (p: SVGProps<SVGSVGElement>) => <S fill="currentColor" {...p}><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" /></S>,
  Sync: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M20 7a8 8 0 0 0-14-2L4 7M4 3v4h4M4 17a8 8 0 0 0 14 2l2-2M20 21v-4h-4" /></S>,
  Download: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M12 4v11m-5-5 5 5 5-5M5 20h14" /></S>,
  Check: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="m5 12 5 5 9-10" /></S>,
  Globe: (p: SVGProps<SVGSVGElement>) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></S>,
  Play: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M7 4l12 8-12 8z" /></S>,
  Pen: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="m4 20 4-1 11-11-3-3L5 16zM14 6l3 3" /></S>,
  Clock: (p: SVGProps<SVGSVGElement>) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></S>,
  Close: (p: SVGProps<SVGSVGElement>) => <S {...p}><path d="M6 6l12 12M18 6 6 18" /></S>,
};
