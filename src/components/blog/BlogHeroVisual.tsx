import { BookOpen, Newspaper, PenLine } from 'lucide-react'

/**
 * The Blog hero's right column when there is no featured article to put there.
 *
 * It exists because the alternative was worse in both directions. Leaving the
 * column empty gives a half-blank masthead on desktop; filling it with a
 * *pretend* article would state that content exists when the request just told
 * us it does not. So this is unmistakably branded furniture — no headline, no
 * date, no author, nothing shaped like a post — that holds the composition
 * while saying nothing untrue about the archive.
 *
 * It is drawn in code rather than shipped as an asset so it costs no request
 * and cannot 404 into the very gap it is covering. An editor who wants a real
 * photograph here can set one in Content Studio; this stays the default and the
 * fallback underneath it.
 */
export function BlogHeroVisual() {
  return (
    <div
      className="relative flex min-h-[260px] w-full items-center justify-center overflow-hidden rounded-[20px] border border-brand-border sm:min-h-[300px] lg:min-h-[340px]"
      style={{ background: 'linear-gradient(135deg, #efe7fb 0%, #f7f3fd 48%, #ffffff 100%)' }}
      role="img"
      aria-label="Chuyên mục nội dung Gcalls"
    >
      {/* Soft brand wash. Decorative only, so it is hidden from assistive tech. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full opacity-60 blur-2xl"
        style={{ background: 'radial-gradient(circle, rgba(103,58,183,0.22) 0%, rgba(103,58,183,0) 70%)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-14 -left-8 h-40 w-40 rounded-full opacity-50 blur-2xl"
        style={{ background: 'radial-gradient(circle, rgba(103,58,183,0.18) 0%, rgba(103,58,183,0) 70%)' }}
      />

      <div className="relative flex flex-col items-center gap-4 px-6 text-center">
        <div className="flex items-center gap-3" aria-hidden="true">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-[0_8px_24px_rgba(103,58,183,0.16)]">
            <Newspaper size={20} className="text-brand" />
          </span>
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-[0_8px_24px_rgba(103,58,183,0.16)]">
            <BookOpen size={20} className="text-brand" />
          </span>
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-[0_8px_24px_rgba(103,58,183,0.16)]">
            <PenLine size={20} className="text-brand" />
          </span>
        </div>
        <p className="max-w-[280px] text-sm leading-relaxed text-muted-foreground">
          Kiến thức vận hành tổng đài, chăm sóc khách hàng và tăng trưởng doanh thu.
        </p>
      </div>
    </div>
  )
}
