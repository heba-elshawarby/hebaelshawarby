import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Medicine } from '../types';
import { getMedicineImageUrl } from '../utils/medicineImage';
import { isMedicineDivisibleIntoStrips, normalizeMedicineClassificationAndUnits } from '../services/api';
import { getMedicineCategory, getCategoryBadgeInfo } from '../utils/categories';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertCircle,
  Download,
  X,
  FileText,
  RefreshCw,
  Layers,
  ArrowRight
} from 'lucide-react';

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportMedicines: (importedMeds: Medicine[], mode: 'merge' | 'replace') => Promise<void> | void;
  existingCount: number;
}

interface ColumnMapping {
  name: string;
  nameEn: string;
  price: string;
  qty: string;
  active: string;
  barcode: string;
  code: string;
  company: string;
  stripPrice: string;
}

interface ColumnStats {
  nonEmptyCount: number;
  numericRatio: number;
  textRatio: number;
  arabicRatio: number;
  englishRatio: number;
}

const normalizeHeader = (c: string) =>
  String(c || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\s_\-\/().:]/g, '')
    .trim();

const hasMeaningfulLetters = (val: unknown): boolean => {
  const s = String(val ?? '').trim();
  return /[a-zA-Z\u0600-\u06FF]{2,}/.test(s);
};

