'use client';
import {createContext,useContext,type ReactNode} from 'react';

const Member=createContext<string | undefined>(undefined);
export const useReceivedMember=()=>useContext(Member);
export default function ReceivedRegisterMember({id,children}:{id:string;children:ReactNode}) {
  return <Member.Provider value={id}>{children}</Member.Provider>;
}
