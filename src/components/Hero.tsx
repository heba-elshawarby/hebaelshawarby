import React, { useState, useEffect } from 'react';
import { Search, X, Bell, Check, Heart, ArrowLeft } from 'lucide-react';
import { getPharmacyLogo } from '../services/api';
import { DEFAULT_PHARMACY_LOGO } from '../constants/logo';
import { VoiceSearchButton } from './VoiceSearchButton';

interface HeroProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: () => void;
  onOpenRequestMissing?: () => void;
}

export const Hero: React.FC<HeroProps> = ({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onOpenRequestMissing
}) => {
  const [logoUrl, setLogoUrl] = useState<string>(() => getPharmacyLogo() || DEFAULT_PHARMACY_LOGO);

  useEffect(() => {
    const handleLogoUpdate = (e: any) => {
      setLogoUrl(e.detail || getPharmacyLogo() || DEFAULT_PHARMACY_LOGO);
    };
    window.addEventListener('pharmacy_logo_updated', handleLogoUpdate);
    return () => window.removeEventListener('pharmacy_logo_updated', handleLogoUpdate);
  }, []);

  return (
    <section className="relative mt-3 mb-6 bg-[#f8fbff] border border-blue-100/90 rounded-3xl p-5 sm:p-8 shadow-xs overflow-hidden">
      {/* Soft circular background accent */}
      <div className="absolute -left-16 -top-16 w-80 h-80 rounded-full bg-blue-100/40 blur-3xl pointer-events-none" />

      <div className="relative z-10 flex flex-col-reverse lg:flex-row items-center justify-between gap-6 lg:gap-10">
        {/* Left side (Desktop): Official Pharmacy Brand Emblem */}
        <div className="hidden lg:flex flex-col items-center justify-center shrink-0 w-64">
          <div className="relative">
            <div className="w-40 h-40 rounded-full bg-white border-2 border-blue-100 p-3 shadow-sm flex items-center justify-center overflow-hidden">
              <img
                src={logoUrl || DEFAULT_PHARMACY_LOGO}
                alt="شعار صيدلية د. هبه الشواربي"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap">
              <span className="bg-[#f20c69] text-white text-xs font-bold px-3 py-1 rounded-full shadow-xs flex items-center gap-1">
                <span>+</span>
                <span>صيدلية معتمدة ورسمية</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right side: Main Search & Hero Actions */}
        <div className="w-full lg:max-w-2xl text-right">
          {/* Main Title & Subtitle */}
          <div className="text-center sm:text-right mb-4">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-[#0755b8] tracking-tight mb-1">
              اطلب دواءك بسهولة وأمان
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              ابحث عن الدواء بالاسم أو المادة الفعالة أو بصوتك عبر الميكروفون
            </p>
          </div>

          {/* Search Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSearchSubmit();
            }}
            className="flex items-center gap-2 bg-white border border-slate-200/90 p-1.5 rounded-2xl shadow-xs focus-within:border-[#0755b8] focus-within:ring-2 focus-within:ring-blue-100 transition-all mb-3.5"
          >
            {/* Magenta Search Submit Button (Right in RTL layout) */}
            <button
              type="submit"
              className="bg-[#f20c69] hover:bg-[#d8085b] active:scale-95 text-white font-bold text-sm px-6 py-2.5 rounded-xl shadow-xs transition-all shrink-0 cursor-pointer"
            >
              بحث
            </button>

            {/* Voice Search */}
            <div className="flex items-center gap-1 shrink-0 px-1">
              <VoiceSearchButton
                onTranscript={(transcript) => onSearchChange(transcript)}
                onSearchSubmit={onSearchSubmit}
                size="md"
              />
            </div>

            {/* Input */}
            <div className="flex-1 flex items-center min-w-0 pr-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="ابحث باسم الدواء أو اضغط المايك وتحدث..."
                className="w-full bg-transparent border-none outline-none text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 font-medium text-right"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  title="مسح"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>


          {/* Request Missing Medicine Pill */}
          {onOpenRequestMissing && (
            <div className="flex justify-center sm:justify-start mb-3">
              <button
                type="button"
                onClick={onOpenRequestMissing}
                className="w-full sm:w-auto bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-700 hover:text-[#0755b8] text-xs font-bold py-2 px-4 rounded-xl shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5 text-amber-500" />
                <span>دواؤك غير متوفر؟ اضغط هنا لطلب توفيره وسنتواصل معك</span>
              </button>
            </div>
          )}

          {/* Quick Common Symptoms Checkbox-style Pills */}
          <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-600 mb-3 justify-center sm:justify-start">
            <span className="font-bold text-slate-500 ml-1">أعراض شائعة:</span>
            {[
              { label: 'خافض حرارة', query: 'خافض حراره' },
              { label: 'مسكن للصداع', query: 'دوا للصداع' },
              { label: 'خافض حرارة للأطفال', query: 'خافض حراره للاطفال' },
              { label: 'علاج البرد والإنفلونزا', query: 'دوا للبرد' },
              { label: 'علاج الحموضة', query: 'علاج للحموضة' },
              { label: 'مطهر معوي', query: 'مطهر معوي' }
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  onSearchChange(item.query);
                  onSearchSubmit();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0755b8] hover:text-[#0755b8] font-medium text-[11px] transition-all cursor-pointer shadow-2xs"
              >
                <span className="w-2.5 h-2.5 border border-slate-300 rounded-xs flex items-center justify-center text-[8px] text-transparent hover:text-[#0755b8]">✓</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {/* Trust Highlights Strip */}
          <div className="flex items-center gap-3 sm:gap-6 flex-wrap text-[11px] text-slate-500 font-medium justify-center sm:justify-start pt-1 border-t border-slate-200/60">
            <span className="flex items-center gap-1 text-emerald-700 font-bold">
              <Check className="w-3.5 h-3.5" />
              <span>منتجات موثوقة ومفحوصة</span>
            </span>
            <span className="flex items-center gap-1 text-blue-700 font-bold">
              <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
              <span>رعاية صيدلانية واهتمام</span>
            </span>
            <span className="flex items-center gap-1 text-indigo-700 font-bold">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>طلب سهل وتوصيل سريع</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