const isNumericLikeValue = (val: unknown): boolean => {
  const s = String(val ?? '').trim();
  if (!s) return true;
  if (/[a-zA-Z\u0600-\u06FF]/.test(s)) return false;
  return /^[0-9٠-٩.,\-\/+*#\s]+$/.test(s);
};

const isCodeOrNumericHeader = (n: string): boolean => {
  if (!n) return true;
  if (n.startsWith('__empty') || n.startsWith('column')) return true;
  const hasNameWord =
    n.includes('اسم') ||
    n.includes('البيان') ||
    n.includes('name') ||
    n.includes('title') ||
    n.includes('descr');
  if (hasNameWord) return false;
  return (
    n === 'م' ||
    n === 'no' ||
    n === 'id' ||
    n.includes('كود') ||
    n.includes('رقم') ||
    n.includes('مسلسل') ||
    n.includes('باركود') ||
    n.includes('سعر') ||
    n.includes('كمي') ||
    n.includes('رصيد') ||
    n.includes('code') ||
    n.includes('serial') ||
    n.includes('barcode') ||
    n.includes('ean') ||
    n.includes('upc') ||
    n.includes('price') ||
    n.includes('qty') ||
    n.includes('stock') ||
    n.includes('count') ||
    n.includes('itemid') ||
    n.includes('itemno') ||
    n.includes('productid') ||
    n.includes('sku')
  );
};

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  onImportMedicines,
  existingCount
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<any[]>([]);
  const [columnStats, setColumnStats] = useState<Record<string, ColumnStats>>({});
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({
    name: '',
    nameEn: '',
    price: '',
    qty: '',
    active: '',
    barcode: '',
    code: '',
    company: '',
    stripPrice: ''
  });
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [step, setStep] = useState<'upload' | 'mapping' | 'preview'>('upload');
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const analyzeColumns = (cols: string[], rows: any[]): Record<string, ColumnStats> => {
    const stats: Record<string, ColumnStats> = {};
    const sample = rows.slice(0, 50);

    cols.forEach((col) => {
      let nonEmpty = 0;
      let numeric = 0;
      let text = 0;
      let arabic = 0;
      let english = 0;

      for (const row of sample) {
        const val = String(row[col] ?? '').trim();
        if (!val) continue;
        nonEmpty++;
        if (isNumericLikeValue(val)) {
          numeric++;
        } else if (hasMeaningfulLetters(val)) {
          text++;
          if (/[\u0600-\u06FF]/.test(val)) arabic++;
          if (/[a-zA-Z]{2,}/.test(val)) english++;
        }
      }

      stats[col] = {
        nonEmptyCount: nonEmpty,
        numericRatio: nonEmpty > 0 ? numeric / nonEmpty : 0,
        textRatio: nonEmpty > 0 ? text / nonEmpty : 0,
        arabicRatio: nonEmpty > 0 ? arabic / nonEmpty : 0,
        englishRatio: nonEmpty > 0 ? english / nonEmpty : 0
      };
    });

    return stats;
  };

  // Smart detect column headers using both header keywords AND actual cell data types
  const detectColumns = (cols: string[], rows: any[], statsMap: Record<string, ColumnStats>) => {
    const mapping: ColumnMapping = {
      name: '',
      nameEn: '',
      price: '',
      qty: '',
      active: '',
      barcode: '',
      code: '',
      company: '',
      stripPrice: ''
    };

    const isMostlyNumericCol = (col: string) => {
      const s = statsMap[col];
      return s && s.nonEmptyCount > 0 && s.numericRatio >= 0.6;
    };

    const isTextCol = (col: string) => {
      const s = statsMap[col];
      return s && s.nonEmptyCount > 0 && s.textRatio >= 0.4 && s.numericRatio < 0.6;
    };

    // Pass 1: Detect non-name metadata columns first (barcode, code, stripPrice, price, qty, active, company)
    cols.forEach((col) => {
      const n = normalizeHeader(col);

      if (!mapping.barcode && (n.includes('باركود') || n.includes('barcode') || n.includes('upc') || n.includes('ean'))) {
        mapping.barcode = col;
      } else if (
        !mapping.code &&
        (n.includes('كود') || n.includes('code') || n.includes('رقمالصنف') || n.includes('رقمالدواء') || n.includes('itemno') || n.includes('itemid') || n.includes('productid') || n === 'رقم' || n === 'م' || n === 'id' || n === 'sku')
      ) {
        mapping.code = col;
      } else if (!mapping.stripPrice && (n.includes('سعرشريط') || n.includes('سعرالشريط') || (n.includes('شريط') && n.includes('سعر')) || n.includes('stripprice'))) {
        mapping.stripPrice = col;
      } else if (!mapping.price && (n.includes('سعر') || n.includes('جمهور') || n.includes('بيع') || n.includes('price') || n.includes('rate') || n.includes('cost'))) {
        if (!n.includes('شريط') && !n.includes('strip')) {
          mapping.price = col;
        }
      } else if (!mapping.qty && (n.includes('كمي') || n.includes('رصيد') || n.includes('مخزن') || n.includes('عدد') || n.includes('qty') || n.includes('stock') || n.includes('balance') || n.includes('count'))) {
        if (!n.includes('شريط') && !n.includes('strip')) {
          mapping.qty = col;
        }
      } else if (!mapping.active && (n.includes('ماده') || n.includes('فعال') || n.includes('active') || n.includes('generic') || n.includes('composition') || n.includes('scientific'))) {
        mapping.active = col;
      } else if (!mapping.company && (n.includes('شرك') || n.includes('مصنع') || n.includes('company') || n.includes('manufact') || n.includes('supplier'))) {
        mapping.company = col;
      }
    });

    // Pass 2: Detect Arabic / Primary Name column (NEVER pick a numeric/code/barcode column!)
    let arNameCol = '';
    let enNameCol = '';
    let genericNameCol = '';

    cols.forEach((col) => {
      if (
        col === mapping.code ||
        col === mapping.barcode ||
        col === mapping.price ||
        col === mapping.stripPrice ||
        col === mapping.qty ||
        col === mapping.active ||
        col === mapping.company
      ) {
        return;
      }
      if (isMostlyNumericCol(col)) return;

      const n = normalizeHeader(col);
      if (isCodeOrNumericHeader(n)) return;

      const looksLikeEnglishHeader =
        n.includes('انجليزي') ||
        n.includes('انجلش') ||
        n.includes('english') ||
        n.includes('latin') ||
        n.includes('اجنبي') ||
        n === 'nameen' ||
        n === 'enname' ||
        n === 'tradenameen' ||
        n === 'en';

      const looksLikeArabicHeader =
        n.includes('عربي') ||
        n.includes('arabic') ||
        n === 'namear' ||
        n === 'arname' ||
        n === 'ar';

      const looksLikeNameHeader =
        n.includes('اسم') ||
        n.includes('البيان') ||
        n.includes('تجاري') ||
        n.includes('الصنف') ||
        n.includes('الدواء') ||
        n.includes('name') ||
        n.includes('trade') ||
        n.includes('descr') ||
        n.includes('product') ||
        n.includes('drug') ||
        n.includes('item');

      if (looksLikeArabicHeader && !arNameCol) {
        arNameCol = col;
      } else if (looksLikeEnglishHeader && !enNameCol) {
        enNameCol = col;
      } else if (looksLikeNameHeader) {
        if (!genericNameCol) genericNameCol = col;
        else if (!enNameCol && (statsMap[col]?.englishRatio ?? 0) > (statsMap[col]?.arabicRatio ?? 0)) {
          enNameCol = col;
        }
      }
    });

    mapping.name = arNameCol || genericNameCol || enNameCol || '';
    mapping.nameEn = enNameCol && enNameCol !== mapping.name ? enNameCol : '';

    // Pass 3: Data-driven fallback if header keywords didn't detect a text name column
    if (!mapping.name) {
      const candidateTextCols = cols.filter(
        (col) =>
          col !== mapping.code &&
          col !== mapping.barcode &&
          col !== mapping.price &&
          col !== mapping.stripPrice &&
          col !== mapping.qty &&
          col !== mapping.active &&
          col !== mapping.company &&
          isTextCol(col)
      );

      // Prefer Arabic text column first, otherwise any non-numeric text column
      const bestAr = candidateTextCols.find((col) => (statsMap[col]?.arabicRatio ?? 0) >= 0.4);
      mapping.name = bestAr || candidateTextCols[0] || '';
    }

    // Detect secondary English column by cell content if still unset
    if (mapping.name && !mapping.nameEn) {
      const mainStats = statsMap[mapping.name];
      if (mainStats && mainStats.arabicRatio >= 0.4) {
        const secondEn = cols.find(
          (col) =>
            col !== mapping.name &&
            col !== mapping.code &&
            col !== mapping.barcode &&
            col !== mapping.price &&
            col !== mapping.stripPrice &&
            col !== mapping.qty &&
            col !== mapping.active &&
            col !== mapping.company &&
            isTextCol(col) &&
            (statsMap[col]?.englishRatio ?? 0) >= 0.5 &&
            (statsMap[col]?.arabicRatio ?? 0) < 0.25
        );
        if (secondEn) mapping.nameEn = secondEn;
      }
    }

    // Price fallback: numeric column that isn't code, barcode, or qty
    if (!mapping.price) {
      const candidatePrice = cols.find(
        (col) =>
          col !== mapping.name &&
          col !== mapping.nameEn &&
          col !== mapping.code &&
          col !== mapping.barcode &&
          col !== mapping.qty &&
          isMostlyNumericCol(col)
      );
      if (candidatePrice) mapping.price = candidatePrice;
      else if (cols.length > 1) mapping.price = cols.find((c) => c !== mapping.name) || cols[1];
    }

    setColumnMapping(mapping);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    processSelectedFile(selected);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    processSelectedFile(dropped);
  };

  const processSelectedFile = (selectedFile: File) => {
    setErrorMsg('');
    setFile(selectedFile);
    setIsProcessing(true);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          throw new Error('الملف لا يحتوي على أوراق عمل (Sheets).');
        }

        const worksheet = workbook.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1, defval: '' });

        if (!matrix || matrix.length === 0) {
          throw new Error('شيت الإكسيل فارغ ولا يحتوي على صفوف بيانات.');
        }

        // Find the true header row in the first 15 rows (handles title/banner rows above the table)
        let headerRowIdx = 0;
        let bestScore = -1;
        const scanLimit = Math.min(15, matrix.length);

        for (let r = 0; r < scanLimit; r++) {
          const rowArr = Array.isArray(matrix[r]) ? matrix[r] : [];
          const nonEmptyCells = rowArr.map((v) => String(v ?? '').trim()).filter(Boolean);
          if (nonEmptyCells.length < 2) continue;

          let score = 0;
          let textHeaderCount = 0;
          for (const cell of nonEmptyCells) {
            if (!isNumericLikeValue(cell)) textHeaderCount++;
            const n = normalizeHeader(cell);
            if (
              n.includes('اسم') ||
              n.includes('صنف') ||
              n.includes('دواء') ||
              n.includes('سعر') ||
              n.includes('جمهور') ||
              n.includes('كمي') ||
              n.includes('رصيد') ||
              n.includes('كود') ||
              n.includes('باركود') ||
              n.includes('عربي') ||
              n.includes('انجليزي') ||
              n.includes('name') ||
              n.includes('price') ||
              n.includes('qty') ||
              n.includes('stock') ||
              n.includes('code') ||
              n.includes('barcode') ||
              n.includes('arabic') ||
              n.includes('english')
            ) {
              score += 10;
            }
          }
          score += textHeaderCount * 2;
          if (score > bestScore) {
            bestScore = score;
            headerRowIdx = r;
          }
        }

        const headerRow = Array.isArray(matrix[headerRowIdx]) ? matrix[headerRowIdx] : [];
        const usedNames = new Map<string, number>();
        const colEntries: { index: number; header: string }[] = [];

        headerRow.forEach((cell, colIdx) => {
          const rawHeader = String(cell ?? '').trim();
          const hasDataBelow = matrix
            .slice(headerRowIdx + 1, headerRowIdx + 15)
            .some((r) => Array.isArray(r) && String(r[colIdx] ?? '').trim() !== '');
          if (!rawHeader && !hasDataBelow) return;

          const baseName = rawHeader || `عمود ${colIdx + 1}`;
          const count = (usedNames.get(baseName) || 0) + 1;
          usedNames.set(baseName, count);
          const finalHeader = count > 1 ? `${baseName} (${count})` : baseName;
          colEntries.push({ index: colIdx, header: finalHeader });
        });

        const json: any[] = [];
        for (let r = headerRowIdx + 1; r < matrix.length; r++) {
          const rowArr = Array.isArray(matrix[r]) ? matrix[r] : [];
          const rowObj: Record<string, any> = {};
          let hasAnyValue = false;
          for (const { index, header } of colEntries) {
            const val = rowArr[index] ?? '';
            if (String(val).trim() !== '') hasAnyValue = true;
            rowObj[header] = val;
          }
          if (hasAnyValue) json.push(rowObj);
        }

        if (json.length === 0 || colEntries.length === 0) {
          throw new Error('شيت الإكسيل فارغ ولا يحتوي على صفوف بيانات.');
        }

        const extractedHeaders = colEntries.map((c) => c.header);
        const statsMap = analyzeColumns(extractedHeaders, json);

        setHeaders(extractedHeaders);
        setRawRows(json);
        setColumnStats(statsMap);
        detectColumns(extractedHeaders, json, statsMap);
        setStep('mapping');
      } catch (err: any) {
        console.error('Excel parse error:', err);
        setErrorMsg(err.message || 'فشل في قراءة ملف الإكسيل. تأكد من أن الملف سليم بصيغة xlsx أو csv.');
      } finally {
        setIsProcessing(false);
      }
    };

    reader.onerror = () => {
      setErrorMsg('حدث خطأ أثناء قراءة الملف من جهازك.');
      setIsProcessing(false);
    };

    reader.readAsArrayBuffer(selectedFile);
  };

  // Convert raw Excel rows to valid Medicine objects without losing any row
  const getMappedMedicines = (): Medicine[] => {
    const excludedFallbackCols = new Set(
      [
        columnMapping.price,
        columnMapping.qty,
        columnMapping.barcode,
        columnMapping.code,
        columnMapping.stripPrice,
        columnMapping.company
      ].filter(Boolean)
    );

    return rawRows
      .map((row, idx) => {
        // 1. Medicine Name detection (never accept pure numeric code/ID when a real text name column exists)
        let primaryVal = columnMapping.name ? String(row[columnMapping.name] ?? '').trim() : '';
        let secondaryEnVal = columnMapping.nameEn ? String(row[columnMapping.nameEn] ?? '').trim() : '';

        if (isNumericLikeValue(secondaryEnVal)) {
          secondaryEnVal = '';
        }

        if (!primaryVal || isNumericLikeValue(primaryVal)) {
          if (secondaryEnVal && hasMeaningfulLetters(secondaryEnVal)) {
            primaryVal = secondaryEnVal;
            secondaryEnVal = '';
          } else {
            for (const h of headers) {
              if (excludedFallbackCols.has(h) || h === columnMapping.active) continue;
              const candidate = String(row[h] ?? '').trim();
              if (
                candidate &&
                hasMeaningfulLetters(candidate) &&
                !isNumericLikeValue(candidate) &&
                !candidate.startsWith('http') &&
                !['null', 'undefined', 'n/a'].includes(candidate.toLowerCase())
              ) {
                primaryVal = candidate;
                break;
              }
            }
          }
        }

        // Skip empty rows or footer total rows like "الإجمالي" without valid name
        if (!primaryVal || (isNumericLikeValue(primaryVal) && !secondaryEnVal)) {
          return null;
        }
        const normPrimary = normalizeHeader(primaryVal);
        if (normPrimary === 'الاجمالي' || normPrimary === 'المجموع' || normPrimary === 'total') {
          return null;
        }

        // 2. Price parsing
        const rawPriceStr = String(row[columnMapping.price] || '0');
        const priceNum = parseFloat(rawPriceStr.replace(/[^0-9.]/g, '')) || 0;

        // 3. Stock/Quantity (default to 5 if empty or not provided)
        let qtyNum = 5;
        if (columnMapping.qty && row[columnMapping.qty] !== undefined && row[columnMapping.qty] !== '') {
          const parsedQty = parseInt(String(row[columnMapping.qty]).replace(/[^0-9\-]/g, ''), 10);
          if (!isNaN(parsedQty)) {
            qtyNum = Math.max(0, parsedQty);
          }
        }

        // 4. Strip Price (only applied for tablets & capsules)
        const explicitStripPriceNum = columnMapping.stripPrice
          ? parseFloat(String(row[columnMapping.stripPrice] || '0').replace(/[^0-9.]/g, '')) || 0
          : 0;

        // 5. Clean Barcode (filter out dummy barcodes like 0, -, null)
        let rawBarcode = columnMapping.barcode ? String(row[columnMapping.barcode] || '').trim() : '';
        const cleanBarcode =
          rawBarcode &&
          !['0', '00', '000', '-', '--', 'none', 'null', 'undefined', 'n/a', 'nan', 'false'].includes(rawBarcode.toLowerCase()) &&
          rawBarcode.length >= 4
            ? rawBarcode
            : '';

        // 6. Clean Code
        let rawCode = columnMapping.code ? String(row[columnMapping.code] || '').trim() : '';
        const cleanCode =
          rawCode &&
          !['0', '-', 'none', 'null', 'undefined', 'n/a'].includes(rawCode.toLowerCase())
            ? rawCode
            : '';

        const activeVal = columnMapping.active ? String(row[columnMapping.active] || '').trim() : '';
        const companyVal = columnMapping.company ? String(row[columnMapping.company] || '').trim() : '';

        // 7. Combine Arabic & English names properly
        let nameVal = primaryVal;
        let nameAr = primaryVal;
        let nameEn = '';

        if (secondaryEnVal && secondaryEnVal !== primaryVal) {
          const primaryHasAr = /[\u0600-\u06FF]/.test(primaryVal);
          const secondaryHasAr = /[\u0600-\u06FF]/.test(secondaryEnVal);
          if (primaryHasAr && !secondaryHasAr) {
            nameAr = primaryVal;
            nameEn = secondaryEnVal;
            nameVal = primaryVal;
          } else if (!primaryHasAr && secondaryHasAr) {
            nameAr = secondaryEnVal;
            nameEn = primaryVal;
            nameVal = secondaryEnVal;
          } else {
            nameAr = primaryVal;
            nameEn = secondaryEnVal;
            nameVal = primaryVal;
          }
        } else if (/[a-zA-Z]/.test(primaryVal) && /[\u0600-\u06FF]/.test(primaryVal)) {
          const parts = primaryVal.split(/[-–—/|]/);
          if (parts.length >= 2) {
            const p1 = parts[0].trim();
            const p2 = parts[1].trim();
            if (/[\u0600-\u06FF]/.test(p1)) {
              nameAr = p1;
              nameEn = p2;
            } else {
              nameEn = p1;
              nameAr = p2;
            }
          }
        } else if (/[a-zA-Z]/.test(primaryVal) && !/[\u0600-\u06FF]/.test(primaryVal)) {
          nameEn = primaryVal;
        }

        // Guaranteed unique ID for every single row
        const uniqueId = cleanCode
          ? `c_${cleanCode}_${idx + 1}`
          : cleanBarcode
          ? `b_${cleanBarcode}_${idx + 1}`
          : `med_${idx + 1}_${Date.now()}`;

        const draftItem: Medicine = {
          id: uniqueId,
          code: cleanCode || String(idx + 1),
          barcode: cleanBarcode,
          name: nameVal,
          nameAr: nameAr,
          nameEn: nameEn,
          active: activeVal,
          manufacturer: companyVal,
          price: priceNum,
          price1: priceNum,
          qty: qtyNum,
          qty1: qtyNum,
          unit1: 'علبة',
          qty2: 0,
          unit2: '',
          stripPrice: 0,
          stripStock: 0,
          price2: 0,
          boxStock: qtyNum,
          boxPrice: priceNum
        };

        const isDivisible = isMedicineDivisibleIntoStrips(draftItem);
        if (isDivisible) {
          const resolvedStripPrice =
            explicitStripPriceNum > 0
              ? explicitStripPriceNum
              : priceNum > 0
              ? Number((priceNum / 2).toFixed(2))
              : 0;
          draftItem.unit2 = 'شريط';
          draftItem.stripPrice = resolvedStripPrice;
          draftItem.price2 = resolvedStripPrice;
        }

        const medItem = normalizeMedicineClassificationAndUnits(draftItem);
        medItem.img = getMedicineImageUrl(medItem);
        return medItem;
      })
      .filter(Boolean) as Medicine[];
  };

  const handleConfirmImport = async () => {
    const medicinesToImport = getMappedMedicines();
    if (medicinesToImport.length === 0) {
      setErrorMsg('لم يتم العثور على أي أدوية صالحة للاستيراد. يرجى التأكد من عمود اسم الدواء.');
      return;
    }

    setErrorMsg('');
    setIsSaving(true);
    try {
      await onImportMedicines(medicinesToImport, importMode);
      onClose();
    } catch (err: any) {
      console.error('Failed to persist imported medicines:', err);
      setErrorMsg(err?.message || 'تعذر حفظ الأدوية في السحابة. يرجى التحقق من الاتصال والمحاولة مرة أخرى.');
    } finally {
      setIsSaving(false);
    }
  };

  // Download a sample pre-formatted Excel template for the user
  const handleDownloadTemplate = () => {
    const sampleData = [
      {
        'كود الصنف': '101',
        'الباركود': '6221123456789',
        'اسم الدواء': 'بنادول إكسترا أقراص (Panadol Extra)',
        'المادة الفعالة': 'Paracetamol + Caffeine',
        'سعر الجمهور': 45.0,
        'الرصيد بالمخزن': 20,
        'سعر الشريط': 22.5,
        'الشركة المصنعة': 'GSK'
      },
      {
        'كود الصنف': '102',
        'الباركود': '6229876543210',
        'اسم الدواء': 'كونجستال أقراص (Congestal)',
        'المادة الفعالة': 'Paracetamol + Pseudoephedrine',
        'سعر الجمهور': 31.0,
        'الرصيد بالمخزن': 15,
        'سعر الشريط': 15.5,
        'الشركة المصنعة': 'Sigma'
      },
      {
        'كود الصنف': '103',
        'الباركود': '6224567890123',
        'اسم الدواء': 'أوجمنتين 1 جم أقراص (Augmentin 1g)',
        'المادة الفعالة': 'Amoxicillin + Clavulanic Acid',
        'سعر الجمهور': 115.0,
        'الرصيد بالمخزن': 8,
        'سعر الشريط': 57.5,
        'الشركة المصنعة': 'GlaxoSmithKline'
      },
      {
        'كود الصنف': '104',
        'الباركود': '6223344556677',
        'اسم الدواء': 'أنتينال كبسول (Antinal 200mg)',
        'المادة الفعالة': 'Nifuroxazide',
        'سعر الجمهور': 36.0,
        'الرصيد بالمخزن': 12,
        'سعر الشريط': 18.0,
        'الشركة المصنعة': 'Amoun'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'مخزون_الأدوية');
    XLSX.writeFile(wb, 'نموذج_مخزون_صيدلية_هبه.xlsx');
  };

  const selectedNameIsMostlyNumeric =
    Boolean(columnMapping.name) &&
    (columnStats[columnMapping.name]?.nonEmptyCount ?? 0) > 0 &&
    (columnStats[columnMapping.name]?.numericRatio ?? 0) >= 0.5;

  const previewMedicines = step === 'preview' || step === 'mapping' ? getMappedMedicines().slice(0, 5) : [];

  return (
    <div
      onClick={() => !isSaving && onClose()}
      className="fixed inset-0 z-50 bg-[#071b2a]/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      dir="rtl"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-3xl rounded-3xl p-5 sm:p-7 shadow-2xl relative border border-[#dce9f8] my-auto max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shadow-xs">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg sm:text-xl font-black text-[#102a43]">
                استيراد الأدوية من شيت إكسيل (Excel / CSV)
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                إدخال مخزون صيدليتك بالكامل بضغطة زر واحدة وحفظه في السحابة
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-gray-100 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 text-gray-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="py-4 overflow-y-auto flex-1 space-y-5">
          {errorMsg && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-bold text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-4">
              {/* Drag & drop upload area */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/40 hover:bg-emerald-50/70 rounded-3xl p-8 sm:p-10 text-center cursor-pointer transition-all flex flex-col items-center justify-center group"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-16 h-16 rounded-3xl bg-emerald-600 text-white flex items-center justify-center shadow-md mb-3 group-hover:scale-105 transition-transform">
                  <Upload className="w-8 h-8" />
                </div>
                <h4 className="text-base font-black text-gray-800 mb-1">
                  اسحب ملف الإكسيل هنا، أو اضغط لاختياره من جهازك
                </h4>
                <p className="text-xs text-gray-500 max-w-sm mb-3">
                  يدعم جميع صيغ ملفات الإكسيل (.xlsx, .xls) وشيتات (.csv) المصدرة من أي برنامج صيدلية
                </p>
                <span className="inline-flex items-center gap-1.5 bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs">
                  <FileText className="w-4 h-4" />
                  اختيار ملف Excel من الجهاز
                </span>
              </div>

              {/* Template Download Option */}
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl flex items-center justify-between gap-4 flex-wrap">
                <div className="text-xs">
                  <span className="font-bold text-gray-800 block mb-0.5">هل تريد نموذج شيت إكسيل جاهز للملء؟</span>
                  <span className="text-gray-500">يمكنك تحميل نموذج معد مسبقاً بالأعمدة الأساسية (الاسم، السعر، الرصيد، الباركود).</span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-100 hover:bg-emerald-200 px-3.5 py-2 rounded-xl transition-colors cursor-pointer flex-shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>تحميل شيت تجريبي (.xlsx)</span>
                </button>
              </div>
            </div>
          )}

          {step === 'mapping' && (
            <div className="space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-center justify-between flex-wrap gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span className="font-bold text-emerald-900">
                    تمت قراءة الملف بنجاح! تم العثور على {rawRows.length} صنف/سطر.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setStep('upload');
                  }}
                  className="text-xs text-gray-500 hover:text-gray-800 underline cursor-pointer"
                >
                  تغيير الملف
                </button>
              </div>

              {/* Column Mapping Selectors */}
              <div className="border border-gray-200 rounded-2xl p-4 space-y-3 bg-gray-50/50">
                <h4 className="text-xs font-black text-gray-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-[#0755b8]" />
                  <span>مطابقة أعمدة الإكسيل مع بيانات الصيدلية:</span>
                </h4>
                <p className="text-[11px] text-gray-500">
                  قمنا بتحديد الأعمدة تلقائياً، ويمكنك تعديلها إذا كانت أسماء الأعمدة في شيتك مختلفة:
                </p>

                {selectedNameIsMostlyNumeric && (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-[11px] font-bold text-amber-900 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    <span>
                      تنبيه: العمود المختار لاسم الدواء يحتوي على أرقام (مثل كود الصنف). يرجى اختيار عمود الأسماء النصية من القائمة بالأسفل.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Name column */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود اسم الدواء (عربي / رئيسي) <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={columnMapping.name}
                      onChange={(e) => setColumnMapping({ ...columnMapping, name: e.target.value })}
                      className={`w-full text-xs border rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500 font-bold ${
                        selectedNameIsMostlyNumeric ? 'border-amber-400 bg-amber-50' : 'border-gray-300'
                      }`}
                    >
                      <option value="">-- اختر عمود الاسم --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* English Name column */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود الاسم الإنجليزي <span className="text-[10px] font-normal text-gray-400">(اختياري إذا كان منفصلاً)</span>
                    </label>
                    <select
                      value={columnMapping.nameEn}
                      onChange={(e) => setColumnMapping({ ...columnMapping, nameEn: e.target.value })}
                      className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500"
                    >
                      <option value="">-- اختياري / في نفس عمود الاسم --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Price column */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود السعر (سعر الجمهور) <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={columnMapping.price}
                      onChange={(e) => setColumnMapping({ ...columnMapping, price: e.target.value })}
                      className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500 font-bold"
                    >
                      <option value="">-- اختر عمود السعر --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Qty column */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود الكمية / الرصيد
                    </label>
                    <select
                      value={columnMapping.qty}
                      onChange={(e) => setColumnMapping({ ...columnMapping, qty: e.target.value })}
                      className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500"
                    >
                      <option value="">-- اختياري (افتراضي: 5 علب) --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Code column */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود كود الصنف <span className="text-[10px] font-normal text-gray-400">(الأرقام)</span>
                    </label>
                    <select
                      value={columnMapping.code}
                      onChange={(e) => setColumnMapping({ ...columnMapping, code: e.target.value })}
                      className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500"
                    >
                      <option value="">-- اختياري --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Barcode column */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود الباركود الدولي
                    </label>
                    <select
                      value={columnMapping.barcode}
                      onChange={(e) => setColumnMapping({ ...columnMapping, barcode: e.target.value })}
                      className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500"
                    >
                      <option value="">-- اختياري --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Active ingredient */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود المادة الفعالة
                    </label>
                    <select
                      value={columnMapping.active}
                      onChange={(e) => setColumnMapping({ ...columnMapping, active: e.target.value })}
                      className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500"
                    >
                      <option value="">-- اختياري --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Strip price */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      عمود سعر الشريط <span className="text-[10px] font-normal text-gray-400">(للأقراص فقط)</span>
                    </label>
                    <select
                      value={columnMapping.stripPrice}
                      onChange={(e) => setColumnMapping({ ...columnMapping, stripPrice: e.target.value })}
                      className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white outline-none focus:border-emerald-500"
                    >
                      <option value="">-- اختياري (للأقراص فقط تلقائياً) --</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Import Mode Options */}
              <div className="border border-gray-200 rounded-2xl p-4 bg-white">
                <h4 className="text-xs font-bold text-gray-800 mb-2">طريقة تطبيق البيانات:</h4>
                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs p-2 rounded-xl hover:bg-gray-50 border border-transparent hover:border-gray-200">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                      className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div>
                      <span className="font-bold text-gray-900 block">
                        إضافة للمخزون الحالي وتحديث الأسعار (موصى به)
                      </span>
                      <span className="text-[11px] text-gray-500">
                        سيتم الاحتفاظ بالأدوية الحالية، وتحديث سعر ورصيد أي دواء مكرر، وإضافة الأصناف الجديدة.
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer text-xs p-2 rounded-xl hover:bg-gray-50 border border-transparent hover:border-gray-200">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="mt-0.5 text-rose-600 focus:ring-rose-500"
                    />
                    <div>
                      <span className="font-bold text-rose-800 block">
                        استبدال كامل للمخزون (مسح الأدوية الحالية والاعتماد فقط على الشيت)
                      </span>
                      <span className="text-[11px] text-gray-500">
                        سيتم استبدال الـ {existingCount} صنف الموجودين حالياً بأصناف شيت الإكسيل بالكامل.
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Live Preview Table */}
              <div>
                <h4 className="text-xs font-black text-gray-800 mb-2 flex items-center justify-between">
                  <span>معاينة لأول 5 أصناف من الشيت:</span>
                  <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                    إجمالي الأصناف: {rawRows.length} صنف
                  </span>
                </h4>
                <div className="border border-gray-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-gray-100 border-b border-gray-200 text-gray-600 font-bold">
                      <tr>
                        <th className="p-2">اسم الصنف</th>
                        <th className="p-2">التصنيف التلقائي</th>
                        <th className="p-2">السعر</th>
                        <th className="p-2">الشريط</th>
                        <th className="p-2">الرصيد</th>
                        <th className="p-2">الباركود</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {previewMedicines.map((m, i) => {
                        const badge = getCategoryBadgeInfo(getMedicineCategory(m));
                        const hasStrip = isMedicineDivisibleIntoStrips(m);
                        return (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="p-2 font-bold text-gray-900">
                              <div>{m.name}</div>
                              {m.nameEn && m.nameEn !== m.name && (
                                <div className="text-[10px] font-normal text-gray-500" dir="ltr">{m.nameEn}</div>
                              )}
                            </td>
                            <td className="p-2">
                              <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.className}`}>
                                <span>{badge.icon}</span>
                                <span>{badge.label}</span>
                              </span>
                            </td>
                            <td className="p-2 text-emerald-700 font-bold">{m.price} ج.م</td>
                            <td className="p-2 text-[11px] font-bold text-teal-700">
                              {hasStrip ? `${m.stripPrice || 0} ج.م` : <span className="text-gray-400 font-normal">بدون شريط</span>}
                            </td>
                            <td className="p-2">{m.qty} {m.unit1 || 'وحدة'}</td>
                            <td className="p-2 font-mono text-[11px] text-gray-400">{m.barcode || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Buttons */}
        <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3 flex-shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            إلغاء
          </button>

          {step === 'mapping' && (
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={!columnMapping.name || !columnMapping.price || isSaving}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer ${
                !columnMapping.name || !columnMapping.price || isSaving
                  ? 'bg-gray-400 cursor-not-allowed'
                  : 'bg-emerald-600 hover:bg-emerald-700 active:scale-95'
              }`}
            >
              {isSaving ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {isSaving
                  ? 'جاري حفظ الأدوية في قاعدة البيانات السحابية...'
                  : `تأكيد استيراد وحفظ ${getMappedMedicines().length} صنف 🚀`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
