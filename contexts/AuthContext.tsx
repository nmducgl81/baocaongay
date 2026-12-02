import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { MOCK_USERS } from '../services/mockData';
import { authService } from '../services/authService';
import { db, ensureAuth } from '../services/firebase';
import { collection, doc, setDoc, deleteDoc, writeBatch, onSnapshot } from 'firebase/firestore';

interface AuthContextType {
  currentUser: User | null;
  users: User[];
  login: (u: string, p: string) => Promise<boolean>;
  logout: () => void;
  addUser: (u: User | User[]) => Promise<void>;
  updateUser: (u: User) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  bulkDeleteUsers: (ids: string[]) => Promise<void>;
  updateProfile: (u: User) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const safeJsonParse = <T,>(key: string, fallback: T): T => {
    try {
        const item = localStorage.getItem(key);
        return item ? JSON.parse(item) : fallback;
    } catch (e) {
        console.warn(`Error parsing ${key} from localStorage, resetting.`, e);
        try { localStorage.removeItem(key); } catch {}
        return fallback;
    }
};

const safeSetItem = (key: string, value: unknown) => {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
        console.warn(`Unable to write ${key} to localStorage:`, e);
    }
};

const safeRemoveItem = (key: string) => {
    try {
        localStorage.removeItem(key);
    } catch {}
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Initialize State from LocalStorage SAFELY
  const [currentUser, setCurrentUser] = useState<User | null>(() => safeJsonParse<User | null>('currentUser', null));
  const currentUserRef = useRef<User | null>(currentUser);
  currentUserRef.current = currentUser;

  const [users, setUsers] = useState<User[]>(() => {
      const saved = safeJsonParse<User[]>('app_users', MOCK_USERS);
      return Array.isArray(saved) && saved.length > 0 ? saved : MOCK_USERS;
  });

  // 2. Real-time Sync with Firebase (stable mount-only subscription)
  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    const setupSync = async () => {
        if (!db) return;

        try {
            const authResult = await ensureAuth();
            if (!isMounted || !authResult.success) return;

            console.log("☁️ Context: Setting up Real-time Sync...");
            
            unsubscribe = onSnapshot(collection(db, "users"), (snapshot) => {
                if (!isMounted) return;
                const remoteUsers = snapshot.docs.map(d => ({ ...d.data(), id: d.id } as User));
                if (remoteUsers.length === 0) return; // Keep existing / fallback users if server or cache is empty
                
                setUsers(remoteUsers);

                setTimeout(() => {
                    safeSetItem('app_users', remoteUsers);
                }, 0);

                const activeUser = currentUserRef.current;
                if (activeUser) {
                    const updatedSelf = remoteUsers.find(u => u.id === activeUser.id);
                    if (updatedSelf && JSON.stringify(updatedSelf) !== JSON.stringify(activeUser)) {
                        setCurrentUser(updatedSelf);
                        setTimeout(() => {
                            safeSetItem('currentUser', updatedSelf);
                        }, 0);
                    }
                }
            }, (error) => {
                console.error("❌ Firestore Sync Error:", error);
            });
        } catch (e) {
            console.warn("AuthContext Sync Setup Error:", e);
        }
    };

    setupSync();

    return () => {
        isMounted = false;
        if (unsubscribe) unsubscribe();
    };
  }, []);

  // 3. Actions
  const login = async (username: string, password: string) => {
      const user = await authService.login(username, password, users);
      if (user) {
          setCurrentUser(user);
          safeSetItem('currentUser', user);
          return true;
      }
      return false;
  };

  const logout = () => {
      setCurrentUser(null);
      safeRemoveItem('currentUser');
  };

  const sanitize = (obj: any) => JSON.parse(JSON.stringify(obj));

  const addUser = async (u: User | User[]) => {
      const list = Array.isArray(u) ? u : [u];
      if (list.length === 0) return;
      
      // Optimistic update
      setUsers(prev => {
          const updated = [...prev];
          list.forEach(newUser => {
              if (!updated.find(existing => existing.id === newUser.id)) {
                  updated.push(newUser);
              }
          });
          safeSetItem('app_users', updated);
          return updated;
      });
      
      if (db) {
          try {
              const authRes = await ensureAuth();
              if (!authRes.success) return;
              const chunkSize = 400;
              for (let i = 0; i < list.length; i += chunkSize) {
                  const chunk = list.slice(i, i + chunkSize);
                  const batch = writeBatch(db);
                  chunk.forEach(item => batch.set(doc(db!, "users", item.id), sanitize(item)));
                  await batch.commit();
              }
          } catch(e) { console.warn("Offline Add User Error", e); }
      }
  };

  const updateUser = async (u: User) => {
      // Optimistic update
      setUsers(prev => {
          const updated = prev.map(item => item.id === u.id ? u : item);
          safeSetItem('app_users', updated);
          return updated;
      });

      if (currentUserRef.current?.id === u.id) {
          setCurrentUser(u);
          safeSetItem('currentUser', u);
      }
      if (db) {
          try {
              const authRes = await ensureAuth();
              if (!authRes.success) return;
              await setDoc(doc(db, "users", u.id), sanitize(u));
          } catch(e) { console.warn("Offline Update User Error", e); }
      }
  };

  const deleteUser = async (id: string) => {
      // Optimistic update
      setUsers(prev => {
          const updated = prev.filter(u => u.id !== id);
          safeSetItem('app_users', updated);
          return updated;
      });

      if (db) {
          try {
              const authRes = await ensureAuth();
              if (!authRes.success) return;
              await deleteDoc(doc(db, "users", id));
          } catch(e) { console.warn("Offline Delete User Error", e); }
      }
  };

  const bulkDeleteUsers = async (ids: string[]) => {
      if (ids.length === 0) return;

      // Optimistic update
      setUsers(prev => {
          const updated = prev.filter(u => !ids.includes(u.id));
          safeSetItem('app_users', updated);
          return updated;
      });

      if (db) {
          try {
              const authRes = await ensureAuth();
              if (!authRes.success) return;
              const chunkSize = 400;
              for (let i = 0; i < ids.length; i += chunkSize) {
                  const chunk = ids.slice(i, i + chunkSize);
                  const batch = writeBatch(db);
                  chunk.forEach(id => batch.delete(doc(db!, "users", id)));
                  await batch.commit();
              }
          } catch(e) { console.warn("Offline Bulk Delete Error", e); }
      }
  };

  const updateProfile = async (u: User) => {
      await updateUser(u);
  };

  return (
    <AuthContext.Provider value={{ currentUser, users, login, logout, addUser, updateUser, deleteUser, bulkDeleteUsers, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};
