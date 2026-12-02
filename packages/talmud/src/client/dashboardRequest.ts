import { createContext, useContext } from 'solid-js';

type RequestReport = (path: string, init?: RequestInit) => Promise<Response>;
export const DashboardRequest = createContext<RequestReport>((path, init) => fetch(path, init));
export const useDashboardRequest = () => useContext(DashboardRequest);
