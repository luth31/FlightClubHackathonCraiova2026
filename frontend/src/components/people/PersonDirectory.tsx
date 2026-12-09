import {createContext, useCallback, useContext, useEffect, useState, type ReactNode} from 'react';
import {api} from '@/services/api-client';

export interface Person {
  id: string;
  name: string;
  email: string;
  department: string;
  role: string;
  roles: string[];
  active: boolean;
  availability: string;
  job_title: string;
  manager_id?: string | null;
  manager_name?: string | null;
}

interface ProfileDirectory {
  items: Person[];
  reference_date: string;
}

const DirectoryContext = createContext<{
  data?: ProfileDirectory;
  error: boolean;
  refresh: () => void;
}>({error: false, refresh: () => {}});

// Keep one directory per signed-in workspace, shared by all person avatars.
export function PersonDirectoryProvider({revision, children}: {revision: number; children: ReactNode}) {
  const [data, setData] = useState<ProfileDirectory>();
  const [error, setError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(() => setRefreshVersion(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError(false);
    api<ProfileDirectory>('/people', {signal: controller.signal})
      .then(result => {
        if (!controller.signal.aborted) setData({items: result.items, reference_date: result.reference_date});
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [revision, refreshVersion]);

  return <DirectoryContext.Provider value={{data, error, refresh}}>{children}</DirectoryContext.Provider>;
}

export function usePersonDirectory() {
  return useContext(DirectoryContext);
}
