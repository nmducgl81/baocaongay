export type Role = 'DSA' | 'DSS' | 'SM' | 'RSM' | 'ADMIN';

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  parentId?: string; // ID of the manager
  dsaCode?: string; // Only for DSA
  avatar?: string; // Base64 string of the user's portrait
  phoneNumber?: string; // New: Phone number for contact
}

export interface SalesRecord {
  id: string;
  // Green Section: Basic Info
  dsaCode: string;
  name: string;
  dss: string;
  smName: string;
  reportDate: string; // YYYY-MM-DD
  status: 'Đã báo cáo' | 'Chưa báo cáo';
  approvalStatus: 'Approved' | 'Pending' | 'Rejected'; // New field for approval workflow
  proofImage?: string; // Base64 string of the uploaded image
  appSur?: number; // Legacy field (hidden from UI)

  // Red Section: Direct Sales
  directApp: number; // APP
  directLoan: number; // LOAN
  directLoanXSTU?: number; // Legacy field (hidden from UI)
  directAppCRC: number; // Credit Card App
  directLoanCRC: number; // Credit Card Loan (Issued)
  directVolume: number; // Legacy field (hidden from table/form, kept for KPI compatibility)
  directBanca: number;
  directRol: string; // e.g., "0.0%"
  
  // Purple Section: FEOL Sales
  directAppFEOL: number;
  directLoanFEOL: number;
  directVolumeFEOL: number;

  // Blue Section: Online Sales
  onlineApp: number;
  onlineVolume: number;

  // Orange Section: Activity (4 active monthly columns)
  customerCare: number; // CHĂM SÓC KH CŨ TRONG THÁNG
  marketActivity: number; // ĐLK MỚI TRONG THÁNG
  newCtv: number; // CTV MỚI TRONG THÁNG
  liveSessions?: number; // SỐ PHIÊN LIVE TRONG THÁNG

  // Legacy optional activity fields kept for Firestore backward compatibility
  postSocial?: number;
  ctvCare?: number;
  adsCost?: number;
  videoPosts?: number;
  communityMembers?: number;
}

export interface DashboardStats {
  totalRecords: number;
  reportedCount: number;
  totalVolume: number;
  totalDirectVolume: number; // Only Direct Volume (Cash)
  totalApps: number;
  totalLoans: number; // Total Cash Loans
  totalLoanXSTU: number; // New: Total XSTU Loans
  totalLoansFEOL: number; // New: Total FEOL Loans for Case Size
  totalLoanCRC: number; 
  totalBanca: number;
}

export interface KnowledgeArticle {
  id: string;
  title: string;
  content: string; // HTML or Markdown text
  image?: string; // Base64 compressed image
  author: string;
  date: string;
  role: Role; // Role required to see/edit (usually all see, manager edit)
}

export type ViewMode = 'table' | 'chart';
export type AppScreen = 'dashboard' | 'detail' | 'admin' | 'calculator' | 'knowledge' | 'data';