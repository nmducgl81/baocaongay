import { useState, useEffect, useCallback } from 'react';
import { SalesRecord } from '../types';
import { db, ensureAuth } from '../services/firebase';
import { collection, getDocs, onSnapshot, doc, setDoc, deleteDoc, query, where, writeBatch } from 'firebase/firestore';
import { generateMockData } from '../services/mockData';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const isValidDateRange = (start: string, end: string) =>
  DATE_REGEX.test(start) && DATE_REGEX.test(end) && start <= end;

const safeSaveSalesCache = (records: SalesRecord[]) => {
  try {
    localStorage.setItem('sales_records', JSON.stringify(records));
  } catch (e) {
    console.warn("Unable to persist sales_records to localStorage:", e);
  }
};

export const useSalesData = (startDate: string, endDate: string) => {
  const [allData, setAllData] = useState<SalesRecord[]>(() => {
    try {
        const saved = localStorage.getItem('sales_records');
        const parsed = saved ? JSON.parse(saved) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        console.warn("Corrupted sales data in localStorage, resetting.", e);
        try { localStorage.removeItem('sales_records'); } catch {}
        return [];
    }
  });
  
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const mergeRangeData = useCallback((remoteSales: SalesRecord[]) => {
    setAllData(prevData => {
      const keptRecords = prevData.filter(r => !r.reportDate || r.reportDate < startDate || r.reportDate > endDate);
      const merged = [...keptRecords, ...remoteSales];
      merged.sort((a, b) => (b.reportDate || '').localeCompare(a.reportDate || ''));
      safeSaveSalesCache(merged);
      return merged;
    });
    try { localStorage.setItem('ts_sales', Date.now().toString()); } catch {}
    setLastUpdated(new Date());
  }, [startDate, endDate]);

  // Real-time Firestore listener for current date range
  useEffect(() => {
    if (!isValidDateRange(startDate, endDate)) return;

    if (!db) {
      setIsOnline(false);
      setAllData(prev => (prev.length === 0 ? generateMockData() : prev));
      return;
    }

    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    const subscribe = async () => {
      setIsLoading(true);
      try {
        const authResult = await ensureAuth();
        if (!isMounted) return;

        if (!authResult.success) {
          setIsOnline(false);
          setAllData(prev => (prev.length === 0 ? generateMockData() : prev));
          setIsLoading(false);
          return;
        }

        setIsOnline(true);
        const q = query(
          collection(db, "sales_records"),
          where("reportDate", ">=", startDate),
          where("reportDate", "<=", endDate)
        );

        unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            if (!isMounted) return;
            const remoteSales = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as SalesRecord));
            mergeRangeData(remoteSales);
            setIsOnline(true);
            setIsLoading(false);
          },
          (error) => {
            if (!isMounted) return;
            console.error("Sales Snapshot Sync Error", error);
            setIsOnline(false);
            setIsLoading(false);
          }
        );
      } catch (error) {
        if (!isMounted) return;
        console.error("Sales Sync Setup Error", error);
        setIsOnline(false);
        setIsLoading(false);
      }
    };

    subscribe();

    return () => {
      isMounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, [startDate, endDate, mergeRangeData]);

  // Manual force-refresh from Firestore
  const fetchData = useCallback(async () => {
    if (!isValidDateRange(startDate, endDate)) return;

    if (!db) {
      setAllData(prev => (prev.length === 0 ? generateMockData() : prev));
      setIsOnline(false);
      return;
    }

    setIsLoading(true);
    try {
      const authResult = await ensureAuth();
      if (!authResult.success) {
        setIsOnline(false);
        setAllData(prev => (prev.length === 0 ? generateMockData() : prev));
        return;
      }

      setIsOnline(true);
      const q = query(
        collection(db, "sales_records"),
        where("reportDate", ">=", startDate),
        where("reportDate", "<=", endDate)
      );
      const snapshot = await getDocs(q);
      const remoteSales = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as SalesRecord));
      mergeRangeData(remoteSales);
    } catch (error) {
      console.error("Sales Fetch Error", error);
      setIsOnline(false);
    } finally {
      setIsLoading(false);
    }
  }, [startDate, endDate, mergeRangeData]);

  const sanitize = (obj: any) => {
    const clean = JSON.parse(JSON.stringify(obj));
    delete clean._childIds;
    delete clean.missingDates;
    delete clean.missingCount;
    return clean;
  };

  const saveRecord = async (record: SalesRecord) => {
      const cleanRecord = sanitize(record) as SalesRecord;
      setAllData(prev => { 
        const idx = prev.findIndex(r => r.id === cleanRecord.id); 
        let updated; 
        if (idx !== -1) { updated = [...prev]; updated[idx] = cleanRecord; } 
        else { updated = [cleanRecord, ...prev]; } 
        safeSaveSalesCache(updated);
        return updated; 
      });
      setLastUpdated(new Date());
      
      if (db && cleanRecord.id && !cleanRecord.id.startsWith('virt-') && !cleanRecord.id.startsWith('group-')) {
          try {
              const authRes = await ensureAuth();
              if (!authRes.success) return;
              await setDoc(doc(db, "sales_records", cleanRecord.id), cleanRecord);
              setIsOnline(true);
          } catch (e) { console.warn("Save offline", e); }
      }
  };

  const deleteRecord = async (id: string) => {
      if (!id || id.startsWith('virt-') || id.startsWith('group-')) return;
      setAllData(prev => {
          const updated = prev.filter(r => r.id !== id);
          safeSaveSalesCache(updated);
          return updated;
      });
      if (db) {
          try {
              const authRes = await ensureAuth();
              if (!authRes.success) return;
              await deleteDoc(doc(db, "sales_records", id));
          } catch(e) { console.warn("Delete offline", e); }
      }
  };

  const bulkDeleteRecords = async (ids: string[]) => {
      const validIds = ids.filter(id => id && !id.startsWith('virt-') && !id.startsWith('group-'));
      if (validIds.length === 0) return;
      
      setAllData(prev => {
          const updated = prev.filter(r => !validIds.includes(r.id));
          safeSaveSalesCache(updated);
          return updated;
      });
      setLastUpdated(new Date());

      if (db) {
          try {
              const authRes = await ensureAuth();
              if (!authRes.success) return;
              const chunkSize = 400; 
              for (let i = 0; i < validIds.length; i += chunkSize) {
                  const chunk = validIds.slice(i, i + chunkSize);
                  const batch = writeBatch(db);
                  chunk.forEach(id => {
                      batch.delete(doc(db!, "sales_records", id));
                  });
                  await batch.commit();
              }
          } catch (e) {
              console.error("Bulk delete failed", e);
          }
      }
  };

  const importData = async (records: SalesRecord[]) => {
    const validRecords = records
      .filter(r => r && r.id && !r.id.startsWith('virt-') && !r.id.startsWith('group-'))
      .map(r => sanitize(r) as SalesRecord);
    if (validRecords.length === 0) return;

    setAllData(prev => {
        const recordMap = new Map<string, SalesRecord>();
        prev.forEach(r => recordMap.set(r.id, r));
        validRecords.forEach(r => recordMap.set(r.id, r));

        const merged = Array.from(recordMap.values());
        merged.sort((a, b) => (b.reportDate || '').localeCompare(a.reportDate || ''));
        safeSaveSalesCache(merged);
        return merged;
    });
    setLastUpdated(new Date());

    if (db) {
        try {
            const authRes = await ensureAuth();
            if (!authRes.success) return;
            const chunkSize = 400; 
            for (let i = 0; i < validRecords.length; i += chunkSize) {
                const chunk = validRecords.slice(i, i + chunkSize);
                const batch = writeBatch(db);
                chunk.forEach(record => {
                    batch.set(doc(db!, "sales_records", record.id), record);
                });
                await batch.commit();
            }
        } catch (e) {
            console.error("Import to Firebase failed", e);
            alert("Lỗi khi đồng bộ lên Server. Dữ liệu đã được lưu offline.");
        }
    }
  };

  return {
      allData,
      isLoading,
      isOnline,
      lastUpdated,
      refresh: fetchData,
      saveRecord,
      deleteRecord,
      bulkDeleteRecords,
      importData
  };
};