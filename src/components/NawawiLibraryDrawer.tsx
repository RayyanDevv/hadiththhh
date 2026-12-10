import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, CheckCircle2, Lock, X } from 'lucide-react';
import { getNawawiThematicVolumes } from '../data/nawawiForty';
import { toArabicDigits } from '../logic/manuscriptMap';

interface NawawiLibraryDrawerProps {
  open: boolean;
  masteryPct: number;
  isUnlockedNextHadith: boolean;
  onClose: () => void;
  onSelectActiveHadith: () => void;
}

export const NawawiLibraryDrawer: React.FC<NawawiLibraryDrawerProps> = ({
  open,
  masteryPct,
  isUnlockedNextHadith,
  onClose,
  onSelectActiveHadith,
}) => {
  const volumes = getNawawiThematicVolumes();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="مكتبة الأربعين النووية في أربعة مجلدات موضوعية"
      data-testid="nawawi-library-drawer"
      className="fixed inset-0 z-[100] bg-[#090b16]/82 flex justify-start"
      onClick={onClose}
    >
      <aside
        className="relative w-full max-w-md h-full bg-[#16192e] border-l border-[#f2b857]/30 shadow-[0_0_60px_rgba(6,8,18,0.88)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-4 border-b border-[#f2b857]/20 flex items-center justify-between gap-3 shrink-0 bg-[#1a1e36]">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#f2b857] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>مكتبة الأربعين النووية · {toArabicDigits(4)} مجلدات</span>
            </p>
            <h2 className="text-lg font-bold text-[#faeccb] mt-0.5 truncate">
              فهرس الأحاديث الأربعين ({toArabicDigits(2)}/{toArabicDigits(40)})
            </h2>
          </div>

          <button
            type="button"
            data-testid="close-nawawi-drawer-btn"
            aria-label="إغلاق مكتبة الأربعين النووية"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border border-[#f2b857]/20 hover:border-[#f2b857]/60 bg-[#121528] text-[#b4bad6] hover:text-[#faeccb] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="px-5 py-2.5 bg-[#121528]/80 border-b border-[#f2b857]/12 text-xs text-[#b4bad6] flex items-center justify-between gap-2 shrink-0">
          <span>إتقان حديث جبريل الحالي: {toArabicDigits(masteryPct)}٪</span>
          <span className="text-[#f2b857] font-semibold">
            {isUnlockedNextHadith ? 'اكتمل شرط ٩٠٪' : 'شرط الفتح: ٩٠٪ تسميع حر'}
          </span>
        </div>

        <div
          data-testid="nawawi-volumes-list"
          className="manuscript-scroll flex-1 overflow-y-auto px-4 py-4 space-y-5"
        >
          {volumes.map((vol) => (
            <section
              key={vol.volume}
              data-testid={`nawawi-volume-${vol.volume}`}
              aria-label={vol.title}
              className="space-y-2"
            >
              <div className="flex items-center justify-between gap-2 px-1 pb-1.5 border-b border-[#f2b857]/15">
                <h3 className="text-xs font-bold text-[#f2b857]">{vol.title}</h3>
                <span className="text-[11px] text-[#989ec2] tabular-nums">
                  {vol.subtitle}
                </span>
              </div>

              <ol className="space-y-1.5">
                {vol.hadiths.map((hadith) =>
                  hadith.isAvailableNow ? (
                    <li key={hadith.id}>
                      <button
                        type="button"
                        data-testid={`nawawi-hadith-${hadith.order}`}
                        data-hadith-status="active"
                        onClick={() => {
                          onSelectActiveHadith();
                          onClose();
                        }}
                        className="w-full text-right rounded-xl border border-[#f2b857]/65 bg-[#232748]/95 px-3.5 py-2.5 flex items-center justify-between gap-3 hover:border-[#ffe496] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-md bg-gradient-to-b from-[#ffe496] to-[#d88928] text-[#151018] text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                            {toArabicDigits(hadith.order)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#faeccb] truncate">
                              {hadith.title}
                            </div>
                            <div className="text-[11px] text-[#b4bad6] truncate">
                              {hadith.narrator}
                            </div>
                          </div>
                        </div>

                        <span className="text-[11px] font-bold text-[#ffe496] inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>نشط الآن</span>
                        </span>
                      </button>
                    </li>
                  ) : (
                    <li key={hadith.id}>
                      <div
                        data-testid={`nawawi-hadith-${hadith.order}`}
                        data-hadith-status="upcoming"
                        className="w-full text-right rounded-xl border border-[#989ec2]/12 bg-[#121528]/60 px-3.5 py-2 flex items-center justify-between gap-2.5 opacity-65 select-none"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-md bg-[#181b30] border border-[#989ec2]/20 text-[#989ec2]/80 text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                            {toArabicDigits(hadith.order)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-[#b4bad6] truncate">
                              {hadith.title}
                            </div>
                            <div className="text-[11px] text-[#989ec2]/75 truncate">
                              {hadith.narrator}
                            </div>
                          </div>
                        </div>

                        <span className="text-[11px] text-[#989ec2] inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                          <Lock className="w-3 h-3 opacity-75 shrink-0" />
                          <span>قريباً</span>
                        </span>
                      </div>
                    </li>
                  )
                )}
              </ol>
            </section>
          ))}
        </div>
      </aside>
    </div>,
    document.body
  );
};
