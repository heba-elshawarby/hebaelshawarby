import React, { useState, useRef, useEffect } from 'react';
import { Medicine } from '../types';
import { getMedicineImageUrl } from '../utils/medicineImage';
import { isMedicineDivisibleIntoStrips, normalizeMedicineClassificationAndUnits } from '../services/api';
import {
  getMedicineDepartment,
  getMedicineCategory,
  inferDefaultUnit1,
  MEDICINE_CATEGORIES,
  COSMETICS_CATEGORIES,
  MENS_CATEGORIES
} from '../utils/categories';
import {
  X,
  Camera,
  Upload,
  Save,
  CheckCircle2,
  Trash2,
  Sparkles,
  Pill,
  Building,
  DollarSign,
  Package,
  Layers,
  FileText,
  Tag,
  Copy,
  Check,
  ExternalLink
} from 'lucide-react';
import { copyToClipboard, getGoogleImagesUrl } from '../utils/clipboard';

interface MedicineDetailEditModalProps {
  isOpen: boolean;
  medicine: Medicine | null;
  onClose: () => void;
  onSave: (updatedMedicine: Medicine) => void;
}

export const MedicineDetailEditModal: React.FC<MedicineDetailEditModalProps> = ({
  isOpen,
  medicine,
  onClose,
  onSave
}) => {
  if (!isOpen || !medicine) return null;

  const [name, setName] = useState(medicine.name || '');
  const [nameAr, setNameAr] = useState(medicine.nameAr || medicine.name || '');
  const [nameEn, setNameEn] = useState(medicine.nameEn || '');
  const [active, setActive] = useState(medicine.active || '');
  const [manufacturer, setManufacturer] = useState(medicine.manufacturer || '');
  const [details, setDetails] = useState(medicine.details || '');
  const [dose, setDose] = useState(medicine.dose || '');
  const [conc, setConc] = useState(medicine.conc || '');
  const [code, setCode] = useState(medicine.code || '');
  const [barcode, setBarcode] = useState(medicine.barcode || '');
  const initialDivisible = isMedicineDivisibleIntoStrips(medicine);
  const [price, setPrice] = useState<number>(medicine.price || 0);
  const [stripPrice, setStripPrice] = useState<number>(
    initialDivisible
      ? (medicine.price2 || medicine.stripPrice || (medicine.price > 0 ? Number((medicine.price / 2).toFixed(2)) : 0))
      : 0
  );
  const [qty1, setQty1] = useState<number>(medicine.qty1 ?? medicine.qty ?? 0);
  const [unit1, setUnit1] = useState(medicine.unit1 || inferDefaultUnit1(medicine));
  const [qty2, setQty2] = useState<number>(initialDivisible ? (medicine.qty2 || 0) : 0);
  const [unit2, setUnit2] = useState(initialDivisible ? (medicine.unit2 || 'شريط') : '');
  const [imgUrl, setImgUrl] = useState<string>(medicine.img || '');
  const [previewImg, setPreviewImg] = useState<string>(
    medicine.img || getMedicineImageUrl(medicine)
  );
  const [department, setDepartment] = useState<'medicines' | 'cosmetics' | 'mens'>(() => {
    return medicine ? getMedicineDepartment(medicine) : 'medicines';
  });
  const [category, setCategory] = useState<string>(() => {
    return medicine ? (medicine.category || getMedicineCategory(medicine)) : 'all_meds';
  });
  const [isCompressing, setIsCompressing] = useState(false);
  const [copiedName, setCopiedName] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCopyName = async () => {
    const textToCopy = nameAr.trim() || name.trim() || nameEn.trim();
    if (!textToCopy) return;
    const ok = await copyToClipboard(textToCopy);
    if (ok) {
      setCopiedName(true);
      setTimeout(() => setCopiedName(false), 2400);
    }
  };

  useEffect(() => {
    if (medicine) {
      setName(medicine.name || '');
      setNameAr(medicine.nameAr || medicine.name || '');
      setNameEn(medicine.nameEn || '');
      setActive(medicine.active || '');
      setManufacturer(medicine.manufacturer || '');
      setDetails(medicine.details || '');
      setDose(medicine.dose || '');
      setConc(medicine.conc || '');
      setCode(medicine.code || '');
      setBarcode(medicine.barcode || '');
      const divisible = isMedicineDivisibleIntoStrips(medicine);
      setPrice(medicine.price || 0);
      setStripPrice(
        divisible
          ? (medicine.price2 || medicine.stripPrice || (medicine.price > 0 ? Number((medicine.price / 2).toFixed(2)) : 0))
          : 0
      );
      setQty1(medicine.qty1 ?? medicine.qty ?? 0);
      setUnit1(medicine.unit1 || inferDefaultUnit1(medicine));
      setQty2(divisible ? (medicine.qty2 || 0) : 0);
      setUnit2(divisible ? (medicine.unit2 || 'شريط') : '');
      const dept = (medicine.department as 'medicines' | 'cosmetics' | 'mens') || getMedicineDepartment(medicine);
      setDepartment(dept);
      setCategory(medicine.category || getMedicineCategory(medicine));
      const current = medicine.img || '';
      setImgUrl(current);
      setPreviewImg(current || getMedicineImageUrl(medicine));
    }
  }, [medicine]);

  const draftMedForChecks: Medicine = {
    ...medicine,
    name: name.trim() || nameAr.trim(),
    nameAr: nameAr.trim() || name.trim(),
    nameEn: nameEn.trim(),
    active: active.trim(),
    details: details.trim(),
    dose: dose.trim(),
    unit1: unit1.trim(),
    unit2: unit2.trim(),
    department,
    category
  };
  const isDivisible = isMedicineDivisibleIntoStrips(draftMedForChecks);

  const handleQuickFormSelect = (formVal: string) => {
    setDose(formVal);
    if (formVal === 'شامبو') {
      setDepartment('cosmetics');
      setCategory('hair_shampoo');
      setUnit1('زجاجة');
    } else if (formVal === 'زيت') {
      setDepartment('cosmetics');
      setCategory('oils_serum');
      setUnit1('زجاجة');
    } else if (formVal === 'كريم') {
      setDepartment('cosmetics');
      setCategory('creams_moisturizer');
      setUnit1('عبوة');
    } else if (formVal === 'غسول' || formVal === 'لوشن') {
      setDepartment('cosmetics');
      setCategory(formVal === 'لوشن' ? 'creams_moisturizer' : 'cleanser_face');
      setUnit1('زجاجة');
    } else if (formVal === 'سبراي') {
      setDepartment('cosmetics');
      setCategory('cosmetic_sprays');
      setUnit1('عبوة');
    } else if (formVal === 'شراب' || formVal === 'زجاجة') {
      setDepartment('medicines');
      setCategory('syrup');
      setUnit1('زجاجة');
    } else if (formVal === 'بخاخ' || formVal === 'نقط') {
      setDepartment('medicines');
      setCategory('drops_sprays');
      setUnit1('عبوة');
    } else if (formVal === 'أقراص' || formVal === 'كبسولات') {
      setDepartment('medicines');
      if (unit1 !== 'علبة') setUnit1('علبة');
      if (!unit2 || unit2 === 'علبة') setUnit2('شريط');
      if (stripPrice <= 0 && price > 0) setStripPrice(Number((price / 2).toFixed(2)));
    }
  };

  // Handle image upload from PC or camera with in-browser compression to keep it fast
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsCompressing(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      const src = event.target?.result as string;
      const img = new Image();
      img.src = src;
      img.onload = () => {
        // Resize and compress on canvas (max 500x500px, quality 0.8)
        const canvas = document.createElement('canvas');
        const maxDim = 500;
        let width = img.width;
        let height = img.height;

        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);
          setImgUrl(compressedDataUrl);
          setPreviewImg(compressedDataUrl);
        } else {
          setImgUrl(src);
          setPreviewImg(src);
        }
        setIsCompressing(false);
      };
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setImgUrl('');
    setPreviewImg(getMedicineImageUrl({ name, nameAr, nameEn, active, dose }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const rawUpdated: Medicine = {
      ...medicine,
      name: name.trim() || nameAr.trim(),
      nameAr: nameAr.trim() || name.trim(),
      nameEn: nameEn.trim(),
      active: active.trim(),
      manufacturer: manufacturer.trim(),
      details: details.trim(),
      dose: dose.trim(),
      conc: conc.trim(),
      code: code.trim(),
      barcode: barcode.trim(),
      price: Number(price),
      price1: Number(price),
      price2: isDivisible ? Number(stripPrice) : 0,
      stripPrice: isDivisible ? Number(stripPrice) : 0,
      qty: isDivisible ? Number(qty1) + Number(qty2) : Number(qty1),
      qty1: Number(qty1),
      unit1: unit1.trim() || inferDefaultUnit1(draftMedForChecks),
      qty2: isDivisible ? Number(qty2) : 0,
      stripStock: isDivisible ? Number(qty2) : 0,
      unit2: isDivisible ? (unit2.trim() || 'شريط') : '',
      boxStock: Number(qty1),
      boxPrice: Number(price),
      department,
      category,
      img: imgUrl.trim() || getMedicineImageUrl({ name, nameAr, nameEn, active, dose })
    };

    const updated = normalizeMedicineClassificationAndUnits(rawUpdated);
    onSave(updated);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#071b2a]/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      dir="rtl"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-2xl rounded-3xl p-5 sm:p-7 shadow-2xl relative border border-[#dce9f8] my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-100 text-[#0755b8] flex items-center justify-center font-bold shadow-xs">
              <Camera className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-black text-[#102a43]">
                تعديل صورة وبيانات الدواء
              </h3>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className="text-xs text-[#0755b8] font-bold line-clamp-1">
                  {nameAr || name || medicine.name}
                </span>
                <button
                  type="button"
                  onClick={handleCopyName}
                  className={`text-[11px] px-2 py-0.5 rounded-lg font-bold transition-all flex items-center gap-1 cursor-pointer border ${
                    copiedName
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                  }`}
                  title="نسخ اسم هذا الدواء للبحث عن صوره ولصقها 📋"
                >
                  {copiedName ? (
                    <>
                      <Check className="w-3 h-3 text-white" />
                      <span>تم النسخ! ✓</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-emerald-700" />
                      <span>نسخ الاسم</span>
                    </>
                  )}
                </button>
                <a
                  href={getGoogleImagesUrl(nameAr || name || medicine.name)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] px-2 py-0.5 rounded-lg font-bold bg-white text-blue-700 border border-blue-200 hover:bg-blue-50 flex items-center gap-1 transition-colors"
                  title="فتح بحث صور جوجل لهذا الصنف"
                >
                  <span>صور Google</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-gray-100 hover:bg-rose-50 hover:text-rose-600 text-gray-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form Content */}
        <form onSubmit={handleSubmit} className="py-4 overflow-y-auto flex-1 space-y-5">
          {/* Section 1: Medicine Photo Uploader */}
          <div className="bg-[#f8faff] border border-[#dce8f8] rounded-2xl p-4 sm:p-5">
            <label className="block text-xs font-black text-[#0755b8] mb-3 flex items-center gap-1.5">
              <Camera className="w-4 h-4" />
              <span>صورة علبة الدواء المعروضة للعملاء:</span>
            </label>

            <div className="flex items-center gap-4 sm:gap-6 flex-wrap">
              {/* Image Preview Box */}
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-white border-2 border-dashed border-blue-200 shadow-sm overflow-hidden flex items-center justify-center flex-shrink-0 p-1">
                {previewImg ? (
                  <img
                    src={previewImg}
                    alt={name}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Pill className="w-10 h-10 text-gray-300" />
                )}
                {isCompressing && (
                  <div className="absolute inset-0 bg-white/80 flex items-center justify-center text-[10px] font-bold text-[#0755b8]">
                    جاري المعالجة...
                  </div>
                )}
              </div>

              {/* Upload & Action Buttons */}
              <div className="flex-1 min-w-[200px] space-y-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileChange}
                  className="hidden"
                />

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 bg-[#0755b8] hover:bg-[#06479b] text-white text-xs font-bold px-3.5 py-2.5 rounded-xl shadow-xs transition-transform active:scale-95 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>اختر صورة من جهازك / كاميرا الموبايل 📷</span>
                  </button>

                  {imgUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="flex items-center gap-1 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2.5 rounded-xl transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف الصورة المخصصة</span>
                    </button>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] text-gray-500 font-bold">
                      أو ضع رابط صورة مباشر من الإنترنت:
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyName}
                        className="text-[10px] text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-lg font-bold flex items-center gap-1 cursor-pointer"
                        title="نسخ اسم الدواء للصق في محرك البحث"
                      >
                        <Copy className="w-2.5 h-2.5 text-emerald-700" />
                        <span>{copiedName ? 'تم النسخ!' : 'نسخ الاسم'}</span>
                      </button>
                      <a
                        href={getGoogleImagesUrl(nameAr || name || medicine.name)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-lg font-bold flex items-center gap-1"
                        title="البحث المباشر في صور Google"
                      >
                        <span>صور Google</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                  <input
                    type="url"
                    value={imgUrl.startsWith('data:') ? '' : imgUrl}
                    onChange={(e) => {
                      setImgUrl(e.target.value);
                      setPreviewImg(e.target.value || getMedicineImageUrl({ name, nameAr, nameEn, active, dose }));
                    }}
                    placeholder="https://example.com/medicine-box.jpg"
                    className="w-full text-xs border border-gray-200 rounded-xl px-3 py-2 bg-white outline-none focus:border-[#0755b8]"
                    dir="ltr"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Product Identification */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                اسم الصنف بالعربي <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="مثال: بنادول إكسترا أقراص"
                className="w-full text-xs border border-gray-200 rounded-xl p-2.5 bg-white outline-none focus:border-[#0755b8] font-bold text-[#102a43]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                الاسم بالإنجليزية (Trade Name En)
              </label>
              <input
                type="text"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Panadol Extra Tablets"
                className="w-full text-xs border border-gray-200 rounded-xl p-2.5 bg-white outline-none focus:border-[#0755b8]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                المادة الفعالة (Active Ingredient)
              </label>
              <input
                type="text"
                value={active}
                onChange={(e) => setActive(e.target.value)}
                placeholder="Paracetamol + Caffeine"
                className="w-full text-xs border border-gray-200 rounded-xl p-2.5 bg-white outline-none focus:border-[#0755b8]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-[#0755b8]" />
                <span>دواعي الاستعمال</span>
              </label>
              <input
                type="text"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="مثال: مسكن للآلام وخافض للحرارة / للصداع والبرد"
                className="w-full text-xs border border-gray-200 rounded-xl p-2.5 bg-white outline-none focus:border-[#0755b8]"
              />
            </div>
          </div>

          {/* Section: Department & Category Routing */}
          <div className="bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-pink-50/60 border border-blue-200/80 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between mb-3">
              <label className="text-xs font-black text-[#0755b8] flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-[#0755b8]" />
                <span>القسم والتصنيف (لتوجيه الصنف للقسم المخصص له في المتجر):</span>
              </label>
              <span className="text-[11px] font-bold text-gray-500">
                {department === 'mens'
                  ? '⚡ صحة وحيوية الرجل'
                  : department === 'cosmetics'
                  ? '🧴 قسم المستحضرات'
                  : '💊 قسم الأدوية'}
              </span>
            </div>

            {/* Department Selection - 3 Departments */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 mb-3.5">
              <button
                type="button"
                onClick={() => {
                  setDepartment('medicines');
                  if (!MEDICINE_CATEGORIES.some((c) => c.id === category)) {
                    setCategory('all_meds');
                  }
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  department === 'medicines'
                    ? 'bg-[#0755b8] text-white border-[#0755b8] shadow-sm ring-2 ring-blue-300'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-blue-50'
                }`}
              >
                <span>💊</span>
                <span>قسم الأدوية</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDepartment('cosmetics');
                  if (!COSMETICS_CATEGORIES.some((c) => c.id === category)) {
                    setCategory('hair_shampoo');
                  }
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  department === 'cosmetics'
                    ? 'bg-[#db2777] text-white border-[#db2777] shadow-sm ring-2 ring-pink-300'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
                }`}
              >
                <span>🧴</span>
                <span>قسم المستحضرات</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDepartment('mens');
                  if (!MENS_CATEGORIES.some((c) => c.id === category)) {
                    setCategory('mens_vitality');
                  }
                }}
                className={`py-2.5 px-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  department === 'mens'
                    ? 'bg-[#1e3a8a] text-white border-[#1e3a8a] shadow-sm ring-2 ring-indigo-300'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-indigo-50'
                }`}
              >
                <span>⚡</span>
                <span>صحة وحيوية الرجل</span>
              </button>
            </div>

            {/* Subcategory Pills */}
            <div>
              <p className="text-[11px] font-bold text-gray-600 mb-2">
                اختر التصنيف الدقيق داخل {department === 'mens' ? 'صحة وحيوية الرجل' : department === 'medicines' ? 'قسم الأدوية' : 'قسم المستحضرات'}:
              </p>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(department === 'mens' ? MENS_CATEGORIES : department === 'cosmetics' ? COSMETICS_CATEGORIES : MEDICINE_CATEGORIES).map((cat) => {
                  const isSelected = category === cat.id;
                  const selectedBgClass =
                    department === 'mens'
                      ? 'bg-[#1e3a8a] text-white border-[#1e3a8a] shadow-xs scale-105'
                      : department === 'cosmetics'
                      ? 'bg-[#db2777] text-white border-[#db2777] shadow-xs scale-105'
                      : 'bg-[#0755b8] text-white border-[#0755b8] shadow-xs scale-105';

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1 ${
                        isSelected
                          ? selectedBgClass
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 3: Pricing & Inventory */}
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
            <h4 className="text-xs font-black text-gray-800 mb-3 flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-emerald-600" />
              <span>الأسعار والكميات في المخزن:</span>
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  سعر العلبة / العبوة (ج.م) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  className="w-full text-xs border border-gray-300 rounded-xl p-2 bg-white outline-none font-bold text-[#0755b8] text-center"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  الكمية (المخزن 1)
                </label>
                <input
                  type="number"
                  min={0}
                  value={qty1}
                  onChange={(e) => setQty1(Number(e.target.value))}
                  className="w-full text-xs border border-gray-300 rounded-xl p-2 bg-white outline-none font-bold text-center"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  اسم الوحدة الكبرى
                </label>
                <input
                  type="text"
                  list="unit1-options-list"
                  value={unit1}
                  onChange={(e) => setUnit1(e.target.value)}
                  placeholder="علبة / عبوة / زجاجة / زيت..."
                  className="w-full text-xs border border-gray-300 rounded-xl p-2 bg-white outline-none text-center font-bold"
                />
                <datalist id="unit1-options-list">
                  <option value="علبة" />
                  <option value="زجاجة" />
                  <option value="عبوة" />
                  <option value="أنبوبة" />
                  <option value="شامبو" />
                  <option value="زيت" />
                  <option value="كريم" />
                  <option value="قطعة" />
                  <option value="كيس" />
                  <option value="أمبول" />
                </datalist>
              </div>

              {isDivisible ? (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      سعر الشريط (ج.م)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={stripPrice}
                      onChange={(e) => setStripPrice(Number(e.target.value))}
                      className="w-full text-xs border border-gray-300 rounded-xl p-2 bg-white outline-none font-bold text-emerald-700 text-center"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      كمية الأشرطة المنفصلة
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={qty2}
                      onChange={(e) => setQty2(Number(e.target.value))}
                      className="w-full text-xs border border-gray-300 rounded-xl p-2 bg-white outline-none font-bold text-center"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      اسم الوحدة الصغرى
                    </label>
                    <input
                      type="text"
                      list="unit2-options-list"
                      value={unit2}
                      onChange={(e) => setUnit2(e.target.value)}
                      placeholder="شريط / قرص..."
                      className="w-full text-xs border border-gray-300 rounded-xl p-2 bg-white outline-none text-center font-bold"
                    />
                    <datalist id="unit2-options-list">
                      <option value="شريط" />
                      <option value="قرص" />
                    </datalist>
                  </div>
                </>
              ) : (
                <div className="col-span-2 sm:col-span-3 bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 text-[11px] font-bold text-[#0755b8]">
                  ℹ️ خيار «الشريط» متاح للأقراص والكبسولات فقط — هذا الصنف يُباع كـ ({unit1 || 'وحدة'}) بدون شريط.
                </div>
              )}
            </div>
          </div>

          {/* Section 4: Codes & Dosage Form */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                الباركود الدولي
              </label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="622..."
                className="w-full text-xs border border-gray-200 rounded-xl p-2.5 bg-white outline-none"
                dir="ltr"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                كود الصنف الداخلي
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="101"
                className="w-full text-xs border border-gray-200 rounded-xl p-2.5 bg-white outline-none text-center"
              />
            </div>

            <div className="sm:col-span-3">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-gray-700">
                  وصف / شكل الدواء (Dosage Form):
                </label>
                <span className="text-[10px] text-gray-400">
                  (اختر من الأزرار أو اكتب وصف الصنف)
                </span>
              </div>
              <input
                type="text"
                list="dose-options-list"
                value={dose}
                onChange={(e) => setDose(e.target.value)}
                placeholder="مثال: زيت، شامبو، كريم، عبوة، أقراص، شراب..."
                className="w-full text-xs border border-gray-200 rounded-xl p-2.5 bg-white outline-none focus:border-[#0755b8] font-bold text-[#0755b8]"
              />
              <datalist id="dose-options-list">
                <option value="أقراص" />
                <option value="كبسولات" />
                <option value="زجاجة" />
                <option value="شراب" />
                <option value="شامبو" />
                <option value="سبراي" />
                <option value="بخاخ" />
                <option value="زيت" />
                <option value="كريم" />
                <option value="عبوة" />
                <option value="مرهم" />
                <option value="لوشن" />
                <option value="غسول" />
                <option value="جل" />
                <option value="نقط" />
                <option value="فوار" />
                <option value="حقن / أمبول" />
                <option value="أكياس" />
              </datalist>

              {/* Quick 1-click buttons for most requested forms */}
              <div className="flex items-center gap-1.5 flex-wrap mt-2">
                <span className="text-[10px] font-bold text-gray-400">خيارات سريعة:</span>
                {[
                  { label: '💊 أقراص', val: 'أقراص' },
                  { label: '💊 كبسولات', val: 'كبسولات' },
                  { label: '🍾 زجاجة', val: 'زجاجة' },
                  { label: '🥄 شراب', val: 'شراب' },
                  { label: '🧴 شامبو', val: 'شامبو' },
                  { label: '💨 سبراي', val: 'سبراي' },
                  { label: '🌬️ بخاخ', val: 'بخاخ' },
                  { label: '🫒 زيت', val: 'زيت' },
                  { label: '🧴 كريم', val: 'كريم' },
                  { label: '🧼 غسول', val: 'غسول' },
                  { label: '💧 نقط', val: 'نقط' },
                  { label: '✨ لوشن', val: 'لوشن' }
                ].map((item) => (
                  <button
                    key={item.val}
                    type="button"
                    onClick={() => handleQuickFormSelect(item.val)}
                    className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                      dose === item.val
                        ? 'bg-[#0755b8] text-white border-[#0755b8] shadow-xs scale-105'
                        : 'bg-white text-gray-700 hover:bg-blue-50 hover:text-[#0755b8] border-gray-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-3 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 transition-colors cursor-pointer"
            >
              إلغاء
            </button>

            <button
              type="submit"
              className="flex items-center gap-2 bg-[#0755b8] hover:bg-[#06479b] text-white text-xs sm:text-sm font-black px-6 py-2.5 rounded-xl shadow-md transition-transform active:scale-95 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ الصورة والبيانات ونشرها فوراً للعملاء ✅</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
