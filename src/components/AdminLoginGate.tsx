import React, { useState, useEffect } from 'react';
import {
  Lock,
  ShieldCheck,
  Eye,
  EyeOff,
  ArrowRight,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Crown
} from 'lucide-react';
import {
  fetchAdminAuthState,
  saveInitialAdminPasswords,
  authenticateAdminPassword,
  AdminAuthConfig
} from '../services/adminAuth';
import { AdminRole } from '../types';
import { getPharmacyLogo } from '../services/api';
import { DEFAULT_PHARMACY_LOGO } from '../constants/logo';

interface AdminLoginGateProps {
  onAuthenticated: (role: AdminRole) => void;
  onExitToCustomer: () => void;
}

export const AdminLoginGate: React.FC<AdminLoginGateProps> = ({
  onAuthenticated,
  onExitToCustomer
}) => {
  const [loading, setLoading] = useState(true);
  const [authConfig, setAuthConfig] = useState<AdminAuthConfig | null>(null);
  const [logoUrl] = useState<string>(() => getPharmacyLogo() || DEFAULT_PHARMACY_LOGO);

  // Login state
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // First-time setup state
  const [ownerPass, setOwnerPass] = useState('');
  const [confirmOwnerPass, setConfirmOwnerPass] = useState('');
  const [pharmacistPass, setPharmacistPass] = useState('');
  const [showOwnerPass, setShowOwnerPass] = useState(false);
  const [showPharmPass, setShowPharmPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const cfg = await fetchAdminAuthState();
        if (mounted) setAuthConfig(cfg);
      } catch {
        if (mounted) setErrorMsg('تعذر التحقق من إعدادات الحماية. تأكد من الاتصال بالإنترنت.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await authenticateAdminPassword(loginPassword);
      if (res.ok && res.role) {
        setLoginPassword('');
        onAuthenticated(res.role);
      } else {
        if (res.needsSetup) {
          setAuthConfig(null);
        }
        setErrorMsg(res.error || 'كلمة المرور غير صحيحة.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء التحقق من كلمة المرور.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanOwner = ownerPass.trim();
    const cleanConfirm = confirmOwnerPass.trim();
    const cleanPharm = pharmacistPass.trim();

    if (cleanOwner.length < 6) {
      setErrorMsg('يجب أن تتكون كلمة مرور الإدارة من 6 أحرف أو أرقام على الأقل.');
      return;
    }
    if (cleanOwner !== cleanConfirm) {
      setErrorMsg('كلمة المرور وتأكيدها غير متطابقتين.');
      return;
    }
    if (cleanPharm && cleanPharm.length < 4) {
      setErrorMsg('كلمة مرور الصيدلي (إن وُجدت) يجب أن تكون 4 أحرف أو أرقام على الأقل.');
      return;
    }
    if (cleanPharm && cleanPharm === cleanOwner) {
      setErrorMsg('يجب أن تختلف كلمة مرور الصيدلي عن كلمة مرور صاحب الصيدلية.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await saveInitialAdminPasswords(cleanOwner, cleanPharm || undefined);
      setAuthConfig(saved);
      onAuthenticated('owner');
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر حفظ كلمة المرور. يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f0f4f9] flex items-center justify-center p-4" dir="rtl">
        <div className="bg-white border border-[#dce9f8] rounded-3xl p-8 max-w-md w-full text-center shadow-xl">
          <RefreshCw className="w-10 h-10 text-[#0755b8] animate-spin mx-auto mb-3" />
          <p className="text-sm font-bold text-[#102a43]">جاري التحقق من حماية لوحة الإدارة...</p>
        </div>
      </div>
    );
  }

  const isConfigured = Boolean(authConfig && authConfig.has_custom_owner);

  return (
    <div className="min-h-screen bg-[#0b2540] flex items-center justify-center p-4" dir="rtl">
      <div className="bg-white w-full max-w-md rounded-3xl p-6 sm:p-8 shadow-2xl border border-[#dce9f8]">
        {/* Pharmacy Logo & Header */}
        <div className="text-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-[#f5f9ff] border border-[#dce9f8] mx-auto flex items-center justify-center p-1.5 mb-3 shadow-sm overflow-hidden">
            <img src={logoUrl} alt="شعار الصيدلية" className="w-full h-full object-contain" />
          </div>

          {isConfigured ? (
            <>
              <div className="inline-flex items-center gap-1.5 bg-[#eaf4ff] text-[#0755b8] text-xs font-black px-3 py-1 rounded-full mb-2">
                <Lock className="w-3.5 h-3.5" />
                <span>منطقة محمية للإدارة فقط</span>
              </div>
              <h1 className="text-xl font-black text-[#102a43]">دخول لوحة تحكم الإدارة</h1>
              <p className="text-xs text-[#47658a] mt-1">
                أدخل كلمة المرور الخاصة بك للوصول إلى إدارة المخزون والطلبات
              </p>
            </>
          ) : (
            <>
              <div className="inline-flex items-center gap-1.5 bg-[#fef3c7] text-[#92400e] text-xs font-black px-3 py-1 rounded-full mb-2">
                <Crown className="w-3.5 h-3.5" />
                <span>إعداد الحماية لأول مرة</span>
              </div>
              <h1 className="text-xl font-black text-[#102a43]">إنشاء كلمة مرور لوحة الإدارة</h1>
              <p className="text-xs text-[#47658a] mt-1 leading-relaxed">
                أنشئ كلمة مرور خاصة بك لحماية صفحة الإدارة ومنع أي شخص آخر من الدخول إليها.
              </p>
            </>
          )}
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-[#fff1f2] border border-[#fecdd3] rounded-2xl text-xs font-bold text-[#be123c] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isConfigured ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#102a43] mb-1.5">
                كلمة مرور لوحة الإدارة
              </label>
              <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-3 py-2.5 bg-[#f8fafc] focus-within:border-[#0755b8] focus-within:bg-white transition-all">
                <KeyRound className="w-4 h-4 text-[#0755b8] shrink-0" />
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور..."
                  className="w-full text-sm outline-none bg-transparent"
                  dir="ltr"
                  autoFocus
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  className="text-gray-400 hover:text-gray-700 cursor-pointer p-1"
                  aria-label={showLoginPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#0755b8] hover:bg-[#06479b] disabled:opacity-60 text-white font-black py-3 rounded-xl shadow-md text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              <span>{submitting ? 'جاري التحقق...' : 'دخول لوحة الإدارة'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleInitialSetupSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#102a43] mb-1.5">
                كلمة مرور صاحب الصيدلية <span className="text-[#e11d48]">*</span>
              </label>
              <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-3 py-2.5 bg-[#f8fafc] focus-within:border-[#0755b8] focus-within:bg-white">
                <Lock className="w-4 h-4 text-[#0755b8] shrink-0" />
                <input
                  type={showOwnerPass ? 'text' : 'password'}
                  value={ownerPass}
                  onChange={(e) => setOwnerPass(e.target.value)}
                  placeholder="6 أحرف أو أرقام على الأقل"
                  className="w-full text-sm outline-none bg-transparent"
                  dir="ltr"
                  autoFocus
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowOwnerPass(!showOwnerPass)}
                  className="text-gray-400 hover:text-gray-700 cursor-pointer p-1"
                >
                  {showOwnerPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#102a43] mb-1.5">
                تأكيد كلمة مرور صاحب الصيدلية <span className="text-[#e11d48]">*</span>
              </label>
              <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-3 py-2.5 bg-[#f8fafc] focus-within:border-[#0755b8] focus-within:bg-white">
                <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                <input
                  type={showOwnerPass ? 'text' : 'password'}
                  value={confirmOwnerPass}
                  onChange={(e) => setConfirmOwnerPass(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور"
                  className="w-full text-sm outline-none bg-transparent"
                  dir="ltr"
                  required
                  minLength={6}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-gray-100">
              <label className="block text-xs font-bold text-[#102a43] mb-1">
                كلمة مرور إضافية للصيدلي المساعد (اختياري — استعراض فقط)
              </label>
              <div className="flex items-center gap-2 border border-gray-300 rounded-xl px-3 py-2 bg-[#f8fafc] focus-within:border-[#0755b8] focus-within:bg-white">
                <KeyRound className="w-4 h-4 text-gray-500 shrink-0" />
                <input
                  type={showPharmPass ? 'text' : 'password'}
                  value={pharmacistPass}
                  onChange={(e) => setPharmacistPass(e.target.value)}
                  placeholder="اتركه فارغاً إذا لم تكن بحاجة إليه"
                  className="w-full text-sm outline-none bg-transparent"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => setShowPharmPass(!showPharmPass)}
                  className="text-gray-400 hover:text-gray-700 cursor-pointer p-1"
                >
                  {showPharmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-gray-500 mt-1">
                يمكنك تعديل كلمات المرور في أي وقت من تبويب «شعار وإعدادات الصيدلية».
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white font-black py-3 rounded-xl shadow-md text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              <span>{submitting ? 'جاري الحفظ...' : 'حفظ كلمة المرور والدخول للوحة الإدارة'}</span>
            </button>
          </form>
        )}

        <div className="mt-5 pt-4 border-t border-gray-100 text-center">
          <button
            type="button"
            onClick={onExitToCustomer}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#47658a] hover:text-[#0755b8] cursor-pointer transition-colors"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>العودة إلى متجر العملاء</span>
          </button>
        </div>
      </div>
    </div>
  );
};
