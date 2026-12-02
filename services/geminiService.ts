import { SalesRecord } from "../types";

export const createChatSession = async (data: SalesRecord[]) => {
  if (!process.env.API_KEY) {
    console.error("API Key is missing");
    return null;
  }

  try {
    // Dynamic import to avoid potential side-effects during initial load
    const { GoogleGenAI } = await import("@google/genai");

    // Initialization must use named apiKey parameter
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    // Create a summarized context of the data to save tokens
    const dataContext = JSON.stringify(data.map(d => ({
      name: d.name,
      role: d.dsaCode ? 'DSA' : 'Manager',
      status: d.status,
      app: d.directApp || 0,
      loan: d.directLoan || 0,
      banca: d.directBanca || 0,
      activity: {
        chamSocKhCuTrongThang: d.customerCare || 0,
        dlkMoiTrongThang: d.marketActivity || 0,
        ctvMoiTrongThang: d.newCtv || 0,
        soPhienLiveTrongThang: d.liveSessions || 0
      }
    })), null, 2);

    const systemInstruction = `
      Bạn là trợ lý ảo AI hỗ trợ đội ngũ kinh doanh (Sales Assistant).
      Bạn có quyền truy cập vào dữ liệu báo cáo bán hàng hiện tại của team.
      
      Dữ liệu hiện tại (JSON):
      ${dataContext}

      Nhiệm vụ của bạn:
      1. Trả lời các câu hỏi về doanh số, ai đang dẫn đầu, ai chưa báo cáo.
      2. Động viên nhân viên nếu doanh số thấp.
      3. Trả lời ngắn gọn, súc tích, giọng điệu chuyên nghiệp nhưng thân thiện, nhiệt huyết.
      4. Nếu được hỏi về dữ liệu không có trong JSON, hãy nói là bạn chưa có thông tin đó.
      5. Đơn vị tiền tệ là VND, hãy format số tiền cho dễ đọc (ví dụ: 10 triệu, 100k).
    `;

    // Use the correct model name for text tasks
    const chat = ai.chats.create({
      model: "gemini-3-flash-preview",
      config: {
        systemInstruction: systemInstruction,
      },
    });

    return chat;
  } catch (error) {
    console.error("Error initializing Gemini SDK:", error);
    return null;
  }
};