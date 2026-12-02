import { useMemo } from 'react';
import { SalesRecord, User, DashboardStats } from '../types';
import { authService } from '../services/authService';

interface FilterProps {
    allData: SalesRecord[];
    users: User[];
    currentUser: User | null;
    startDate: string;
    endDate: string;
    statusFilter: string;
    smFilter: string;
    dssFilter: string;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const parseUtcDate = (dateStr: string): Date | null => {
    if (!DATE_REGEX.test(dateStr)) return null;
    const d = new Date(`${dateStr}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
};

export const useSalesFilter = ({ 
    allData, users, currentUser, startDate, endDate, statusFilter, smFilter, dssFilter 
}: FilterProps) => {

    // 1. Hierarchy & Permissions Map
    const hierarchyInfo = useMemo(() => {
        if (!currentUser) return { visibleIds: [], hierarchyMap: new Map<string, { dss: string; sm: string }>() };
        
        const visibleIds = authService.getVisibleDSAIds(currentUser, users);
        const hierarchyMap = new Map<string, { dss: string, sm: string }>();
        
        users.forEach(u => {
            if (u.role === 'DSA' && u.dsaCode) {
                let dss = '';
                let sm = '';
                const parent = users.find(p => p.id === u.parentId);
                if (parent) {
                    if (parent.role === 'DSS') {
                        dss = parent.name;
                        const grandParent = users.find(gp => gp.id === parent.parentId);
                        if (grandParent && grandParent.role === 'SM') sm = grandParent.name;
                        else if (grandParent && grandParent.role === 'ADMIN') sm = ''; 
                    } else if (parent.role === 'SM') {
                        sm = parent.name;
                        dss = parent.name; 
                    }
                }
                hierarchyMap.set(u.dsaCode, { dss, sm });
            }
        });
        return { visibleIds, hierarchyMap };
    }, [currentUser, users]);

    // 2. Filter Logic & Virtual Record Generation
    const filteredData = useMemo(() => {
        if (!currentUser) return [];
        const { visibleIds, hierarchyMap } = hierarchyInfo;

        let actualRecords = allData.filter(record => 
            record &&
            visibleIds.includes(record.dsaCode) && 
            record.reportDate >= startDate && 
            record.reportDate <= endDate
        ).map(record => {
            const currentHierarchy = hierarchyMap.get(record.dsaCode);
            if (currentHierarchy) {
                return {
                    ...record,
                    dss: currentHierarchy.dss || record.dss,
                    smName: currentHierarchy.sm || record.smName
                };
            }
            return record;
        });

        let effectiveSmFilter = smFilter;
        if (currentUser.role === 'SM') effectiveSmFilter = currentUser.name;

        if (effectiveSmFilter !== 'all') actualRecords = actualRecords.filter(r => r.smName === effectiveSmFilter);
        if (dssFilter !== 'all') actualRecords = actualRecords.filter(r => r.dss === dssFilter);

        if (statusFilter === 'Đã báo cáo') return actualRecords.filter(r => r.status === 'Đã báo cáo');
        if (statusFilter === 'Pending') return actualRecords.filter(r => r.approvalStatus === 'Pending');

        const startDt = parseUtcDate(startDate);
        const endDt = parseUtcDate(endDate);
        const dayDiff = startDt && endDt ? (endDt.getTime() - startDt.getTime()) / (1000 * 3600 * 24) : -1;
        let virtualRecords: SalesRecord[] = [];

        if (startDt && endDt && dayDiff >= 0 && dayDiff <= 31) {
            const dsaUsersInScope = users.filter(u => u.role === 'DSA' && visibleIds.includes(u.dsaCode || ''));
            const existingMap = new Set(actualRecords.map(r => `${r.dsaCode}_${r.reportDate}`));
            
            const dt = new Date(startDt.getTime());
            
            while (dt <= endDt) {
                const dateStr = dt.toISOString().split('T')[0];
                dsaUsersInScope.forEach(user => {
                    const hier = hierarchyMap.get(user.dsaCode || '') || { dss: '', sm: '' };
                    let matchesFilter = true;
                    if (effectiveSmFilter !== 'all' && hier.sm !== effectiveSmFilter) matchesFilter = false;
                    if (dssFilter !== 'all' && hier.dss !== dssFilter) matchesFilter = false;

                    if (matchesFilter) {
                        const key = `${user.dsaCode}_${dateStr}`;
                        if (!existingMap.has(key)) {
                            virtualRecords.push({
                                id: `virt-${user.id}-${dateStr}`, 
                                dsaCode: user.dsaCode || '',
                                name: user.name,
                                dss: hier.dss,
                                smName: hier.sm,
                                reportDate: dateStr,
                                status: 'Chưa báo cáo',
                                approvalStatus: 'Approved',
                                directApp: 0, directLoan: 0, directAppCRC: 0, directLoanCRC: 0, 
                                directAppFEOL: 0, directLoanFEOL: 0, directVolumeFEOL: 0, 
                                directVolume: 0, directBanca: 0, directRol: '0.0%', 
                                onlineApp: 0, onlineVolume: 0, 
                                customerCare: 0, marketActivity: 0, newCtv: 0, liveSessions: 0
                            });
                        }
                    }
                });
                dt.setUTCDate(dt.getUTCDate() + 1);
            }
        }

        if (statusFilter === 'Chưa báo cáo') return virtualRecords;

        const realReports = actualRecords.filter(r => r.status === 'Đã báo cáo' || (r.status || '').startsWith('Ngày'));
        return [...realReports, ...virtualRecords];

    }, [allData, currentUser, startDate, endDate, statusFilter, smFilter, dssFilter, users, hierarchyInfo]);

    // 3. Calculate Stats
    const stats: DashboardStats = useMemo(() => {
        return filteredData.reduce((acc, curr) => ({ 
            totalRecords: acc.totalRecords + 1, 
            reportedCount: curr.status === 'Đã báo cáo' ? acc.reportedCount + 1 : acc.reportedCount, 
            totalVolume: acc.totalVolume + (curr.directVolume || 0) + (curr.directVolumeFEOL || 0), 
            totalDirectVolume: acc.totalDirectVolume + (curr.directVolume || 0), 
            // Tổng App bao gồm cả Trực tiếp và FEOL
            totalApps: acc.totalApps + (curr.directApp || 0) + (curr.directAppFEOL || 0), 
            totalLoans: acc.totalLoans + (curr.directLoan || 0), 
            totalLoanXSTU: acc.totalLoanXSTU + (curr.directLoanXSTU || 0),
            totalLoansFEOL: acc.totalLoansFEOL + (curr.directLoanFEOL || 0), 
            totalLoanCRC: acc.totalLoanCRC + (curr.directLoanCRC || 0), 
            totalBanca: acc.totalBanca + (curr.directBanca || 0) 
        }), { totalRecords: 0, reportedCount: 0, totalVolume: 0, totalDirectVolume: 0, totalApps: 0, totalLoans: 0, totalLoanXSTU: 0, totalLoansFEOL: 0, totalLoanCRC: 0, totalBanca: 0 });
    }, [filteredData]);

    const dsaInfo = useMemo(() => {
        if (currentUser?.role !== 'DSA') return null;
        const today = new Date().toISOString().split('T')[0];
        const isReportedToday = allData.some(r => r.dsaCode === currentUser.dsaCode && r.reportDate === today && r.status === 'Đã báo cáo');
        
        const volumeMap = new Map<string, number>();
        users.filter(u => u.role === 'DSA').forEach(u => u.dsaCode && volumeMap.set(u.dsaCode, 0));
        
        allData.filter(r => r.reportDate >= startDate && r.reportDate <= endDate)
               .forEach(r => {
                   if (volumeMap.has(r.dsaCode)) {
                       volumeMap.set(r.dsaCode, (volumeMap.get(r.dsaCode) || 0) + (r.directVolume || 0) + (r.directVolumeFEOL || 0));
                   }
               });
        
        const sorted = Array.from(volumeMap.entries()).sort((a, b) => b[1] - a[1]);
        const myRank = sorted.findIndex(item => item[0] === currentUser.dsaCode) + 1;
        
        return { isReportedToday, rank: myRank || sorted.length, totalDSAs: sorted.length };
    }, [currentUser, allData, startDate, endDate, users]);

    const headcount = useMemo(() => {
        if (!currentUser) return 0;
        const { visibleIds } = hierarchyInfo;
        let target = users.filter(u => u.role === 'DSA' && visibleIds.includes(u.dsaCode || ''));
        
        let effectiveSmFilter = smFilter;
        if (currentUser.role === 'SM') effectiveSmFilter = currentUser.name;

        if (effectiveSmFilter !== 'all') {
            target = target.filter(u => { 
                const p = users.find(x => x.id === u.parentId); 
                if (!p) return false; 
                if (p.role === 'SM') return p.name === effectiveSmFilter; 
                const gp = users.find(x => x.id === p.parentId); 
                return gp && gp.name === effectiveSmFilter; 
            });
        }
        if (dssFilter !== 'all') target = target.filter(u => users.find(x => x.id === u.parentId)?.name === dssFilter);
        return target.length;
    }, [users, currentUser, smFilter, dssFilter, hierarchyInfo]);

    const uniqueReportedCount = useMemo(() => new Set(filteredData.filter(r => r.status === 'Đã báo cáo').map(r => r.dsaCode)).size, [filteredData]);

    return { filteredData, stats, dsaInfo, headcount, uniqueReportedCount };
};