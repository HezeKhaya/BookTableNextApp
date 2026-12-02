"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { User } from "@/types/database.types";
import { getClientProfile } from "@/app/actions/auth";
import { createClient } from "@/utils/supabase/client";

export interface AuthContextType {
  user: User | null;
  role: string | null;
  loading: boolean;
  login: (id: string) => Promise<User | null>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const signingOutRef = useRef(false);

  const clearLocalSession = useCallback(() => {
    try {
      localStorage.removeItem("bt_user_id");
    } catch {
      // ignore storage errors in restricted contexts
    }
    setUser(null);
    setRole(null);
  }, []);

  const logout = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;

    try {
      clearLocalSession();
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch (error) {
      console.error("Sign out failed:", error);
    } finally {
      setLoading(false);
      signingOutRef.current = false;
      router.push("/login");
      router.refresh();
    }
  }, [clearLocalSession, router]);

  const fetchUser = useCallback(
    async (userId: string): Promise<User | null> => {
      try {
        const res = await getClientProfile(userId);

        if (res.error || !res.user) {
          console.error("Error fetching user profile:", res.error);
          setUser(null);
          setRole(null);
          return null;
        }

        setUser(res.user);
        setRole(res.roleName ?? null);
        return res.user;
      } catch (error) {
        console.error("Auth check failed:", error);
        return null;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;

    supabase.auth.getUser().then(({ data: { user: authUser } }) => {
      if (!mounted) return;

      if (authUser) {
        try {
          localStorage.setItem("bt_user_id", authUser.id);
        } catch {
          // ignore
        }
        fetchUser(authUser.id);
      } else {
        clearLocalSession();
        setLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (session?.user) {
        try {
          localStorage.setItem("bt_user_id", session.user.id);
        } catch {
          // ignore
        }
        fetchUser(session.user.id);
      } else if (event === "SIGNED_OUT") {
        clearLocalSession();
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchUser, clearLocalSession]);

  const login = useCallback(
    async (userId: string): Promise<User | null> => {
      setLoading(true);
      try {
        localStorage.setItem("bt_user_id", userId);
      } catch {
        // ignore
      }
      return await fetchUser(userId);
    },
    [fetchUser]
  );

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const supabase = createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();
    const targetId = authUser?.id ?? user?.id;
    if (!targetId) {
      clearLocalSession();
      setLoading(false);
      return null;
    }
    return await fetchUser(targetId);
  }, [user, fetchUser, clearLocalSession]);

  return (
    <AuthContext.Provider
      value={{ user, role, loading, login, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
