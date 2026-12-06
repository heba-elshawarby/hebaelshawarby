import React, { useState, useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getPharmacyLogo } from '../services/api';
import { DEFAULT_PHARMACY_LOGO } from '../constants/logo';

export const BottomPwaBanner: React.FC = () => {
  const { isInstalled, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string>(() => getPharmacyLogo() || DEFAULT_PHARMACY_LOGO);

  useEffect(() => {
    const handleLogoUpdate = (e: any) => {
      setLogoUrl(e.detail || getPharmacyLogo() || DEFAULT_PHARMACY_LOGO);
    };
    window.addEventListener('pharmacy_logo_updated', handleLogoUpdate);
    return () => window.removeEventListener('pharmacy_logo_updated', handleLogoUpdate);
  }, []);

  // If already installed or dismissed, do not show
  if (isInstalled || dismissed) {
    return null;
  }

  const handleInstallClick = async () => {
    // Direct native prompt only - NO modals, NO guides, NO instructions
    try {
      await install();
    } catch (e) {
      console.warn('Install prompt error:', e);
    }
  };

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:max-w-md z-50 animate-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white/95 backdrop-blur-md border-2 border-emerald-500/40 rounded-2xl p-3 shadow-[0_8px_30px_rgba(7,85,184,0.18)] flex items-center justify-between gap-3">
        {/* Logo & Text */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-white border border-[#f3d5e2] shadow-sm flex items-center justify-center shrink-0 overflow-hidden p-0.5">
            <img
              src={logoUrl}
              alt="شعار الصيدلية"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-black text-[#0755b8] truncate flex items-center gap-1.5">
              <span>ثبّت تطبيق الصيدلية</span>
              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                مجاناً
              </span>
            </h4>
            <p className="text-[11px] text-gray-500 truncate">
              أضف الأيقونة لشاشتك لطلب أسرع
            </p>
          </div>
        </div>

        {/* Actions - Direct Install Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleInstallClick}
            className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs sm:text-sm py-2 px-3.5 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تثبيت</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            title="إغلاق"
            className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
