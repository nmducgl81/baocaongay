import React, { useState, useMemo } from 'react';
import { SalesRecord, User } from '../types';
import { X, Pencil, Search, Layout, ChevronDown, Trash2, AlertTriangle, ArrowUp, ArrowDown, Users, Map, User as UserIcon, ChevronRight, RotateCcw, CalendarOff, Download } from 'lucide-react';
import * as XLSX from 'xlsx';

interface SalesTableProps {
  data: SalesRecord[];
  onRowClick: (dsaCode: string) => void;
  onEdit: (record: SalesRecord) => void;
  onApprove: (record: SalesRecord, isApproved: boolean) => void;
  onDelete?: (recordId: string) => void;
  currentUser: User;
  statusFilter: string;
  isLoading?: boolean;
}

type TableScope = 'dsa' | 'dss' | 'sm';

export const SalesTable: React.FC<SalesTableProps> = ({ 
  data, onRowClick, onEdit, onApprove, onDelete, currentUser, statusFilter, isLoading = false
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const [deleteRecordId, setDeleteRecordId] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ isOpen: boolean; ids: string[]; name: string } | null>(null);
  const [tableScope, setTableScope] = useState<TableScope>('dsa');
  
  const [internalFilter, setInternalFilter] = useState<{ smName?: string; dss?: string } | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const canShowDSS = !['DSA'].includes(currentUser.role);
  const canShowSM = !['DSA', 'DSS', 'SM'].includes(currentUser.role);
  const canExport = ['DSS', 'SM', 'RSM', 'ADMIN'].includes(currentUser.role);
  
  const showToolbar = currentUser.role !== 'DSA';
  const canConfigureColumns = currentUser.role === 'ADMIN' || ['RSM', 'SM', 'DSS'].includes(currentUser.role);

  const [visibleColumns, setVisibleColumns] = useState({
        id: false, 
        dss: true,
        sm: true,
        approval: true,
        directApp: true,
        directLoan: true,
        directBanca: true,
        directRol: true,
        customerCare: true,
        marketActivity: true,
        newCtv: true,
        liveSessions: true
  });

  const toggleColumn = (key: keyof typeof visibleColumns) => setVisibleColumns(prev => ({ ...prev, [key]: !prev[key] }));
  const formatCurrency = (val: number) => new Intl.NumberFormat('vi-VN').format(Number.isFinite(val) ? val : 0);
  
  const canDeleteSummary = ['ADMIN', 'RSM'].includes(currentUser.role);

  const handleTabChange = (scope: TableScope) => {
      setTableScope(scope);
      setInternalFilter(null);
  };

  const handleSummaryClick = (record: any) => {
      if (statusFilter === 'Chưa báo cáo') return;

      if (tableScope === 'sm') {
          setInternalFilter({ smName: record.name });
          setTableScope('dss');
      } else if (tableScope === 'dss') {
          setInternalFilter(prev => ({ ...(prev || {}), dss: record.name }));
          setTableScope('dsa');
      } else if (tableScope === 'dsa') {
          onRowClick(record.dsaCode);
      }
  };

  const resetDrillDown = () => {
      setInternalFilter(null);
      if (canShowSM) setTableScope('sm');
      else if (canShowDSS) setTableScope('dss');
      else setTableScope('dsa');
  };

  const displayRecords = useMemo(() => {
     if (isLoading) return [];

     const term = searchTerm.toLowerCase();
     let records = data.filter(record => {
        if (!record) return false;
        const matchesSearch = (record.name || '').toLowerCase().includes(term) || (record.dsaCode || '').toLowerCase().includes(term);
        let matchesInternal = true;
        if (internalFilter) {
            if (internalFilter.smName && record.smName !== internalFilter.smName) matchesInternal = false;
            if (internalFilter.dss && (record.dss || '').trim() !== internalFilter.dss.trim()) matchesInternal = false;
        }
        return matchesSearch && matchesInternal;
     });

     if (statusFilter === 'Chưa báo cáo') {
         const missingGroups: Record<string, any> = {};
         records.forEach(r => {
             const codeKey = r.dsaCode || r.name || 'UNKNOWN';
             if (!missingGroups[codeKey]) {
                 missingGroups[codeKey] = {
                     ...r,
                     id: `group-missing-${codeKey}`,
                     missingDates: r.reportDate ? [r.reportDate] : [],
                     missingCount: 1
                 };
             } else {
                 if (r.reportDate) missingGroups[codeKey].missingDates.push(r.reportDate);
                 missingGroups[codeKey].missingCount++;
             }
         });
         const groupedRecords = Object.values(missingGroups);
         groupedRecords.sort((a, b) => b.missingCount - a.missingCount);
         groupedRecords.forEach(g => {
             g.missingDates.sort((d1: string, d2: string) => (d2 || '').localeCompare(d1 || ''));
         });
         return groupedRecords;
     }

    const groupBy = tableScope === 'dss' ? 'dss' : (tableScope === 'sm' ? 'smName' : 'dsaCode');
    const groups: Record<string, any> = {};

    records.forEach(r => {
        let key = (r as any)[groupBy];
        if (!key) key = 'Unknown';

        if (!groups[key]) {
            groups[key] = {
                ...r,
                id: `group-${key}`,
                name: tableScope === 'dsa' ? (r.name || key) : key,
                dsaCode: tableScope === 'dsa' ? (r.dsaCode || '') : 'SUMMARY',
                status: 'Tổng hợp',
                approvalStatus: 'Approved',
                directApp: 0, directLoan: 0, directAppCRC: 0, directLoanCRC: 0,
                directVolume: 0, directBanca: 0, 
                directAppFEOL: 0, directLoanFEOL: 0, directVolumeFEOL: 0,
                customerCare: 0, marketActivity: 0, newCtv: 0, liveSessions: 0,
                _childIds: [],
                missingCount: 0
            };
        }

        if (r.status === 'Chưa báo cáo') {
            groups[key].missingCount += 1;
        }

        const g = groups[key];
        g.directApp += (r.directApp || 0);
        g.directLoan += (r.directLoan || 0);
        g.directAppCRC += (r.directAppCRC || 0);
        g.directLoanCRC += (r.directLoanCRC || 0);
        g.directVolume += (r.directVolume || 0);
        g.directBanca += (r.directBanca || 0);
        g.directAppFEOL += (r.directAppFEOL || 0);
        g.directLoanFEOL += (r.directLoanFEOL || 0);
        g.directVolumeFEOL += (r.directVolumeFEOL || 0);
        g.customerCare += (r.customerCare || 0);
        g.marketActivity += (r.marketActivity || 0);
        g.newCtv += (r.newCtv || 0);
        g.liveSessions += (r.liveSessions || 0);
        const rid = r.id || '';
        if (rid && !rid.startsWith('virt-') && !rid.startsWith('group-')) {
            g._childIds.push(rid);
        }
    });

    records = Object.values(groups);

     // Sort by LOAN -> APP -> Total 4 activities
     const getScore = (item: any) =>
       (item.directLoan || 0) * 100000 +
       (item.directApp || 0) * 1000 +
       ((item.customerCare || 0) + (item.marketActivity || 0) + (item.newCtv || 0) + (item.liveSessions || 0));

     records.sort((a, b) => {
         const scoreA = getScore(a);
         const scoreB = getScore(b);
         return sortOrder === 'desc' ? scoreB - scoreA : scoreA - scoreB;
     });

     return records;
  }, [data, searchTerm, sortOrder, tableScope, internalFilter, statusFilter, isLoading]);

  const isMissingView = statusFilter === 'Chưa báo cáo';
  const showActionColumn = isMissingView || canDeleteSummary;

  const totalSummary = useMemo(() => {
    if (isMissingView || displayRecords.length === 0) return null;
    return displayRecords.reduce((acc, r) => ({
        directApp: acc.directApp + (r.directApp || 0),
        directLoan: acc.directLoan + (r.directLoan || 0),
        directAppCRC: acc.directAppCRC + (r.directAppCRC || 0),
        directLoanCRC: acc.directLoanCRC + (r.directLoanCRC || 0),
        directVolume: acc.directVolume + (r.directVolume || 0),
        directBanca: acc.directBanca + (r.directBanca || 0),
        directAppFEOL: acc.directAppFEOL + (r.directAppFEOL || 0),
        directLoanFEOL: acc.directLoanFEOL + (r.directLoanFEOL || 0),
        directVolumeFEOL: acc.directVolumeFEOL + (r.directVolumeFEOL || 0),
        customerCare: acc.customerCare + (r.customerCare || 0),
        marketActivity: acc.marketActivity + (r.marketActivity || 0),
        newCtv: acc.newCtv + (r.newCtv || 0),
        liveSessions: acc.liveSessions + (r.liveSessions || 0),
    }), {
        directApp: 0, directLoan: 0, directAppCRC: 0, directLoanCRC: 0,
        directVolume: 0, directBanca: 0,
        directAppFEOL: 0, directLoanFEOL: 0, directVolumeFEOL: 0,
        customerCare: 0, marketActivity: 0, newCtv: 0, liveSessions: 0
    });
  }, [displayRecords, isMissingView]);

  const handleExportExcel = () => {
    const exportData = displayRecords.map((record, index) => {
        const rolValue = (record.directVolume || 0) > 0 ? ((record.directBanca || 0) / record.directVolume) * 100 : 0;
        const rolDisplay = rolValue.toFixed(1) + '%';
        
        return {
            'STT': index + 1,
            'Tên': record.name || '',
            'Mã DSA': record.dsaCode !== 'SUMMARY' ? (record.dsaCode || '') : '',
            'DSS': record.dss || '',
            'Khu Vực (SM)': record.smName || '',
            'APP': record.directApp || 0,
            'LOAN': record.directLoan || 0,
            'Banca': record.directBanca || 0,
            'Rol (%)': rolDisplay,
            'CHĂM SÓC KH CŨ TRONG THÁNG': record.customerCare || 0,
            'ĐLK MỚI TRONG THÁNG': record.marketActivity || 0,
            'CTV MỚI TRONG THÁNG': record.newCtv || 0,
            'SỐ PHIÊN LIVE TRONG THÁNG': record.liveSessions || 0
        };
    });

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Báo cáo");
    XLSX.writeFile(wb, `Bao_cao_Sale_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="flex flex-col space-y-4 w-full">
      {/* SCOPE TABS & BREADCRUMB */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex flex-col md:flex-row md:items-center gap-2">
              <div className="flex space-x-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl w-fit overflow-x-auto max-w-full no-scrollbar">
                  {!isMissingView ? (
                      <>
                        <button onClick={() => handleTabChange('dsa')} className={`px-3 md:px-4 py-2 rounded-lg text-xs md:text-sm font-bold flex items-center transition-all whitespace-nowrap ${tableScope === 'dsa' ? 'bg-white dark:bg-gray-700 text-emerald-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                            <UserIcon size={16} className="mr-1 md:mr-2"/> Chi tiết
                        </button>
                        {canShowDSS && (
                            <button onClick={() => handleTabChange('dss')} className={`px-3 md:px-4 py-2 rounded-lg text-xs md:text-sm font-bold flex items-center transition-all whitespace-nowrap ${tableScope === 'dss' ? 'bg-white dark:bg-gray-700 text-purple-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                                <Users size={16} className="mr-1 md:mr-2"/> Team
                            </button>
                        )}
                        {canShowSM && (
                            <button onClick={() => handleTabChange('sm')} className={`px-3 md:px-4 py-2 rounded-lg text-xs md:text-sm font-bold flex items-center transition-all whitespace-nowrap ${tableScope === 'sm' ? 'bg-white dark:bg-gray-700 text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'}`}>
                                <Map size={16} className="mr-1 md:mr-2"/> Khu Vực
                            </button>
                        )}
                      </>
                  ) : (
                      <div className="px-4 py-2 rounded-lg text-sm font-bold flex items-center bg-red-50 text-red-600 border border-red-200 shadow-sm animate-in fade-in whitespace-nowrap">
                          <CalendarOff size={16} className="mr-2"/> Danh sách thiếu báo cáo (Gom nhóm)
                      </div>
                  )}
              </div>

              {internalFilter && !isMissingView && (
                  <div className="flex items-center text-sm bg-orange-50 dark:bg-orange-900/20 px-3 py-1.5 rounded-lg border border-orange-200 dark:border-orange-800 animate-in fade-in slide-in-from-left-4 overflow-x-auto max-w-full">
                      <button onClick={resetDrillDown} className="text-gray-500 hover:text-orange-600 flex-shrink-0"><RotateCcw size={14}/></button>
                      <span className="mx-2 text-gray-400">|</span>
                      <span className="font-bold text-gray-600 dark:text-gray-300 whitespace-nowrap">Xem:</span>
                      {internalFilter.smName && (
                          <>
                            <ChevronRight size={14} className="mx-1 text-gray-400 flex-shrink-0"/>
                            <span className="font-bold text-blue-600 whitespace-nowrap">{internalFilter.smName}</span>
                          </>
                      )}
                      {internalFilter.dss && (
                          <>
                            <ChevronRight size={14} className="mx-1 text-gray-400 flex-shrink-0"/>
                            <span className="font-bold text-purple-600 whitespace-nowrap">{internalFilter.dss}</span>
                          </>
                      )}
                      <button onClick={() => setInternalFilter(null)} className="ml-3 text-xs bg-white border px-2 py-0.5 rounded text-gray-500 hover:text-red-500 hover:border-red-200 whitespace-nowrap">Xóa lọc</button>
                  </div>
              )}
          </div>
      </div>

      {showToolbar && (
        <div className="flex flex-col md:flex-row justify-between items-center gap-2">
            <div className="bg-emerald-50/80 dark:bg-emerald-900/20 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 shadow-sm flex items-center w-full max-w-md focus-within:ring-2 focus-within:ring-emerald-400 focus-within:bg-white dark:focus-within:bg-gray-800 transition-all duration-300">
                <Search size={20} className="text-emerald-600 dark:text-emerald-400 mr-2" />
                <input type="text" placeholder="Tìm kiếm tên..." className="flex-1 bg-transparent border-none focus:ring-0 text-sm p-0 text-emerald-900 dark:text-emerald-100 font-semibold" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}/>
                {searchTerm && <button onClick={() => setSearchTerm('')} className="text-emerald-400 hover:text-red-500"><X size={16} /></button>}
            </div>
            
            <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto">
                {!isMissingView && (
                    <button 
                    onClick={() => setSortOrder(prev => prev === 'desc' ? 'asc' : 'desc')} 
                    className="flex items-center space-x-2 px-3 py-2.5 rounded-lg border border-gray-200 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all text-sm font-bold shadow-sm whitespace-nowrap"
                    >
                    {sortOrder === 'desc' ? <ArrowDown size={18} className="text-emerald-600"/> : <ArrowUp size={18} className="text-orange-500"/>}
                    <span className="hidden md:inline">{sortOrder === 'desc' ? 'Cao nhất' : 'Thấp nhất'}</span>
                    </button>
                )}

                {canExport && !isMissingView && (
                    <button 
                        onClick={handleExportExcel}
                        className="flex items-center space-x-2 px-3 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-all text-sm font-bold shadow-sm whitespace-nowrap"
                    >
                        <Download size={18} />
                        <span className="hidden md:inline">Xuất Excel</span>
                    </button>
                )}

                {canConfigureColumns && !isMissingView && (
                <div className="relative">
                    <button onClick={() => setShowColumnSettings(!showColumnSettings)} className={`flex items-center space-x-2 px-4 py-2.5 rounded-lg border transition-all text-sm font-bold ${showColumnSettings ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-white dark:bg-gray-800 border-gray-200 text-gray-600'}`}>
                        <Layout size={18} /><span className="hidden md:inline">Hiển thị</span><ChevronDown size={14} className={`${showColumnSettings ? 'rotate-180' : ''}`} />
                    </button>
                    {showColumnSettings && (
                        <>
                            <div className="fixed inset-0 z-20" onClick={() => setShowColumnSettings(false)}></div>
                            <div className="absolute right-0 top-full mt-2 w-72 max-w-[90vw] bg-white dark:bg-gray-800 border border-gray-200 rounded-xl shadow-xl z-30 overflow-hidden animate-in fade-in zoom-in-95">
                                <div className="p-3 border-b border-gray-100 bg-gray-50 flex justify-between items-center"><span className="font-bold text-sm">Tùy chỉnh bảng</span><button onClick={() => setShowColumnSettings(false)}><X size={16}/></button></div>
                                <div className="max-h-[400px] overflow-y-auto p-2">
                                    <div className="mb-3">
                                        <div className="text-xs font-bold text-emerald-600 uppercase mb-2 px-2">Thông tin</div>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.id} onChange={() => toggleColumn('id')} className="mr-3"/><span>ID (Debug)</span></label>
                                        {canShowDSS && <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.dss} onChange={() => toggleColumn('dss')} className="mr-3"/><span>DSS</span></label>}
                                        {canShowSM && <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.sm} onChange={() => toggleColumn('sm')} className="mr-3"/><span>SM</span></label>}
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.approval} onChange={() => toggleColumn('approval')} className="mr-3"/><span>Trạng thái duyệt</span></label>
                                    </div>
                                    <div className="mb-3">
                                        <div className="text-xs font-bold text-blue-600 uppercase mb-2 px-2">Sản phẩm</div>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.directApp} onChange={() => toggleColumn('directApp')} className="mr-3"/><span>APP</span></label>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.directLoan} onChange={() => toggleColumn('directLoan')} className="mr-3"/><span>LOAN</span></label>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.directBanca} onChange={() => toggleColumn('directBanca')} className="mr-3"/><span>Banca</span></label>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.directRol} onChange={() => toggleColumn('directRol')} className="mr-3"/><span>Rol (%)</span></label>
                                    </div>
                                    <div className="mb-3">
                                        <div className="text-xs font-bold text-amber-600 uppercase mb-2 px-2">Hoạt động</div>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.customerCare} onChange={() => toggleColumn('customerCare')} className="mr-3"/><span>Chăm sóc KH cũ trong tháng</span></label>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.marketActivity} onChange={() => toggleColumn('marketActivity')} className="mr-3"/><span>ĐLK mới trong tháng</span></label>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.newCtv} onChange={() => toggleColumn('newCtv')} className="mr-3"/><span>CTV mới trong tháng</span></label>
                                        <label className="flex items-center px-2 py-1.5 hover:bg-emerald-50 rounded cursor-pointer"><input type="checkbox" checked={visibleColumns.liveSessions} onChange={() => toggleColumn('liveSessions')} className="mr-3 accent-emerald-600"/><span className="text-emerald-700 font-medium">Số phiên Live trong tháng</span></label>
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>
                )}
            </div>
        </div>
      )}

      {/* TABLE CONTAINER */}
      <div className="w-full border border-gray-300 dark:border-gray-700 rounded-lg shadow-md bg-white dark:bg-gray-800 flex flex-col h-[65dvh] md:h-[calc(100vh-140px)] relative">
        <div className="overflow-auto flex-1 relative custom-scrollbar rounded-lg">
          <table className="min-w-max border-collapse w-full text-xs md:text-sm">
            <thead className="bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 sticky top-0 z-40">
              <tr className="uppercase bg-emerald-500 text-white font-bold text-xs">
                <th className="border border-gray-300 dark:border-gray-600 p-2 sticky left-0 z-50 bg-emerald-700 w-[40px] min-w-[40px] max-w-[40px] text-center">TT</th>
                
                {visibleColumns.id && <th className="border border-gray-300 p-2 min-w-[60px] bg-gray-600">ID</th>}
                
                <th className="border border-gray-300 dark:border-gray-600 p-2 sticky left-[40px] z-50 bg-emerald-700 w-[130px] min-w-[130px] max-w-[130px] md:w-[200px] md:min-w-[200px] md:max-w-[200px] text-left shadow-lg">
                    {isMissingView ? (
                        <><div>Nhân sự</div><div>(DSA)</div></>
                    ) : (tableScope === 'dsa' ? (
                        <><div>Nhân sự</div><div>(DSA)</div></>
                    ) : tableScope === 'dss' ? (
                        <><div>Team</div><div>(DSS)</div></>
                    ) : (
                        <><div>Khu Vực</div><div>(SM)</div></>
                    ))}
                </th>

                {(tableScope === 'dsa' || isMissingView) && canShowDSS && visibleColumns.dss && <th className="border border-gray-300 p-2 min-w-[80px]">DSS</th>}
                {(tableScope === 'dsa' || isMissingView) && canShowSM && visibleColumns.sm && <th className="border border-gray-300 p-2 min-w-[60px]">SM</th>}
                
                {tableScope === 'dss' && canShowSM && !isMissingView && <th className="border border-gray-300 p-2 min-w-[60px]">SM</th>}

                {showActionColumn && (
                    <th className="border border-gray-300 p-2 min-w-[40px] bg-gray-600 text-left">
                        {isMissingView ? (
                            <><div>Danh sách</div><div>ngày thiếu</div></>
                        ) : 'Xóa'}
                    </th>
                )}

                {!isMissingView && (
                    <>
                        {visibleColumns.directApp && <th className="border border-gray-300 p-2 bg-emerald-50 text-gray-800 min-w-[60px]">APP</th>}
                        {visibleColumns.directLoan && <th className="border border-gray-300 p-2 bg-emerald-50 text-gray-800 min-w-[60px]">LOAN</th>}
                        {visibleColumns.directBanca && <th className="border border-gray-300 p-2 bg-emerald-50 text-gray-800 min-w-[90px]">Banca</th>}
                        {visibleColumns.directRol && <th className="border border-gray-300 p-2 bg-emerald-50 text-gray-800 min-w-[50px]"><div>Rol</div><div>(%)</div></th>}
                        
                        {visibleColumns.customerCare && (
                            <th className="border border-gray-300 p-2 bg-amber-50 text-amber-900 min-w-[115px]">
                                <div>Chăm sóc KH cũ</div>
                                <div>trong tháng</div>
                            </th>
                        )}
                        {visibleColumns.marketActivity && (
                            <th className="border border-gray-300 p-2 bg-amber-50 text-amber-900 min-w-[100px]">
                                <div>ĐLK mới</div>
                                <div>trong tháng</div>
                            </th>
                        )}
                        {visibleColumns.newCtv && (
                            <th className="border border-gray-300 p-2 bg-amber-50 text-amber-900 min-w-[100px]">
                                <div>CTV mới</div>
                                <div>trong tháng</div>
                            </th>
                        )}
                        {visibleColumns.liveSessions && (
                            <th className="border border-gray-300 p-2 bg-emerald-50 text-emerald-900 min-w-[110px]">
                                <div>Số phiên Live</div>
                                <div>trong tháng</div>
                            </th>
                        )}
                    </>
                )}
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300">
              
              {/* SKELETON LOADING STATE */}
              {isLoading && (
                  Array.from({ length: 10 }).map((_, idx) => (
                      <tr key={`skeleton-${idx}`} className="animate-pulse bg-white">
                          <td className="border p-2"><div className="h-4 bg-gray-200 rounded w-full"></div></td>
                          <td className="border p-2"><div className="h-4 bg-gray-200 rounded w-full"></div></td>
                          {visibleColumns.directApp && <td className="border p-2"><div className="h-4 bg-gray-100 rounded w-full"></div></td>}
                          {visibleColumns.directLoan && <td className="border p-2"><div className="h-4 bg-gray-100 rounded w-full"></div></td>}
                          {visibleColumns.directBanca && <td className="border p-2"><div className="h-4 bg-gray-100 rounded w-full"></div></td>}
                          <td colSpan={10} className="border p-2"></td>
                      </tr>
                  ))
              )}

              {/* SUBTOTAL ROW */}
              {totalSummary && !isMissingView && !isLoading && (
                <tr className="bg-yellow-50 dark:bg-yellow-900/30 font-bold text-xs md:text-sm border-b-2 border-yellow-200 dark:border-yellow-700/50 hover:bg-yellow-100 dark:hover:bg-yellow-900/40 transition-colors">
                    <td className="border border-gray-300 dark:border-gray-600 p-2 text-center sticky left-0 z-30 bg-yellow-100 dark:bg-yellow-800 text-yellow-700 dark:text-yellow-200 w-[40px] max-w-[40px] min-w-[40px]">
                        Σ
                    </td>
                    {visibleColumns.id && <td className="border border-gray-300 p-2 bg-yellow-50 dark:bg-yellow-900/20 text-center">-</td>}
                    
                    <td className="border border-gray-300 dark:border-gray-600 p-2 sticky left-[40px] z-30 bg-yellow-100 dark:bg-yellow-800 text-yellow-900 dark:text-yellow-100 shadow-lg w-[130px] min-w-[130px] max-w-[130px] md:w-[200px] md:min-w-[200px] md:max-w-[200px] truncate uppercase tracking-tight">
                        TỔNG ({displayRecords.length})
                    </td>

                    {(tableScope === 'dsa') && canShowDSS && visibleColumns.dss && <td className="border border-gray-300 dark:border-gray-600 p-2 bg-yellow-50 dark:bg-yellow-900/20"></td>}
                    {(tableScope === 'dsa') && canShowSM && visibleColumns.sm && <td className="border border-gray-300 dark:border-gray-600 p-2 bg-yellow-50 dark:bg-yellow-900/20"></td>}
                    {tableScope === 'dss' && canShowSM && <td className="border border-gray-300 dark:border-gray-600 p-2 bg-yellow-50 dark:bg-yellow-900/20"></td>}

                    {showActionColumn && <td className="border border-gray-300 dark:border-gray-600 p-2 bg-yellow-50 dark:bg-yellow-900/20"></td>}

                    {visibleColumns.directApp && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center text-emerald-800 dark:text-emerald-300 tabular-nums">{totalSummary.directApp}</td>}
                    {visibleColumns.directLoan && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center text-red-700 dark:text-red-300 tabular-nums">{totalSummary.directLoan}</td>}
                    {visibleColumns.directBanca && <td className="border border-gray-300 dark:border-gray-600 p-2 text-right text-blue-800 dark:text-blue-300 tabular-nums">{formatCurrency(totalSummary.directBanca)}</td>}
                    {visibleColumns.directRol && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center text-purple-800 dark:text-purple-300 tabular-nums">
                        {totalSummary.directVolume > 0 ? ((totalSummary.directBanca / totalSummary.directVolume) * 100).toFixed(1) + '%' : '0%'}
                    </td>}
                    
                    {visibleColumns.customerCare && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums">{totalSummary.customerCare}</td>}
                    {visibleColumns.marketActivity && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums">{totalSummary.marketActivity}</td>}
                    {visibleColumns.newCtv && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums">{totalSummary.newCtv}</td>}
                    {visibleColumns.liveSessions && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums text-emerald-700 bg-emerald-50/50">{totalSummary.liveSessions}</td>}
                </tr>
              )}

              {displayRecords.length > 0 && !isLoading ? (
                displayRecords.map((row, index) => {
                  const rolValue = (row.directVolume || 0) > 0 ? ((row.directBanca || 0) / row.directVolume) * 100 : 0;
                  const rolDisplay = rolValue.toFixed(1) + '%';
                  const childIds = Array.isArray((row as any)._childIds) ? (row as any)._childIds : [];
                  
                  if (isMissingView) {
                      const missingDates = Array.isArray((row as any).missingDates) ? (row as any).missingDates : [];
                      const missingCount = (row as any).missingCount || 0;

                      return (
                        <tr key={row.id} className="hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-xs md:text-sm font-medium bg-red-50/30 dark:bg-red-900/10">
                            <td className="border border-gray-300 dark:border-gray-600 p-2 text-center sticky left-0 z-30 font-medium bg-white dark:bg-gray-800 text-red-600 w-[40px] max-w-[40px] min-w-[40px]">
                                {index + 1}
                            </td>
                            {visibleColumns.id && <td className="border border-gray-300 p-2 text-center font-mono text-[9px] text-gray-400">{row.id}</td>}
                            
                            <td className="border border-gray-300 dark:border-gray-600 p-2 sticky left-[40px] z-30 uppercase font-bold bg-white dark:bg-gray-800 text-emerald-800 dark:text-emerald-400 shadow-lg w-[130px] min-w-[130px] max-w-[130px] md:w-[200px] md:min-w-[200px] md:max-w-[200px] truncate">
                                <span>{row.name}</span>
                                <span className="ml-2 text-xs text-red-500 bg-red-100 px-1.5 py-0.5 rounded-full inline-block">{missingCount}</span>
                            </td>

                            {canShowDSS && visibleColumns.dss && <td className="border border-gray-300 dark:border-gray-600 p-2 whitespace-nowrap text-xs font-medium text-purple-700">{row.dss}</td>}
                            {canShowSM && visibleColumns.sm && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center text-xs font-medium text-blue-700">{row.smName}</td>}

                            {showActionColumn && (
                                <td className="border border-gray-300 dark:border-gray-600 p-2">
                                    <div className="flex flex-wrap gap-1.5">
                                        {missingDates.map((date: string) => {
                                            const parts = (date || '').split('-');
                                            const shortDate = parts.length === 3 ? `${parts[2]}-${parts[1]}` : date;
                                            return (
                                                <button 
                                                    key={date}
                                                    onClick={() => onEdit({ ...row, reportDate: date })}
                                                    className="px-2 py-1 text-xs font-bold bg-white border border-red-200 text-red-600 rounded hover:bg-red-500 hover:text-white transition-colors shadow-sm flex items-center"
                                                >
                                                    {shortDate} <Pencil size={10} className="ml-1 opacity-50"/>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </td>
                            )}
                        </tr>
                      );
                  }

                  return (
                    <tr key={row.id} className="hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-xs md:text-sm font-medium">
                      <td className="border border-gray-300 dark:border-gray-600 p-2 text-center sticky left-0 z-30 font-medium bg-white dark:bg-gray-800 w-[40px] max-w-[40px] min-w-[40px]">
                          {index + 1}
                      </td>
                      {visibleColumns.id && <td className="border border-gray-300 p-2 text-center font-mono text-[9px] text-gray-400">{row.id}</td>}
                      
                      <td 
                        className="border border-gray-300 dark:border-gray-600 p-2 sticky left-[40px] z-30 uppercase font-bold cursor-pointer hover:text-blue-600 hover:underline bg-white dark:bg-gray-800 text-emerald-800 dark:text-emerald-400 shadow-lg w-[130px] min-w-[130px] max-w-[130px] md:w-[200px] md:min-w-[200px] md:max-w-[200px] truncate" 
                        onClick={() => handleSummaryClick(row)}
                        title={row.name}
                      >
                        {row.name}
                        {childIds.length > 0 && <span className="ml-2 text-[10px] text-gray-400 font-normal">({childIds.length})</span>}
                      </td>
                      
                      {tableScope === 'dsa' && canShowDSS && visibleColumns.dss && <td className="border border-gray-300 dark:border-gray-600 p-2 whitespace-nowrap text-xs font-medium text-purple-700">{row.dss}</td>}
                      {tableScope === 'dsa' && canShowSM && visibleColumns.sm && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center text-xs font-medium text-blue-700">{row.smName}</td>}
                      
                      {tableScope === 'dss' && canShowSM && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center text-xs font-bold text-blue-700">{row.smName}</td>}

                      {showActionColumn && (
                          <td className="border border-gray-300 dark:border-gray-600 p-2 text-center whitespace-nowrap">
                              {canDeleteSummary && childIds.length > 0 ? (
                                  <button 
                                    onClick={() => setDeleteConfirm({isOpen: true, ids: childIds, name: row.name})}
                                    className="text-red-400 hover:text-red-600 p-1 rounded" 
                                  >
                                      <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                              ) : null}
                          </td>
                      )}

                      {visibleColumns.directApp && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums">{row.directApp || 0}</td>}
                      {visibleColumns.directLoan && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center text-red-600 font-medium tabular-nums">{row.directLoan || 0}</td>}
                      {visibleColumns.directBanca && <td className="border border-gray-300 dark:border-gray-600 p-2 text-right text-emerald-600 tabular-nums">{formatCurrency(row.directBanca || 0)}</td>}
                      {visibleColumns.directRol && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center font-bold text-blue-600 tabular-nums">{rolDisplay}</td>}
                      
                      {visibleColumns.customerCare && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums">{row.customerCare || 0}</td>}
                      {visibleColumns.marketActivity && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums">{row.marketActivity || 0}</td>}
                      {visibleColumns.newCtv && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums">{row.newCtv || 0}</td>}
                      {visibleColumns.liveSessions && <td className="border border-gray-300 dark:border-gray-600 p-2 text-center tabular-nums text-emerald-700 bg-emerald-50/50">{row.liveSessions || 0}</td>}
                    </tr>
                  );
                })
              ) : (
                !isLoading && <tr><td colSpan={20} className="text-center p-8 text-gray-500 italic">Không tìm thấy dữ liệu</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {deleteRecordId && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="bg-white rounded-xl p-6 text-center max-w-sm w-full">
                    <AlertTriangle className="mx-auto text-red-600 mb-4" size={32} />
                    <h3 className="text-lg font-bold mb-2">Xác nhận xóa?</h3>
                    <p className="text-sm text-gray-600 mb-6">Hành động này không thể hoàn tác.</p>
                    <div className="flex gap-3">
                        <button onClick={() => setDeleteRecordId(null)} className="flex-1 py-2 bg-gray-100 rounded-lg">Hủy</button>
                        <button onClick={() => { if (onDelete && deleteRecordId) onDelete(deleteRecordId); setDeleteRecordId(null); }} className="flex-1 py-2 bg-red-600 text-white rounded-lg">Xóa Ngay</button>
                    </div>
                </div>
            </div>
        )}
        
        {deleteConfirm && deleteConfirm.isOpen && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                <div className="bg-white rounded-xl p-6 text-center max-w-sm w-full">
                    <AlertTriangle className="mx-auto text-red-600 mb-4" size={32} />
                    <h3 className="text-lg font-bold mb-2">Xác nhận xóa nhóm?</h3>
                    <p className="text-sm text-gray-600 mb-2">Bạn đang xóa nhóm <b>{deleteConfirm.name}</b></p>
                    <p className="text-xs text-red-500 mb-6">Hành động này sẽ xóa vĩnh viễn {deleteConfirm.ids.length} bản ghi báo cáo con.</p>
                    <div className="flex gap-3">
                        <button onClick={() => setDeleteConfirm(null)} className="flex-1 py-2 bg-gray-100 rounded-lg font-bold">Hủy</button>
                        <button onClick={() => { 
                             if (onDelete) {
                                 deleteConfirm.ids.forEach(id => onDelete(id));
                             }
                             setDeleteConfirm(null); 
                        }} className="flex-1 py-2 bg-red-600 text-white rounded-lg font-bold shadow-lg">Xóa {deleteConfirm.ids.length} mục</button>
                    </div>
                </div>
            </div>
        )}
      </div>
    </div>
  );
};
