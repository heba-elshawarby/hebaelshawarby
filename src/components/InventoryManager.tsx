import React, { useState } from 'react';
import { Medicine } from '../types';
import {
  norm,
  compact,
  saveLocalInventory,
  saveInventoryToCloud,
  recordDeletedMedicineId,
  recordDeletedMedicineIds,
  clearDeletedMedicineIds,
  fillActiveIngredientsBatch,
  forceReloadRemoteInventory,
  batchAssignMedicineImages,
  isMedicineDivisibleIntoStrips,
  normalizeMedicineClassificationAndUnits
} from '../services/api';
import { INITIAL_MEDICINES } from '../constants/sampleData';
import { ExcelImportModal } from './ExcelImportModal';
import { MedicineDetailEditModal } from './MedicineDetailEditModal';
import { AutoAssignImagesModal } from './AutoAssignImagesModal';
import { DeduplicateModal } from './DeduplicateModal';
import { detectDuplicateMedicines } from '../utils/deduplication';
import { AdminMedicineCard } from './AdminMedicineCard';
import { QuickImageModal } from './QuickImageModal';
import { MedicineAlternativesModal } from './MedicineAlternativesModal';
import { getMedicineImageUrl } from '../utils/medicineImage';
import {
  getMedicineDepartment,
  getMedicineCategory,
  getCategoryBadgeInfo,
  inferDefaultUnit1,
  MEDICINE_CATEGORIES,
  COSMETICS_CATEGORIES,
  MENS_CATEGORIES
} from '../utils/categories';
import {
  Package,
  Barcode,
  Search,
  Plus,
  Save,
  Trash2,
  Share2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Eye,
  FileSpreadsheet,
  Upload,
  Camera,
  Sparkles,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Edit3,
  Layers,
  Copy,
  Check,
  ExternalLink
} from 'lucide-react';
import { copyToClipboard, getGoogleImagesUrl } from '../utils/clipboard';

interface InventoryManagerProps {
  medicines: Medicine[];
  onUpdateMedicines: (updated: Medicine[]) => void;
  onPreviewCustomerStore?: () => void;
  adminRole?: 'owner' | 'pharmacist';
  onSwitchToOwner?: () => void;
}

