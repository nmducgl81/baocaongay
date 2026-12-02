import React, { useState, useRef } from 'react';
import { User } from '../types';
import { X, Upload, Save, RefreshCw, User as UserIcon } from 'lucide-react';

interface ProfileSettingsProps {
  currentUser: User;
  onClose: () => void;
  onUpdate: (updatedUser: User) => void;
}

export const ProfileSettings: React.FC<ProfileSettingsProps> = ({ currentUser, onClose, onUpdate }) => {
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(currentUser.avatar);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (e) => {
            const img = new Image();
            img.src = e.target?.result as string;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 400; // Reduced max width
                let width = img.width;
                let height = img.height;

                if (width > MAX_WIDTH) {
                    height *= MAX_WIDTH / width;
                    width = MAX_WIDTH;
                }

                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, width, height);
                    ctx.drawImage(img, 0, 0, width, height);
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.5); // Reduced quality
                    resolve(dataUrl);
                } else {
                    reject(new Error("Canvas failed"));
                }
            };
            img.onerror = () => reject(new Error("Image load failed"));
        };
        reader.onerror = () => reject(new Error("File read failed"));
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    try {
        const compressed = await compressImage(file);
        setAvatarPreview(compressed);
    } catch (error) {
        console.error(error);
        alert("Lỗi xử lý ảnh.");
    } finally {
        setIsProcessing(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = () => {
      onUpdate({
          ...currentUser,
          avatar: avatarPreview,
      });
      onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-gray-800 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-gray-100 dark:border-gray-700 flex flex-col">
        
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-4 flex justify-between items-center text-white">
            <h3 className="font-bold text-lg flex items-center"><UserIcon className="mr-2" size={20}/> Hồ sơ cá nhân</h3>
            <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-full transition-colors"><X size={20}/></button>
        </div>

        <div className="p-6 flex flex-col items-center space-y-6">
            
            <div className="relative group">
                <div className="w-32 h-32 rounded-full border-4 border-emerald-100 dark:border-emerald-900 shadow-md overflow-hidden bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                    {isProcessing ? (
                        <RefreshCw className="animate-spin text-emerald-600" size={32} />
                    ) : avatarPreview ? (
                        <img src={avatarPreview} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                        <span className="text-4xl font-bold text-gray-300">{(currentUser.name || '?').charAt(0)}</span>
                    )}
                </div>
                
                <input 
                    ref={fileInputRef}
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={handleFileChange}
                />
                
                <button 
                    onClick={() => fileInputRef.current?.click()}
                    title="Tải ảnh lên"
                    className="absolute bottom-0 right-0 bg-emerald-600 text-white p-2.5 rounded-full shadow-lg border-2 border-white hover:bg-emerald-700 transition-transform hover:scale-110 active:scale-95"
                >
                    <Upload size={18} />
                </button>
            </div>

            <div className="w-full space-y-4">
                <div className="text-center">
                    <h2 className="text-xl font-bold text-gray-800 dark:text-white">{currentUser.name}</h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400 font-medium">{currentUser.role} | {currentUser.dsaCode || currentUser.username}</p>
                </div>
            </div>

            <button 
                onClick={handleSave}
                disabled={isProcessing}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-md flex items-center justify-center transition-all active:scale-95 disabled:opacity-50"
            >
                <Save size={18} className="mr-2" /> Lưu Thay Đổi
            </button>
        </div>
      </div>
    </div>
  );
};