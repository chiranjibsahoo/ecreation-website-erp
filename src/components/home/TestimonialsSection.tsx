import React from 'react';
import { Star, Quote } from 'lucide-react';
import { FadeIn } from '@/components/animations/FadeIn';

export const TestimonialsSection = () => {
  const testimonials = [
    {
      name: 'Rajeshwar Patel',
      role: 'Managing Director',
      company: 'Duragrit Vitrified Pvt. Ltd.',
      location: 'Morbi, Gujarat',
      quote:
        'Earlier our staff spent hours every evening verifying dealer QR coupons and tallying GST dispatch sheets manually. Ecreation built our live QR Inventory & Admin ERP with automated contractor UPI payouts — duplicate claims dropped to zero and factory tracking runs smoothly on mobile.',
      rating: 5
    },
    {
      name: 'Sandeep Kulshreshtha',
      role: 'Trustee & Operations Head',
      company: 'NSFS Multi-Campus Schools',
      location: 'Delhi-NCR',
      quote:
        'Managing fee ledgers, biometric attendance, and parent notices across six branches was always chaotic during admissions. After migrating our old Excel and Tally records into Ecreation’s cloud ERP, accounts reconcile cleanly every day and parents receive instant digital receipts.',
      rating: 5
    },
    {
      name: 'Ananya Deshmukh',
      role: 'Director & Co-Founder',
      company: 'Katyayni Commerce & RWA Portals',
      location: 'Noida, Uttar Pradesh',
      quote:
        'The best part about working with Ecreation IT Solution is how practical and responsive their team is. From our high-speed Next.js website and RWA monthly audit dashboard to SEO and instant enquiry alerts, they delivered exactly what our business needed — on budget and right on schedule.',
      rating: 5
    }
  ];

  return (
    <section id="testimonials" className="py-16 sm:py-24 bg-white dark:bg-stone-950 border-t border-stone-200/80 dark:border-stone-800 overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16 space-y-4">
          <FadeIn>
            <span className="text-xs font-bold uppercase tracking-widest text-amber-900 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-1 rounded-full border border-amber-300/80">
              Client Endorsements • Verified India Deliveries
            </span>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-stone-950 dark:text-white mt-3">
              Trusted by Indian Founders &amp; Business Leaders
            </h2>
            <p className="text-stone-600 dark:text-stone-400 text-base sm:text-lg">
              Real feedback from Indian manufacturers, institutions, and growing enterprises running on software engineered by our team.
            </p>
          </FadeIn>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          {testimonials.map((t, idx) => (
            <FadeIn key={t.name} delay={idx * 0.12}>
              <div className="subsection-bordered-card bg-[#FAF8F5] dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 rounded-3xl p-6 sm:p-8 shadow-xs flex flex-col justify-between h-full space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-amber-500">
                      {[...Array(t.rating)].map((_, i) => (
                        <Star key={i} className="w-4 h-4 fill-amber-500" />
                      ))}
                    </div>
                    <span className="text-[11px] font-mono font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
                      {t.location}
                    </span>
                  </div>
                  <Quote className="w-8 h-8 text-amber-600/25" />
                  <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed italic">
                    &ldquo;{t.quote}&rdquo;
                  </p>
                </div>

                <div className="pt-4 border-t border-stone-200/80 dark:border-stone-800">
                  <h3 className="text-sm font-black text-stone-950 dark:text-white">{t.name}</h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {t.role} · <span className="text-amber-800 dark:text-amber-400 font-bold">{t.company}</span>
                  </p>
                </div>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
};