export const InventoryManager: React.FC<InventoryManagerProps> = ({
  medicines,
  onUpdateMedicines,
  onPreviewCustomerStore,
  adminRole = 'owner',
  onSwitchToOwner
}) => {
  const isReadOnly = adminRole === 'pharmacist';
  // View mode: default to 'grid' to match customer storefront as requested by user
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'instock' | 'outstock'>('all');
  const [lowStockThreshold, setLowStockThreshold] = useState<number>(2);
  const [showAddBox, setShowAddBox] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [selectedMedicineForEdit, setSelectedMedicineForEdit] = useState<Medicine | null>(null);
  const [quickImageMedicine, setQuickImageMedicine] = useState<Medicine | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isAutoFillingActive, setIsAutoFillingActive] = useState(false);
  const [autoFillProgress, setAutoFillProgress] = useState<{ current: number; total: number } | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [showAutoAssignImagesModal, setShowAutoAssignImagesModal] = useState(false);
  const [isAutoAssigningImages, setIsAutoAssigningImages] = useState(false);
  const [imageAssignProgress, setImageAssignProgress] = useState<{ current: number; total: number } | null>(null);
  const [showDeduplicateModal, setShowDeduplicateModal] = useState(false);
  const [copiedMedId, setCopiedMedId] = useState<string | null>(null);
  const [selectedMedicineForAlternatives, setSelectedMedicineForAlternatives] = useState<Medicine | null>(null);

  const handleCopyMedicineName = async (nameToCopy: string, medId?: string | number, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const clean = nameToCopy?.trim();
    if (!clean) return;
    const ok = await copyToClipboard(clean);
    if (ok) {
      if (medId !== undefined) {
        setCopiedMedId(String(medId));
        setTimeout(() => setCopiedMedId(null), 2400);
      }
      setStatusMessage(`تم نسخ اسم الصنف "${clean}" بنجاح! جاهز للصق في البحث عن الصور 📋`);
      setTimeout(() => setStatusMessage(''), 3000);
    }
  };

  // Real-time duplicate detection across inventory
  const duplicateGroups = React.useMemo(() => detectDuplicateMedicines(medicines), [medicines]);
  const duplicateCount = React.useMemo(
    () => duplicateGroups.reduce((acc, g) => acc + g.duplicates.length, 0),
    [duplicateGroups]
  );

  // Editable rows state (keyed by medicine id)
  const [editedRows, setEditedRows] = useState<Record<string, Partial<Medicine>>>({});

  // New product form fields
  const [newCode, setNewCode] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newNameAr, setNewNameAr] = useState('');
  const [newNameEn, setNewNameEn] = useState('');
  const [newActive, setNewActive] = useState('');
  const [newDetails, setNewDetails] = useState('');
  const [newDose, setNewDose] = useState('');
  const [newPrice, setNewPrice] = useState<number | ''>('');
  const [newStripPrice, setNewStripPrice] = useState<number | ''>('');
  const [newQty1, setNewQty1] = useState<number>(5);
  const [newUnit1, setNewUnit1] = useState('علبة');
  const [newQty2, setNewQty2] = useState<number>(0);
  const [newUnit2, setNewUnit2] = useState('شريط');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newDepartment, setNewDepartment] = useState<'medicines' | 'cosmetics' | 'mens'>('medicines');
  const [newCategory, setNewCategory] = useState<string>('all_meds');

  // Department filter for inventory table
  const [deptFilter, setDeptFilter] = useState<'all' | 'medicines' | 'cosmetics' | 'mens'>('all');

  // Filtered medicines
  const filteredMeds = medicines.filter((m) => {
    // Stock filter
    const totalQty = (m.qty1 || 0) + (m.qty2 || 0) || m.qty || 0;
    if (stockFilter === 'instock' && totalQty <= 0) return false;
    if (stockFilter === 'outstock' && totalQty > 0) return false;

    // Department filter
    if (deptFilter !== 'all') {
      const d = getMedicineDepartment(m);
      if (d !== deptFilter) return false;
    }

    // Search query
    const query = norm(searchTerm || barcodeInput);
    if (!query) return true;

    const hay = [
      m.name,
      m.nameAr,
      m.nameEn,
      m.active,
      m.code,
      m.barcode,
      m.manufacturer
    ]
      .filter(Boolean)
      .map(norm)
      .join(' ');

    return hay.includes(query) || compact(hay).includes(compact(query));
  });

  const totalItemsCount = medicines.length;
  const inStockCount = medicines.filter((m) => ((m.qty1 || 0) + (m.qty2 || 0) || m.qty || 0) > 0).length;

  // Shortages (items <= threshold)
  const shortages = medicines.filter(
    (m) => ((m.qty1 || 0) + (m.qty2 || 0) || m.qty || 0) <= lowStockThreshold
  );

  const handleCellChange = (id: string | number, field: keyof Medicine, value: any) => {
    const key = String(id);
    setEditedRows((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value
      }
    }));
  };

  const handleSaveRow = (med: Medicine) => {
    const key = String(med.id);
    const changes = editedRows[key];
    if (!changes) return;

    const updated = medicines.map((item) => {
      if (String(item.id) === key) {
        const merged = { ...item, ...changes };
        return normalizeMedicineClassificationAndUnits(merged);
      }
      return item;
    });

    onUpdateMedicines(updated);
    saveLocalInventory(updated);

    // clear from editedRows
    setEditedRows((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });

    setStatusMessage(`تم حفظ وتحديث الصنف "${med.name}" في قاعدة بيانات الصيدلية والمخزون ✅`);
    setTimeout(() => setStatusMessage(''), 3500);
  };

  const handleDeleteRow = async (med: Medicine) => {
    if (!window.confirm(`هل أنت متأكد من حذف الصنف "${med.name}" من المخزون؟`)) return;

    const updated = medicines.filter((m) => String(m.id) !== String(med.id));
    onUpdateMedicines(updated);
    recordDeletedMedicineId(med.id);
    try {
      await saveInventoryToCloud(updated);
      setStatusMessage(`تم حذف الصنف "${med.name}" من المخزون والسحابة بنجاح 🗑️`);
    } catch {
      saveLocalInventory(updated);
      setStatusMessage(`تم حذف الصنف "${med.name}" محلياً (سيُحفظ للسحابة عند عودة الاتصال) 🗑️`);
    }
    setTimeout(() => setStatusMessage(''), 3500);
  };

  const handleQuickStockChange = (med: Medicine, deltaQty1: number, deltaQty2: number) => {
    const curQty1 = med.qty1 ?? med.qty ?? 0;
    const curQty2 = med.qty2 || 0;
    const nextQty1 = Math.max(0, curQty1 + deltaQty1);
    const nextQty2 = Math.max(0, curQty2 + deltaQty2);
    const total = nextQty1 + nextQty2;

    const updatedMed: Medicine = {
      ...med,
      qty1: nextQty1,
      boxStock: nextQty1,
      qty2: nextQty2,
      stripStock: nextQty2,
      qty: total
    };

    const updatedList = medicines.map((item) => (String(item.id) === String(med.id) ? updatedMed : item));
    onUpdateMedicines(updatedList);
    saveLocalInventory(updatedList);
  };

  const handleSaveQuickImage = (med: Medicine, newImgUrl: string) => {
    const updatedMed: Medicine = {
      ...med,
      img: newImgUrl || getMedicineImageUrl(med)
    };

    const updatedList = medicines.map((item) => (String(item.id) === String(med.id) ? updatedMed : item));
    onUpdateMedicines(updatedList);
    saveLocalInventory(updatedList);

    setStatusMessage(`تم تحديث صورة دواء "${med.name}" بنجاح ونشرها للعملاء 📷✅`);
    setTimeout(() => setStatusMessage(''), 4500);
  };

  const newMedDraft: Medicine = {
    id: 'new-draft',
    name: newNameAr.trim(),
    nameAr: newNameAr.trim(),
    nameEn: newNameEn.trim(),
    active: newActive.trim(),
    details: newDetails.trim(),
    dose: newDose.trim(),
    unit1: newUnit1,
    unit2: newUnit2,
    price: typeof newPrice === 'number' ? newPrice : 0,
    price1: typeof newPrice === 'number' ? newPrice : 0,
    price2: 0,
    qty: newQty1,
    qty1: newQty1,
    qty2: newQty2,
    department: newCategory === 'all_meds' ? undefined : newDepartment,
    category: newCategory === 'all_meds' ? undefined : newCategory
  };
  const isNewProductDivisible = isMedicineDivisibleIntoStrips(newMedDraft);

  const handleQuickNewDose = (formVal: string) => {
    setNewDose(formVal);
    if (formVal === 'شامبو') {
      setNewDepartment('cosmetics');
      setNewCategory('hair_shampoo');
      setNewUnit1('زجاجة');
    } else if (formVal === 'زيت') {
      setNewDepartment('cosmetics');
      setNewCategory('oils_serum');
      setNewUnit1('زجاجة');
    } else if (formVal === 'كريم') {
      setNewDepartment('cosmetics');
      setNewCategory('creams_moisturizer');
      setNewUnit1('عبوة');
    } else if (formVal === 'سبراي') {
      setNewDepartment('cosmetics');
      setNewCategory('cosmetic_sprays');
      setNewUnit1('عبوة');
    } else if (formVal === 'شراب' || formVal === 'زجاجة') {
      setNewDepartment('medicines');
      setNewCategory('syrup');
      setNewUnit1('زجاجة');
    } else if (formVal === 'بخاخ') {
      setNewDepartment('medicines');
      setNewCategory('drops_sprays');
      setNewUnit1('عبوة');
    } else if (formVal === 'أقراص' || formVal === 'كبسولات') {
      setNewDepartment('medicines');
      setNewUnit1('علبة');
      setNewUnit2('شريط');
    }
  };

  const handleAddNewProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNameAr.trim()) {
      alert('يرجى كتابة اسم المنتج العربي');
      return;
    }

    const p = typeof newPrice === 'number' ? newPrice : 0;
    const initialQty1 = typeof newQty1 === 'number' && newQty1 > 0 ? newQty1 : (isNewProductDivisible && newQty2 > 0 ? 0 : 5);
    const pStrip = isNewProductDivisible
      ? (typeof newStripPrice === 'number' && newStripPrice > 0 ? newStripPrice : (p > 0 ? Number((p / 2).toFixed(2)) : 0))
      : 0;
    const initialQty2 = isNewProductDivisible
      ? (typeof newQty2 === 'number' && newQty2 > 0 ? newQty2 : 0)
      : 0;
    const totalQty = initialQty1 + initialQty2;

    const resolvedDept = newCategory === 'all_meds' ? getMedicineDepartment(newMedDraft) : newDepartment;
    const resolvedCat = newCategory === 'all_meds' ? getMedicineCategory({ ...newMedDraft, department: resolvedDept }) : newCategory;

    const rawNewMed: Medicine = {
      id: 'med-' + Date.now(),
      name: newNameAr.trim(),
      nameAr: newNameAr.trim(),
      nameEn: newNameEn.trim(),
      active: newActive.trim(),
      price: p,
      price1: p,
      price2: pStrip,
      boxPrice: p,
      boxStock: initialQty1,
      stripPrice: pStrip,
      stripStock: initialQty2,
      qty: totalQty,
      qty1: initialQty1,
      qty2: initialQty2,
      unit1: newUnit1 || inferDefaultUnit1(newMedDraft),
      unit2: isNewProductDivisible ? (newUnit2 || 'شريط') : '',
      details: newDetails.trim(),
      dose: newDose.trim(),
      code: newCode.trim(),
      barcode: newBarcode.trim(),
      department: resolvedDept,
      category: resolvedCat,
      img: newImageUrl.trim() || getMedicineImageUrl({ name: newNameAr.trim(), nameEn: newNameEn.trim(), active: newActive.trim(), dose: newDose.trim() })
    };

    const newMed = normalizeMedicineClassificationAndUnits(rawNewMed);
    const updated = [newMed, ...medicines];
    onUpdateMedicines(updated);
    saveInventoryToCloud(updated).catch(() => {
      saveLocalInventory(updated);
    });

    // Reset form with default 5 units for next item
    setNewCode('');
    setNewBarcode('');
    setNewNameAr('');
    setNewNameEn('');
    setNewActive('');
    setNewDetails('');
    setNewDose('');
    setNewPrice('');
    setNewStripPrice('');
    setNewQty1(5);
    setNewQty2(0);
    setNewImageUrl('');
    setNewDepartment('medicines');
    setNewCategory('all_meds');
    setShowAddBox(false);

    setStatusMessage(`تمت إضافة الدواء الجديد "${newMed.name}" بنجاح وحفظه في السحابة! ✅`);
    setTimeout(() => setStatusMessage(''), 4500);
  };

  const outOfStockItems = medicines.filter(
    (m) => ((m.qty1 || 0) + (m.qty2 || 0) || m.qty || 0) <= 0
  );

  const handleDeleteAllOutOfStock = async () => {
    if (outOfStockItems.length === 0) {
      alert('لا توجد أصناف منتهية أو غير متوفرة في المخزون حالياً.');
      return;
    }
    if (
      window.confirm(
        `هل تريد بالتأكيد حذف ${outOfStockItems.length} صنف غير متوفر نهائياً من المخزون؟`
      )
    ) {
      const remaining = medicines.filter(
        (m) => ((m.qty1 || 0) + (m.qty2 || 0) || m.qty || 0) > 0
      );
      onUpdateMedicines(remaining);
      const deletedIds = outOfStockItems.map((item) => item.id);
      recordDeletedMedicineIds(deletedIds);
      try {
        await saveInventoryToCloud(remaining);
      } catch {
        saveLocalInventory(remaining);
      }
      setStatusMessage(`تم حذف ${outOfStockItems.length} صنف غير متوفر من المخزون بنجاح 🗑️`);
      setTimeout(() => setStatusMessage(''), 3500);
    }
  };

  const handleResetToDefault = async () => {
    if (window.confirm('هل تريد استعادة بيانات مخزون الصيدلية الافتراضية؟')) {
      clearDeletedMedicineIds();
      onUpdateMedicines(INITIAL_MEDICINES);
      try {
        await saveInventoryToCloud(INITIAL_MEDICINES);
      } catch {
        saveLocalInventory(INITIAL_MEDICINES);
      }
      setStatusMessage('تمت استعادة مخزون الصيدلية الافتراضي.');
      setTimeout(() => setStatusMessage(''), 3000);
    }
  };

  const handleImportMedicines = async (importedMeds: Medicine[], mode: 'merge' | 'replace') => {
    let updatedList: Medicine[];

    if (mode === 'replace') {
      updatedList = importedMeds;
      clearDeletedMedicineIds();
    } else {
      // Merge: Match ONLY on valid real barcode (>=5 chars) or valid item code
      const barcodeIndex = new Map<string, number>();
      const codeIndex = new Map<string, number>();
      const exactNameIndex = new Map<string, number>();

      updatedList = [...medicines];

      updatedList.forEach((m, idx) => {
        const b = m.barcode?.trim();
        if (b && b.length >= 5 && b !== '0') {
          barcodeIndex.set(b, idx);
        }
        const c = m.code?.trim();
        if (c && c !== '0' && c !== '-') {
          codeIndex.set(c, idx);
        }
        if (m.name && m.name.trim().length >= 3) {
          exactNameIndex.set(norm(m.name), idx);
        }
      });

      importedMeds.forEach((newMed) => {
        let matchIdx = -1;

        // 1. Try real barcode (at least 5 characters, not 0)
        const newB = newMed.barcode?.trim();
        if (newB && newB.length >= 5 && newB !== '0' && barcodeIndex.has(newB)) {
          matchIdx = barcodeIndex.get(newB)!;
        }
        // 2. Try unique item code
        else if (newMed.code && newMed.code !== '0' && codeIndex.has(newMed.code)) {
          matchIdx = codeIndex.get(newMed.code)!;
        }
        // 3. Try exact full name
        else if (newMed.name && exactNameIndex.has(norm(newMed.name))) {
          matchIdx = exactNameIndex.get(norm(newMed.name))!;
        }

        if (matchIdx >= 0) {
          // Update existing medicine price & stock
          const old = updatedList[matchIdx];
          updatedList[matchIdx] = {
            ...old,
            ...newMed,
            price: newMed.price > 0 ? newMed.price : old.price,
            price1: newMed.price1 > 0 ? newMed.price1 : old.price1,
            qty: newMed.qty !== undefined ? newMed.qty : old.qty,
            qty1: newMed.qty1 !== undefined ? newMed.qty1 : old.qty1,
            img: old.img || newMed.img
          };
        } else {
          // Add as a distinct new medicine
          updatedList.push(newMed);
          const newIdx = updatedList.length - 1;
          if (newB && newB.length >= 5) barcodeIndex.set(newB, newIdx);
          if (newMed.code) codeIndex.set(newMed.code, newIdx);
          if (newMed.name) exactNameIndex.set(norm(newMed.name), newIdx);
        }
      });
    }

    // Persist permanently to Firestore & IndexedDB before completing Excel import
    await saveInventoryToCloud(updatedList);
    onUpdateMedicines(updatedList);

    setStatusMessage(`تم استيراد وحفظ ${importedMeds.length} صنف بنجاح في السحابة! إجمالي المخزون الآن: ${updatedList.length} صنف ✅`);
    setTimeout(() => setStatusMessage(''), 7000);
  };

  const handleSaveDetailedMedicine = async (updated: Medicine) => {
    const newList = medicines.map((m) => (m.id === updated.id ? updated : m));
    onUpdateMedicines(newList);
    saveLocalInventory(newList);

    // Clear any pending row draft for this item
    setEditedRows((prev) => {
      const copy = { ...prev };
      delete copy[String(updated.id)];
      return copy;
    });

    setStatusMessage(`تم تحديث صورة وبيانات دواء "${updated.name}" بنجاح ونشرها للعملاء 📷✅`);
    setTimeout(() => setStatusMessage(''), 5000);
  };

  const handleSendWhatsAppShortages = () => {
    if (shortages.length === 0) {
      alert('لا توجد أصناف ناقصة أو أقل من حد التنبيه حالياً!');
      return;
    }

    let text = `*قائمة نواقص صيدلية د. هبه الشواربي*\n`;
    text += `التاريخ: ${new Date().toLocaleDateString('ar-EG')}\n`;
    text += `حد التنبيه: ${lowStockThreshold} أو أقل\n\n`;

    shortages.forEach((m, idx) => {
      const q1 = m.qty1 || 0;
      const u1 = m.unit1 || 'علبة';
      const hasStrip = isMedicineDivisibleIntoStrips(m);
      const q2 = hasStrip ? (m.qty2 || 0) : 0;
      const u2 = m.unit2 || 'شريط';
      text += `${idx + 1}. *${m.name}* (المتبقي: ${q1} ${u1}${hasStrip && q2 > 0 ? ` + ${q2} ${u2}` : ''})\n`;
    });

    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  // Count medicines without active ingredients
  const missingActiveCount = medicines.filter(
    (m) => (!m.active || !m.active.trim()) && ((m.nameAr || m.name || '').replace(/[0-9.\s\-_/]/g, '').length >= 2)
  ).length;

  const handleAutoFillActiveIngredients = async () => {
    const missingMeds = medicines.filter(
      (m) => (!m.active || !m.active.trim()) && ((m.nameAr || m.name || '').replace(/[0-9.\s\-_/]/g, '').length >= 2)
    );

    if (missingMeds.length === 0) {
      alert('جميع الأدوية المسجلة في المخزون تحتوي على مادتها الفعالة بالفعل! ✅');
      return;
    }

    if (
      !window.confirm(
        `تم العثور على ${missingMeds.length} دواء لا يحتوي على مادة فعالة.\n\nهل تريد استخراج وإدخال المواد الفعالة العلمية لها تلقائياً باستخدام الذكاء الاصطناعي الصيدلاني؟`
      )
    ) {
      return;
    }

    setIsAutoFillingActive(true);
    setAutoFillProgress({ current: 0, total: missingMeds.length });

    try {
      const BATCH_SIZE = 25;
      let updatedTotal = 0;
      let currentList = [...medicines];

      for (let i = 0; i < missingMeds.length; i += BATCH_SIZE) {
        const batch = missingMeds.slice(i, i + BATCH_SIZE);
        const results = await fillActiveIngredientsBatch(batch);

        if (Array.isArray(results) && results.length > 0) {
          const map = new Map(results.map((r) => [String(r.id), r.active]));

          currentList = currentList.map((med) => {
            const foundActive = map.get(String(med.id));
            if (foundActive && foundActive.trim()) {
              const updatedMed = { ...med, active: foundActive.trim() };
              updatedTotal++;
              return updatedMed;
            }
            return med;
          });

          onUpdateMedicines(currentList);
          saveLocalInventory(currentList);
        }

        setAutoFillProgress({
          current: Math.min(i + BATCH_SIZE, missingMeds.length),
          total: missingMeds.length
        });
      }

      setStatusMessage(`تم بنجاح إدخال المواد الفعالة لـ ${updatedTotal} دواء بالذكاء الاصطناعي الصيدلاني وحفظها! ✨💊`);
      setTimeout(() => setStatusMessage(''), 6000);
    } catch (err: any) {
      console.error('Error auto-filling active ingredients:', err);
      alert('حدث خطأ أثناء الاتصال بخدمة الذكاء الاصطناعي: ' + (err.message || ''));
    } finally {
      setIsAutoFillingActive(false);
      setAutoFillProgress(null);
    }
  };

  const handleSyncCloud = async () => {
    setIsSyncingCloud(true);
    setStatusMessage('جاري مزامنة وسحب جميع الأدوية والمواد الفعالة من قاعدة البيانات السحابية... 🔄');
    try {
      const freshMeds = await forceReloadRemoteInventory();
      onUpdateMedicines(freshMeds);
      setStatusMessage(`تمت المزامنة بنجاح! تم تحميل ${freshMeds.length} صنف بجميع المواد الفعالة المحدثة من السحابة ✅`);
      setTimeout(() => setStatusMessage(''), 5000);
    } catch (err: any) {
      console.error('Cloud sync error:', err);
      setStatusMessage('حدث خطأ أثناء المزامنة: ' + (err.message || ''));
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleAutoAssignImages = async () => {
    setIsAutoAssigningImages(true);
    setStatusMessage('جاري البحث والربط التلقائي للصور الصيدلانية عالية الجودة لجميع الأدوية وحفظها... 🖼️✨');
    try {
      const result = await batchAssignMedicineImages(medicines, (current, total) => {
        setImageAssignProgress({ current, total });
      });
      onUpdateMedicines(result.updatedMeds);
      setStatusMessage(`تم بنجاح ربط وحفظ صور صيدلانية احترافية لـ ${result.updatedCount} دواء في قاعدة البيانات السحابية! 🖼️✅`);
      setTimeout(() => setStatusMessage(''), 6000);
    } catch (err: any) {
      console.error('Failed to assign medicine images:', err);
      setStatusMessage('حدث خطأ أثناء تعيين الصور: ' + (err.message || ''));
    } finally {
      setIsAutoAssigningImages(false);
      setImageAssignProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Progress banner for active ingredients auto-fill */}
      {isAutoFillingActive && autoFillProgress && (
        <div className="bg-gradient-to-r from-indigo-900 to-purple-900 text-white p-4 rounded-2xl shadow-xl flex items-center justify-between gap-4 border border-indigo-500 animate-pulse">
          <div className="flex items-center gap-3">
            <Sparkles className="w-6 h-6 text-yellow-300 animate-spin" />
            <div>
              <div className="font-black text-sm sm:text-base">
                جاري توليد وإدخال المواد الفعالة بالذكاء الاصطناعي...
              </div>
              <div className="text-xs text-indigo-200">
                تمت معالجة {autoFillProgress.current} من أصل {autoFillProgress.total} دواء بدقة صيدلانية
              </div>
            </div>
          </div>
          <div className="text-sm font-black bg-white/20 px-3 py-1.5 rounded-xl">
            {Math.round((autoFillProgress.current / autoFillProgress.total) * 100)}%
          </div>
        </div>
      )}

      {/* Progress banner for medicine image auto-assign */}
      {isAutoAssigningImages && imageAssignProgress && (
        <div className="bg-gradient-to-r from-sky-900 to-blue-900 text-white p-4 rounded-2xl shadow-xl flex items-center justify-between gap-4 border border-sky-500 animate-pulse">
          <div className="flex items-center gap-3">
            <ImageIcon className="w-6 h-6 text-sky-300 animate-spin" />
            <div>
              <div className="font-black text-sm sm:text-base">
                جاري فحص وربط صور الأدوية والمستحضرات تلقائياً...
              </div>
              <div className="text-xs text-sky-200">
                تم ربط وتحديث {imageAssignProgress.current} من أصل {imageAssignProgress.total} صنف بصور صيدلانية واقعية
              </div>
            </div>
          </div>
          <div className="text-sm font-black bg-white/20 px-3 py-1.5 rounded-xl">
            {Math.round((imageAssignProgress.current / imageAssignProgress.total) * 100)}%
          </div>
        </div>
      )}

      {/* Duplicate items warning and quick deduplication banner */}
      {duplicateCount > 0 && !isReadOnly && (
        <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 text-white p-4 sm:p-5 rounded-2xl shadow-xl flex items-center justify-between gap-4 flex-wrap border-2 border-amber-300 animate-pulse">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center font-black flex-shrink-0 border border-white/30">
              <Layers className="w-6 h-6 text-yellow-200" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-sm sm:text-base">
                  ⚠️ تنبيه: تم كشف وجود {duplicateCount} صنف مكرر ({duplicateGroups.length} مجموعة تطابق) في مخزون الصيدلية!
                </span>
                <span className="bg-white text-red-700 text-[10px] font-black px-2 py-0.5 rounded-full shadow-2xs">
                  مطلوب فحص 🧹
                </span>
              </div>
              <p className="text-xs text-amber-100 mt-1">
                يمكنك الآن فحص تفاصيل المكررات وحذفها مع دمج كميات المخزون تلقائياً بضغطة زر واحدة لحماية كميات الصيدلية.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDeduplicateModal(true)}
            className="bg-white hover:bg-amber-50 text-gray-950 font-black text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-lg transition-transform active:scale-95 cursor-pointer flex items-center gap-2 border-2 border-amber-200 flex-shrink-0"
          >
            <Trash2 className="w-4 h-4 text-rose-600" />
            <span>فحص وحذف المكررات الآن ({duplicateCount}) 🧹</span>
          </button>
        </div>
      )}

      {/* Title & Introduction */}
      <div className="bg-white border border-[#e0ebf8] rounded-3xl p-6 sm:p-8 shadow-[0_8px_24px_rgba(7,85,184,0.06)]">
        <div className="flex items-center justify-between flex-wrap gap-4 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0755b8] text-white flex items-center justify-center font-bold">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#0755b8]">
                📦 إدارة مخزون الصيدلية
              </h2>
              <p className="text-xs sm:text-sm text-[#47658a]">
                تعديل مباشر على الأسعار والكميات والوحدات مع تنبيه النواقص ودعم قارئ الباركود.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Cloud Sync Button (Always Available) */}
            <button
              type="button"
              onClick={handleSyncCloud}
              disabled={isSyncingCloud}
              className="flex items-center gap-1.5 bg-blue-50 hover:bg-blue-100 text-[#0755b8] border border-blue-200 px-3.5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50 active:scale-95 shadow-2xs"
              title="سحب وتحديث جميع بيانات الأدوية والمواد الفعالة من قاعدة البيانات السحابية"
            >
              <RefreshCw className={`w-4 h-4 text-[#0755b8] ${isSyncingCloud ? 'animate-spin' : ''}`} />
              <span>{isSyncingCloud ? 'جاري التحديث...' : 'مزامنة السحابة 🔄'}</span>
            </button>

            {!isReadOnly ? (
              <>
                {/* AI Active Ingredients Generator Button */}
                <button
                  type="button"
                  onClick={handleAutoFillActiveIngredients}
                  disabled={isAutoFillingActive}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 border-2 border-indigo-400 bg-gradient-to-r from-indigo-600 to-purple-600 text-white hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50"
                  title="توليد واستخراج المادة الفعالة العلمية بالذكاء الاصطناعي للأدوية التي لا تحتوي على مادة فعالة"
                >
                  <Sparkles className="w-5 h-5 text-yellow-300 animate-pulse" />
                  <span>
                    {isAutoFillingActive
                      ? 'جاري المعالجة...'
                      : missingActiveCount > 0
                      ? `ملء المواد الفعالة بالذكاء الاصطناعي ✨ (${missingActiveCount})`
                      : 'المواد الفعالة مكتملة ✨'}
                  </span>
                </button>

                {/* Auto Assign Medicine Images Button */}
                <button
                  type="button"
                  onClick={() => setShowAutoAssignImagesModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 border-2 border-sky-400 bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white hover:brightness-110"
                  title="فتح أداة البحث والربط الذكي لصور الأدوية والمستحضرات وتثبيتها"
                >
                  <ImageIcon className="w-5 h-5 text-sky-200" />
                  <span>ربط صور الأصناف تلقائياً 🖼️✨</span>
                </button>

                {/* Deduplicate Button */}
                <button
                  type="button"
                  onClick={() => setShowDeduplicateModal(true)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 border-2 ${
                    duplicateCount > 0
                      ? 'border-amber-400 bg-gradient-to-r from-amber-600 via-orange-600 to-red-600 text-white animate-pulse'
                      : 'border-purple-300 bg-purple-50 hover:bg-purple-100 text-purple-800'
                  }`}
                  title="كشف الأصناف المكررة بالاسم أو الباركود وحذفها ودمج كمياتها"
                >
                  <Layers className={`w-5 h-5 ${duplicateCount > 0 ? 'text-yellow-200' : 'text-purple-600'}`} />
                  <span>
                    {duplicateCount > 0
                      ? `حذف المكررات (${duplicateCount}) 🧹`
                      : 'فحص المكررات 🔍'}
                  </span>
                </button>

                {/* Super Prominent Excel Button */}
                <button
                  type="button"
                  onClick={() => setShowExcelModal(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 border-2 border-emerald-400"
                  style={{
                    backgroundColor: '#059669',
                    backgroundImage: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                    color: '#ffffff'
                  }}
                  title="استيراد مخزون الأدوية من شيت إكسيل (Excel / CSV)"
                >
                  <FileSpreadsheet className="w-5 h-5 text-amber-300" />
                  <span>استيراد من Excel 📊</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddBox(!showAddBox)}
                  className="flex items-center gap-1.5 bg-[#1f9d72] hover:bg-[#187d5b] text-white px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة صنف جديد</span>
                </button>
                {outOfStockItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDeleteAllOutOfStock}
                    className="flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    title="حذف جميع الأصناف غير المتوفرة (الكمية 0)"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>حذف غير المتوفر ({outOfStockItems.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetToDefault}
                  className="flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  title="استعادة البيانات الأصلية"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span className="hidden sm:inline">إرجاع الأصل</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-3 py-2 rounded-xl font-bold flex items-center gap-1.5">
                  <span>🔒</span>
                  <span>وضع الصيدلي (استعراض فقط - الإضافة والحذف والتعديل لصاحب الصيدلية)</span>
                </span>
                {onSwitchToOwner && (
                  <button
                    type="button"
                    onClick={onSwitchToOwner}
                    className="bg-[#0755b8] hover:bg-[#06479b] text-white text-xs font-bold px-3 py-2 rounded-xl transition-all shadow-xs cursor-pointer"
                  >
                    👑 دخول صاحب الصيدلية
                  </button>
                )}
              </div>
            )}
            {onPreviewCustomerStore && (
              <button
                type="button"
                onClick={onPreviewCustomerStore}
                className="flex items-center gap-1.5 bg-[#0755b8]/10 hover:bg-[#0755b8]/20 text-[#0755b8] border border-[#0755b8]/20 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer"
                title="معاينة ظهور الأدوية في واجهة العملاء"
              >
                <Eye className="w-4 h-4" />
                <span>معاينة واجهة العميل</span>
              </button>
            )}
          </div>
        </div>

        {/* Prominent Excel Import Hero Banner - Only for Owner */}
        {!isReadOnly && (
          <div
            onClick={() => setShowExcelModal(true)}
            className="mt-4 p-4 sm:p-5 rounded-2xl border-2 border-emerald-400 bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-700 text-white shadow-lg flex items-center justify-between gap-4 flex-wrap cursor-pointer hover:shadow-xl hover:brightness-105 transition-all group"
            role="button"
            tabIndex={0}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white text-emerald-700 flex items-center justify-center shadow-md flex-shrink-0 group-hover:scale-110 transition-transform">
                <FileSpreadsheet className="w-7 h-7 text-emerald-600" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm sm:text-base font-black tracking-wide">
                    📊 استيراد ورفع شيت إكسيل (Excel) لمخزون الصيدلية
                  </span>
                  <span className="bg-amber-400 text-gray-900 text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs">
                    جديد ⚡
                  </span>
                </div>
                <p className="text-xs text-emerald-100 mt-1">
                  اضغط هنا لرفع ملف الإكسيل بجميع الأدوية والأسعار والكميات دفعة واحدة في ثوانٍ!
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowExcelModal(true);
              }}
              className="bg-white hover:bg-emerald-50 text-emerald-800 font-black text-xs sm:text-sm px-5 py-2.5 rounded-xl shadow-md transition-transform active:scale-95 flex items-center gap-2 flex-shrink-0 border-2 border-emerald-200"
            >
              <Upload className="w-4 h-4 text-emerald-600" />
              <span>اضغط هنا لرفع ملف الإكسيل 📁</span>
            </button>
          </div>
        )}

        {/* Barcode Scanner row */}
        <div className="mt-4 p-3.5 bg-[#f6fafe] border border-[#dcecff] rounded-2xl flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[240px] flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-2xs">
            <Barcode className="w-5 h-5 text-gray-400" />
            <input
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="📷 امسح أو اكتب الباركود الدولي هنا..."
              className="w-full bg-transparent border-none outline-none text-xs sm:text-sm"
              dir="ltr"
            />
          </div>
          <span className="text-xs text-gray-500 font-medium">
            يدعم أجهزة الباركود USB والمسح السريع تلقائياً.
          </span>
        </div>

        {/* Search & Stock Filter Toolbar */}
        <div className="mt-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex-1 min-w-[240px] flex items-center gap-2 bg-[#f4f7fc] border border-gray-200 rounded-xl px-3 py-2">
            <Search className="w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ابحث بالاسم، المادة الفعالة، الكود، الشركة..."
              className="w-full bg-transparent border-none outline-none text-xs sm:text-sm"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Department Filter Pills */}
            <div className="flex items-center gap-1 bg-blue-50/80 p-1 rounded-xl text-xs font-bold border border-blue-100 flex-wrap">
              <button
                type="button"
                onClick={() => setDeptFilter('all')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  deptFilter === 'all' ? 'bg-[#0755b8] text-white shadow-2xs' : 'text-[#0755b8] hover:bg-white'
                }`}
              >
                🌟 كل الأقسام
              </button>
              <button
                type="button"
                onClick={() => setDeptFilter('medicines')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  deptFilter === 'medicines' ? 'bg-[#0755b8] text-white shadow-2xs' : 'text-gray-700 hover:bg-white'
                }`}
              >
                💊 قسم الأدوية
              </button>
              <button
                type="button"
                onClick={() => setDeptFilter('cosmetics')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  deptFilter === 'cosmetics' ? 'bg-[#db2777] text-white shadow-2xs' : 'text-gray-700 hover:bg-white'
                }`}
              >
                🧴 قسم المستحضرات
              </button>
              <button
                type="button"
                onClick={() => setDeptFilter('mens')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  deptFilter === 'mens' ? 'bg-[#1e3a8a] text-white shadow-2xs' : 'text-gray-700 hover:bg-white'
                }`}
              >
                ⚡ صحة وحيوية الرجل
              </button>
            </div>

            <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  stockFilter === 'all' ? 'bg-white text-[#0755b8] shadow-2xs' : 'text-gray-600'
                }`}
              >
                الكل
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('instock')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  stockFilter === 'instock' ? 'bg-white text-[#16845d] shadow-2xs' : 'text-gray-600'
                }`}
              >
                ✅ المتوفر فقط
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('outstock')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  stockFilter === 'outstock' ? 'bg-white text-[#b42318] shadow-2xs' : 'text-gray-600'
                }`}
              >
                ❌ المنتهي فقط
              </button>
            </div>

            {/* View Mode Toggle (Customer Storefront Cards [Default] vs Table) */}
            <div className="flex items-center gap-1 bg-gradient-to-r from-blue-50 to-indigo-50 p-1 rounded-xl text-xs font-bold border border-blue-200 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-[#0755b8] text-white shadow-xs font-black'
                    : 'text-[#0755b8] hover:bg-white/80'
                }`}
                title="عرض المخزون في كروت متجر مطابقة تماماً لواجهة العميل مع تعديل مباشر للصورة والاسم"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>🛍️ واجهة كروت المتجر (الافتراضية)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  viewMode === 'table'
                    ? 'bg-[#0755b8] text-white shadow-xs font-black'
                    : 'text-gray-600 hover:bg-white/80'
                }`}
                title="التبديل إلى الجدول المحاسبي السريع"
              >
                <List className="w-3.5 h-3.5" />
                <span>📊 الجدول المحاسبي</span>
              </button>
            </div>
          </div>
        </div>

        {/* Stats & Shortage WhatsApp Button */}
        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-4 flex-wrap text-xs">
          <div className="flex items-center gap-2 flex-wrap font-bold text-gray-600">
            <span className="bg-[#f0f6ff] text-[#0755b8] px-3 py-1.5 rounded-full">
              إجمالي الأصناف: {totalItemsCount}
            </span>
            <span className="bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-full">
              المتوفر: {inStockCount}
            </span>
            <span className="bg-rose-50 text-rose-800 px-3 py-1.5 rounded-full">
              المعروض حالياً: {filteredMeds.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-gray-600 font-bold flex items-center gap-1 text-xs">
              <span>حد النواقص:</span>
              <input
                type="number"
                min={0}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Number(e.target.value) || 0)}
                className="w-14 border border-gray-200 rounded-lg p-1 text-center font-bold"
              />
            </label>
            <button
              type="button"
              onClick={handleSendWhatsAppShortages}
              className="flex items-center gap-1.5 bg-[#168c4a] hover:bg-[#12723c] text-white px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>📱 إرسال النواقص على WhatsApp ({shortages.length})</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl animate-in fade-in">
            {statusMessage}
          </div>
        )}
      </div>

      {/* Add New Product Form */}
      {showAddBox && (
        <form
          onSubmit={handleAddNewProduct}
          className="bg-white border-2 border-[#1f9d72]/30 rounded-3xl p-6 shadow-md animate-in slide-in-from-top-4"
        >
          <h3 className="font-black text-lg text-[#1f9d72] mb-4 flex items-center gap-2">
            <Plus className="w-5 h-5" />
            <span>إضافة منتج جديد لمخزون الصيدلية</span>
          </h3>

          {/* Quick Excel Import Banner inside Add form */}
          <div className="mb-5 p-4 bg-emerald-50 border-2 border-dashed border-emerald-300 rounded-2xl flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs flex-shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-black text-emerald-950">
                  هل لديك شيت إكسيل بجميع أدوية الصيدلية؟ 📊
                </h4>
                <p className="text-[11px] text-emerald-800">
                  بدلاً من كتابة كل دواء بمفرده، يمكنك رفع ملف Excel أو CSV بجميع الأدوية والأسعار بضغطة زر واحدة.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowExcelModal(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 flex-shrink-0"
            >
              <Upload className="w-4 h-4" />
              <span>اضغط هنا لرفع شيت الإكسيل 📁</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">الكود التعريفي</label>
              <input
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="مثال: 1055"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">الباركود الدولي</label>
              <input
                type="text"
                value={newBarcode}
                onChange={(e) => setNewBarcode(e.target.value)}
                placeholder="الباركود"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
                dir="ltr"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">اسم الصنف العربي *</label>
              <input
                type="text"
                required
                value={newNameAr}
                onChange={(e) => setNewNameAr(e.target.value)}
                placeholder="اسم الدواء"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">الاسم بالإنجليزي</label>
              <input
                type="text"
                value={newNameEn}
                onChange={(e) => setNewNameEn(e.target.value)}
                placeholder="English Name"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">المادة الفعالة</label>
              <input
                type="text"
                value={newActive}
                onChange={(e) => setNewActive(e.target.value)}
                placeholder="Active Ingredient"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">دواعي الاستعمال</label>
              <input
                type="text"
                value={newDetails}
                onChange={(e) => setNewDetails(e.target.value)}
                placeholder="مثال: مسكن للآلام وخافض للحرارة"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">سعر العلبة / العبوة (ج.م)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={newPrice}
                onChange={(e) => {
                  const val = e.target.value === '' ? '' : Number(e.target.value);
                  setNewPrice(val);
                  if (isNewProductDivisible && typeof val === 'number' && val > 0 && newStripPrice === '') {
                    setNewStripPrice(Number((val / 2).toFixed(2)));
                  }
                }}
                placeholder="0.00"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
              />
            </div>
            {isNewProductDivisible ? (
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  سعر الشريط (ج.م) <span className="text-[10px] text-gray-400 font-normal">(للأقراص فقط)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={newStripPrice}
                  onChange={(e) => setNewStripPrice(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder={typeof newPrice === 'number' && newPrice > 0 ? (newPrice / 2).toFixed(2) : "0.00"}
                  className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
                />
              </div>
            ) : (
              <div className="flex items-center bg-blue-50/70 border border-blue-200 rounded-xl px-3 py-2 text-[11px] font-bold text-[#0755b8]">
                ℹ️ الشريط متاح للأقراص والكبسولات فقط (بدون شريط للزجاجات والشامبو والسبراي).
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">الكمية (وحدة 1)</label>
                <input
                  type="number"
                  min={0}
                  value={newQty1}
                  onChange={(e) => setNewQty1(Number(e.target.value))}
                  className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">الوحدة 1</label>
                <select
                  value={newUnit1}
                  onChange={(e) => setNewUnit1(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72] bg-white"
                >
                  <option>علبة</option>
                  <option>زجاجة</option>
                  <option>عبوة</option>
                  <option>شامبو</option>
                  <option>سبراي</option>
                  <option>بخاخ</option>
                  <option>كريم</option>
                  <option>زيت</option>
                  <option>أمبول</option>
                  <option>أنبوبة</option>
                  <option>كيس</option>
                  <option>قرص</option>
                </select>
              </div>
            </div>
            {isNewProductDivisible && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    كمية الأشرطة المنفصلة <span className="text-[10px] text-gray-400 font-normal">(اختياري)</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newQty2}
                    onChange={(e) => setNewQty2(Number(e.target.value))}
                    placeholder="0"
                    className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">الوحدة 2</label>
                  <select
                    value={newUnit2}
                    onChange={(e) => setNewUnit2(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72] bg-white"
                  >
                    <option>شريط</option>
                    <option>قرص</option>
                  </select>
                </div>
              </div>
            )}

            {/* Dosage Form / Description Field */}
            <div className="sm:col-span-2 lg:col-span-4 bg-gray-50/80 p-3 rounded-2xl border border-gray-200">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                وصف / شكل الصنف (الشكل الدوائي)
              </label>
              <input
                type="text"
                list="new-dose-options"
                value={newDose}
                onChange={(e) => setNewDose(e.target.value)}
                placeholder="اختر أو اكتب: أقراص، كبسولات، زجاجة، شراب، شامبو، سبراي، بخاخ، زيت، كريم..."
                className="w-full border border-gray-200 rounded-xl p-2 text-xs outline-none focus:border-[#1f9d72] bg-white"
              />
              <datalist id="new-dose-options">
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
                <option value="نقط" />
              </datalist>

              <div className="flex items-center gap-1.5 flex-wrap mt-2">
                <span className="text-[10px] text-gray-400 font-bold">إضافة سريعة:</span>
                {['أقراص', 'كبسولات', 'زجاجة', 'شراب', 'شامبو', 'سبراي', 'بخاخ', 'زيت', 'كريم', 'مرهم'].map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleQuickNewDose(item)}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border transition-all cursor-pointer ${
                      newDose === item
                        ? 'bg-[#1f9d72] text-white border-[#1f9d72]'
                        : 'bg-white text-gray-600 hover:bg-emerald-50 hover:text-[#1f9d72] border-gray-200'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Department and Category Selection */}
            <div className="sm:col-span-2 lg:col-span-4 bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-pink-50/60 p-4 rounded-2xl border border-blue-200">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-black text-[#0755b8]">
                  تحديد القسم والتصنيف (ليظهر الصنف في قسمه الصحيح للمستهلك):
                </label>
                <span className="text-[11px] font-bold text-gray-500">
                  {newDepartment === 'mens'
                    ? '⚡ صحة وحيوية الرجل'
                    : newDepartment === 'cosmetics'
                    ? '🧴 قسم المستحضرات'
                    : '💊 قسم الأدوية'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => {
                    setNewDepartment('medicines');
                    if (!MEDICINE_CATEGORIES.some((c) => c.id === newCategory)) {
                      setNewCategory('all_meds');
                    }
                  }}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    newDepartment === 'medicines'
                      ? 'bg-[#0755b8] text-white border-[#0755b8] shadow-xs'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-blue-50'
                  }`}
                >
                  <span>💊</span>
                  <span>قسم الأدوية</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewDepartment('cosmetics');
                    if (!COSMETICS_CATEGORIES.some((c) => c.id === newCategory)) {
                      setNewCategory('hair_shampoo');
                    }
                  }}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    newDepartment === 'cosmetics'
                      ? 'bg-[#db2777] text-white border-[#db2777] shadow-xs'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
                  }`}
                >
                  <span>🧴</span>
                  <span>قسم المستحضرات</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewDepartment('mens');
                    if (!MENS_CATEGORIES.some((c) => c.id === newCategory)) {
                      setNewCategory('mens_vitality');
                    }
                  }}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    newDepartment === 'mens'
                      ? 'bg-[#1e3a8a] text-white border-[#1e3a8a] shadow-xs'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-indigo-50'
                  }`}
                >
                  <span>⚡</span>
                  <span>صحة وحيوية الرجل</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(newDepartment === 'mens' ? MENS_CATEGORIES : newDepartment === 'cosmetics' ? COSMETICS_CATEGORIES : MEDICINE_CATEGORIES).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setNewCategory(cat.id)}
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all cursor-pointer flex items-center gap-1 ${
                      newCategory === cat.id
                        ? newDepartment === 'mens'
                          ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                          : newDepartment === 'cosmetics'
                          ? 'bg-[#db2777] text-white border-[#db2777]'
                          : 'bg-[#0755b8] text-white border-[#0755b8]'
                        : 'bg-white text-gray-700 hover:bg-gray-100 border-gray-200'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-bold text-gray-700 mb-1">رابط صورة الدواء (اختياري)</label>
              <input
                type="url"
                value={newImageUrl}
                onChange={(e) => setNewImageUrl(e.target.value)}
                placeholder="https://example.com/medicine.jpg"
                className="w-full border border-gray-200 rounded-xl p-2.5 text-xs outline-none focus:border-[#1f9d72]"
                dir="ltr"
              />
            </div>
          </div>

          <div className="mt-4 p-3 bg-blue-50 border border-blue-100 rounded-2xl flex items-center gap-2 text-xs text-[#0755b8]">
            <CheckCircle2 className="w-4 h-4 text-[#1f9d72] shrink-0" />
            <span>
              <b>تأكيد التزامن التلقائي:</b> بمجرد الضغط على زر الحفظ، سيتم نشر هذا الصنف فوراً في واجهة المتجر ليتمكن جميع العملاء من طلبه مباشرة!
            </span>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <button
              type="submit"
              className="bg-[#1f9d72] hover:bg-[#187d5b] text-white px-5 py-2.5 rounded-xl font-bold text-xs cursor-pointer shadow-sm flex items-center gap-1.5"
            >
              <span>💾 حفظ ونشر الدواء فوراً للعملاء</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddBox(false)}
              className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2.5 rounded-xl font-bold text-xs cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {/* Main Inventory Display: Storefront Grid (Default) vs Accounting Table */}
      {viewMode === 'grid' ? (
        <div className="space-y-4">
          {/* Visual Helper Banner explaining direct photo and name edit triggers */}
          <div className="p-3.5 bg-gradient-to-r from-blue-50 via-indigo-50 to-emerald-50 border-2 border-blue-200 rounded-2xl flex items-center justify-between gap-3 flex-wrap text-xs text-[#0755b8] shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">✨</span>
              <div>
                <span className="font-black text-[#102a43] text-sm block">
                  واجهة المخزون مطابقة لواجهة المتجر للعملاء 🛍️
                </span>
                <span className="text-[#3b5d84] font-medium text-xs">
                  • لتعديل صورة الدواء: اضغط على <b>علامة الكاميرا الزرقاء 📷 أسفل الصورة</b> أو انقر فوق الصورة مباشرة.
                  <br className="hidden sm:inline" />
                  • لتعديل الأسعار والبيانات: اضغط على <b>اسم الصنف ✏️</b> للدخول لصفحة تعديله بالكامل.
                  <br className="hidden sm:inline" />
                  • لنسخ اسم الصنف لإدخال الصور: اضغط على زر <b>[نسخ]</b> الأخضر بجانب كلمة تعديل أو حرك الماوس على الاسم 📋.
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="bg-white text-[#0755b8] border border-blue-200 px-3 py-1.5 rounded-xl font-black text-xs shadow-2xs">
                المعروض: {filteredMeds.length} صنف
              </span>
            </div>
          </div>

          {filteredMeds.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-[#e0ebf8] rounded-3xl p-12 text-center shadow-sm">
              <div className="w-14 h-14 rounded-2xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto mb-3 text-2xl font-bold">
                🔍
              </div>
              <h3 className="text-base font-black text-gray-700 mb-1">
                لم نجد أي صنف مطابق للبحث أو الفلتر في المخزون
              </h3>
              <p className="text-xs text-gray-500 mb-4">
                جرب تغيير كلمة البحث أو اختيار قسم آخر.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setBarcodeInput('');
                  setStockFilter('all');
                  setDeptFilter('all');
                }}
                className="bg-[#0755b8] text-white text-xs font-bold px-4 py-2 rounded-xl hover:bg-[#06479b] cursor-pointer"
              >
                إلغاء الفلاتر وعرض الكل
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredMeds.map((med) => (
                <AdminMedicineCard
                  key={med.id}
                  medicine={med}
                  onEditImage={(item) => setQuickImageMedicine(item)}
                  onEditDetails={(item) => setSelectedMedicineForEdit(item)}
                  onQuickStockChange={handleQuickStockChange}
                  onDelete={handleDeleteRow}
                  onViewAlternatives={(item) => setSelectedMedicineForAlternatives(item)}
                  isReadOnly={isReadOnly}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Interactive Inventory Table */
        <div className="bg-white border border-[#e0ebf8] rounded-3xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse min-w-[950px] text-xs">
              <thead>
                <tr className="bg-[#102a43] text-white text-[11px] font-bold">
                  <th className="p-3 w-14 text-center">الصورة</th>
                  <th className="p-3 w-20">الكود</th>
                  <th className="p-3 w-28">الباركود</th>
                  <th className="p-3 min-w-[180px]">اسم الصنف العربي</th>
                  <th className="p-3 min-w-[150px]">الاسم English</th>
                  <th className="p-3 min-w-[140px]">المادة الفعالة</th>
                  <th className="p-3 w-24">سعر العلبة</th>
                  <th className="p-3 w-24">سعر الشريط</th>
                  <th className="p-3 w-20">كمية 1</th>
                  <th className="p-3 w-24">وحدة 1</th>
                  <th className="p-3 w-20">كمية 2</th>
                  <th className="p-3 w-24">وحدة 2</th>
                  <th className="p-3 w-20">الحالة</th>
                  <th className="p-3 w-32 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredMeds.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="text-center py-12 text-gray-400 font-medium">
                      لم نجد أي صنف مطابق للبحث في المخزون.
                    </td>
                  </tr>
                ) : (
                  filteredMeds.map((med) => {
                    const key = String(med.id);
                    const rowDraft = editedRows[key] || {};
                    const isModified = Object.keys(rowDraft).length > 0;

                    const code = rowDraft.code !== undefined ? rowDraft.code : med.code || '';
                    const barcode =
                      rowDraft.barcode !== undefined ? rowDraft.barcode : med.barcode || '';
                    const name = rowDraft.name !== undefined ? rowDraft.name : med.name || '';
                    const nameEn = rowDraft.nameEn !== undefined ? rowDraft.nameEn : med.nameEn || '';
                    const active = rowDraft.active !== undefined ? rowDraft.active : med.active || '';
                    const price = rowDraft.price !== undefined ? rowDraft.price : med.price || 0;
                    const unit1 = rowDraft.unit1 !== undefined ? rowDraft.unit1 : med.unit1 || 'علبة';
                    const isDivisible = isMedicineDivisibleIntoStrips({
                      ...med,
                      name,
                      unit1,
                      department: rowDraft.department !== undefined ? rowDraft.department : med.department
                    });
                    const price2 = isDivisible
                      ? (rowDraft.price2 !== undefined ? rowDraft.price2 : (med.price2 || med.stripPrice || (price > 0 ? Number((price / 2).toFixed(2)) : 0)))
                      : 0;
                    const qty1 = rowDraft.qty1 !== undefined ? rowDraft.qty1 : med.qty1 || 0;
                    const qty2 = isDivisible ? (rowDraft.qty2 !== undefined ? rowDraft.qty2 : med.qty2 || 0) : 0;
                    const unit2 = isDivisible ? (rowDraft.unit2 !== undefined ? rowDraft.unit2 : med.unit2 || 'شريط') : '';

                    const totalStock = (qty1 || 0) + (qty2 || 0);

                    return (
                      <tr
                        key={key}
                        className={`hover:bg-[#fbfdff] transition-colors ${
                          isModified ? 'bg-amber-50/50' : ''
                        }`}
                      >
                        {/* Photo Thumbnail */}
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => !isReadOnly && setQuickImageMedicine(med)}
                            disabled={isReadOnly}
                            className={`relative w-10 h-10 rounded-xl bg-white border border-gray-200 overflow-hidden shadow-2xs ${
                              !isReadOnly ? 'hover:border-[#0755b8] hover:scale-105 cursor-pointer group' : 'cursor-default'
                            } flex items-center justify-center mx-auto`}
                            title={isReadOnly ? med.name : 'اضغط لتغيير أو رفع صورة الدواء 📷'}
                          >
                            <img
                              src={med.img || getMedicineImageUrl(med)}
                              alt={name}
                              className="w-full h-full object-contain p-0.5"
                              loading="lazy"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=500&auto=format&fit=crop&q=80';
                              }}
                            />
                            {!isReadOnly && (
                              <div className="absolute inset-0 bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <Camera className="w-3.5 h-3.5" />
                              </div>
                            )}
                          </button>
                        </td>

                        {/* Code */}
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={code}
                            readOnly={isReadOnly}
                            onChange={(e) => !isReadOnly && handleCellChange(med.id, 'code', e.target.value)}
                            className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center ${
                              isReadOnly ? 'bg-gray-50/60 text-gray-700 cursor-default' : 'bg-white'
                            }`}
                          />
                        </td>

                        {/* Barcode */}
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={barcode}
                            readOnly={isReadOnly}
                            onChange={(e) => !isReadOnly && handleCellChange(med.id, 'barcode', e.target.value)}
                            className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center ${
                              isReadOnly ? 'bg-gray-50/60 text-gray-700 cursor-default' : 'bg-white'
                            }`}
                            dir="ltr"
                          />
                        </td>

                        {/* Arabic Name */}
                        <td className="p-2.5">
                          <div className="flex items-center gap-1 group/namecell">
                            <input
                              type="text"
                              value={name}
                              readOnly={isReadOnly}
                              onChange={(e) => !isReadOnly && handleCellChange(med.id, 'name', e.target.value)}
                              className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs font-bold text-[#174477] ${
                                isReadOnly ? 'bg-gray-50/60 cursor-default' : 'bg-white'
                              }`}
                            />
                            {/* Fast Copy Button in Table */}
                            <button
                              type="button"
                              onClick={(e) => handleCopyMedicineName(name, med.id, e)}
                              className={`p-1.5 rounded-lg border text-[11px] shrink-0 transition-all cursor-pointer ${
                                copiedMedId === String(med.id)
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                              }`}
                              title="نسخ اسم هذا الدواء للبحث عن صوره ولصقها 📋"
                            >
                              {copiedMedId === String(med.id) ? (
                                <Check className="w-3.5 h-3.5 text-white" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 text-emerald-700" />
                              )}
                            </button>
                            <a
                              href={getGoogleImagesUrl(name)}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 text-[#0755b8] hover:bg-blue-100 shrink-0 transition-colors"
                              title="بحث مباشر في صور Google"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                            {/* Quick In-Table Department Switcher */}
                            <div className={`flex items-center gap-1 border rounded-lg px-2 py-0.5 shadow-2xs ${
                              isReadOnly ? 'bg-gray-100 border-gray-200' : 'bg-blue-50/70 border-blue-200/80'
                            }`}>
                              <span className="text-[10px] font-black text-[#0755b8]">القسم:</span>
                              <select
                                disabled={isReadOnly}
                                value={rowDraft.department !== undefined ? rowDraft.department : getMedicineDepartment(med)}
                                onChange={(e) => {
                                  const newDept = e.target.value as 'medicines' | 'cosmetics' | 'mens';
                                  handleCellChange(med.id, 'department', newDept);
                                }}
                                className={`text-[10px] font-bold bg-transparent outline-none ${
                                  isReadOnly ? 'cursor-default text-gray-700' : 'cursor-pointer text-gray-800'
                                }`}
                                title={isReadOnly ? 'خاص بصاحب الصيدلية' : 'تحديد القسم الذي يذهب إليه الصنف في واجهة المتجر للعملاء'}
                              >
                                <option value="medicines">💊 قسم الأدوية</option>
                                <option value="cosmetics">🧴 قسم المستحضرات</option>
                                <option value="mens">⚡ صحة وحيوية الرجل</option>
                              </select>
                            </div>

                            {(() => {
                              const currentDept = rowDraft.department !== undefined ? rowDraft.department : getMedicineDepartment(med);
                              const badge = getCategoryBadgeInfo(getMedicineCategory({ ...med, department: currentDept as any }));
                              return (
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border flex items-center gap-0.5 ${badge.className}`}
                                >
                                  <span>{badge.icon}</span>
                                  <span>{badge.label}</span>
                                </span>
                              );
                            })()}
                          </div>
                        </td>

                        {/* English Name */}
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={nameEn}
                            readOnly={isReadOnly}
                            onChange={(e) => !isReadOnly && handleCellChange(med.id, 'nameEn', e.target.value)}
                            className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs ${
                              isReadOnly ? 'bg-gray-50/60 text-gray-600 cursor-default' : 'bg-white text-gray-600'
                            }`}
                          />
                        </td>

                        {/* Active Ingredient */}
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={active}
                            readOnly={isReadOnly}
                            onChange={(e) => !isReadOnly && handleCellChange(med.id, 'active', e.target.value)}
                            className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs ${
                              isReadOnly ? 'bg-gray-50/60 text-gray-700 cursor-default' : 'bg-white text-gray-700'
                            }`}
                          />
                        </td>

                        {/* Box Price */}
                        <td className="p-2.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={price}
                              readOnly={isReadOnly}
                              onChange={(e) =>
                                !isReadOnly && handleCellChange(med.id, 'price', Number(e.target.value))
                              }
                              className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center font-bold text-[#0755b8] ${
                                isReadOnly ? 'bg-gray-50/60 cursor-default' : 'bg-white'
                              }`}
                              title="سعر العلبة"
                            />
                          </div>
                        </td>

                        {/* Strip Price */}
                        <td className="p-2.5">
                          {isDivisible ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                value={price2}
                                readOnly={isReadOnly}
                                onChange={(e) => {
                                  if (isReadOnly) return;
                                  const val = Number(e.target.value);
                                  handleCellChange(med.id, 'price2', val);
                                  handleCellChange(med.id, 'stripPrice', val);
                                }}
                                className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center font-bold text-[#0f766e] ${
                                  isReadOnly ? 'bg-gray-50/60 cursor-default' : 'bg-white'
                                }`}
                                title="سعر الشريط"
                              />
                            </div>
                          ) : (
                            <span className="block text-center text-[11px] text-gray-400 font-medium">—</span>
                          )}
                        </td>

                        {/* Qty 1 */}
                        <td className="p-2.5">
                          <input
                            type="number"
                            min={0}
                            value={qty1}
                            readOnly={isReadOnly}
                            onChange={(e) => !isReadOnly && handleCellChange(med.id, 'qty1', Number(e.target.value))}
                            className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center font-bold ${
                              isReadOnly ? 'bg-gray-50/60 text-gray-800 cursor-default' : 'bg-white'
                            }`}
                          />
                        </td>

                        {/* Unit 1 */}
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={unit1}
                            readOnly={isReadOnly}
                            onChange={(e) => !isReadOnly && handleCellChange(med.id, 'unit1', e.target.value)}
                            className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center ${
                              isReadOnly ? 'bg-gray-50/60 text-gray-700 cursor-default' : 'bg-white'
                            }`}
                          />
                        </td>

                        {/* Qty 2 */}
                        <td className="p-2.5">
                          {isDivisible ? (
                            <input
                              type="number"
                              min={0}
                              value={qty2}
                              readOnly={isReadOnly}
                              onChange={(e) => !isReadOnly && handleCellChange(med.id, 'qty2', Number(e.target.value))}
                              className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center font-bold ${
                                isReadOnly ? 'bg-gray-50/60 text-gray-800 cursor-default' : 'bg-white'
                              }`}
                            />
                          ) : (
                            <span className="block text-center text-[11px] text-gray-400 font-medium">—</span>
                          )}
                        </td>

                        {/* Unit 2 */}
                        <td className="p-2.5">
                          {isDivisible ? (
                            <input
                              type="text"
                              value={unit2}
                              readOnly={isReadOnly}
                              onChange={(e) => !isReadOnly && handleCellChange(med.id, 'unit2', e.target.value)}
                              className={`w-full border border-gray-200 rounded-lg p-1.5 text-xs text-center ${
                                isReadOnly ? 'bg-gray-50/60 text-gray-700 cursor-default' : 'bg-white'
                              }`}
                            />
                          ) : (
                            <span className="block text-center text-[11px] text-gray-400 font-medium">—</span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="p-2.5 text-center">
                          {totalStock <= 0 ? (
                            <span className="inline-block bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full font-bold text-[10px]">
                              منتهي
                            </span>
                          ) : totalStock <= lowStockThreshold ? (
                            <span className="inline-block bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-bold text-[10px]">
                              ناقص ({totalStock})
                            </span>
                          ) : (
                            <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold text-[10px]">
                              متوفر
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="p-2.5 text-center">
                          {isReadOnly ? (
                            <span
                              className="inline-block bg-gray-100 text-gray-500 border border-gray-200 px-2 py-1 rounded-lg text-[10px] font-bold"
                              title="الصلاحية: استعراض فقط للصيدلي (التعديل والحذف لصاحب الصيدلية)"
                            >
                              👁️ استعراض
                            </span>
                          ) : (
                            <div className="flex items-center justify-center gap-1.5">
                              {/* Edit Picture & Details */}
                              <button
                                type="button"
                                onClick={() => setSelectedMedicineForEdit(med)}
                                className="p-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer"
                                title="تعديل الصورة والبيانات بالكامل 📷"
                              >
                                <Camera className="w-3.5 h-3.5" />
                              </button>
                              {/* Quick Copy Name Next to Edit (Requested by user) */}
                              <button
                                type="button"
                                onClick={(e) => handleCopyMedicineName(name, med.id, e)}
                                className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                                  copiedMedId === String(med.id)
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                                }`}
                                title="نسخ اسم هذا الدواء للبحث عن الصور وإضافتها 📋"
                              >
                                {copiedMedId === String(med.id) ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {/* Alternatives button for pharmacist */}
                              <button
                                type="button"
                                onClick={() => setSelectedMedicineForAlternatives(med)}
                                className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#0755b8] transition-colors cursor-pointer"
                                title="عرض وفحص البدائل المتوفرة بالمخزون بنفس المادة الفعالة 🔄"
                              >
                                <Layers className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveRow(med)}
                                disabled={!isModified}
                                className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  isModified
                                    ? 'bg-[#0755b8] hover:bg-[#06479b] text-white shadow-sm'
                                    : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                                }`}
                                title="حفظ التعديلات السريعة للسطر"
                              >
                                <Save className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(med)}
                                className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="حذف الصنف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Image Edit Modal */}
      <QuickImageModal
        isOpen={!!quickImageMedicine}
        medicine={quickImageMedicine}
        onClose={() => setQuickImageMedicine(null)}
        onSaveImage={handleSaveQuickImage}
        onOpenFullEdit={(med) => setSelectedMedicineForEdit(med)}
      />

      {/* Excel Import Modal */}
      <ExcelImportModal
        isOpen={showExcelModal}
        onClose={() => setShowExcelModal(false)}
        onImportMedicines={handleImportMedicines}
        existingCount={medicines.length}
      />

      {/* Full Medicine Detail & Image Edit Modal */}
      <MedicineDetailEditModal
        isOpen={!!selectedMedicineForEdit}
        medicine={selectedMedicineForEdit}
        onClose={() => setSelectedMedicineForEdit(null)}
        onSave={handleSaveDetailedMedicine}
      />

      {/* Auto Assign Medicine Images Modal */}
      <AutoAssignImagesModal
        isOpen={showAutoAssignImagesModal}
        onClose={() => setShowAutoAssignImagesModal(false)}
        medicines={medicines}
        onApplyUpdatedMedicines={(updated) => {
          onUpdateMedicines(updated);
          setStatusMessage(`تم بنجاح تحديث وربط صور الأصناف في المخزون (${updated.length} صنف)! 🖼️✅`);
          setTimeout(() => setStatusMessage(''), 6000);
        }}
        onPreviewCustomerStore={onPreviewCustomerStore}
      />

      {/* Deduplicate Medicines Modal */}
      <DeduplicateModal
        isOpen={showDeduplicateModal}
        onClose={() => setShowDeduplicateModal(false)}
        medicines={medicines}
        onUpdateMedicines={onUpdateMedicines}
        onSuccessMessage={(msg) => {
          setStatusMessage(msg);
          setTimeout(() => setStatusMessage(''), 6000);
        }}
      />

      {/* Alternatives & Exact Equivalence Modal for Pharmacist */}
      <MedicineAlternativesModal
        isOpen={!!selectedMedicineForAlternatives}
        onClose={() => setSelectedMedicineForAlternatives(null)}
        targetMedicine={selectedMedicineForAlternatives}
        allMedicines={medicines}
      />
    </div>
  );
};
