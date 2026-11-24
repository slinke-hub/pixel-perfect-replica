import { createContext,useContext } from 'react';
import type { User } from '@supabase/supabase-js';
export const AuthContext=createContext<{user:User|null}>({user:null});
export const useAccount=()=>useContext(AuthContext);
