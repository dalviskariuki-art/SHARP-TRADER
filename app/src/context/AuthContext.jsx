import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isConfigured, supabase } from '../lib/supabase';
import { deviceLabel, getDeviceId } from '../lib/device';

// Only this account gets the admin panel. The database enforces the same rule
// in public.is_admin(); changing this constant alone grants nothing.
export const ADMIN_EMAIL = 'dalviskariuki@gmail.com';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [device, setDevice] = useState(null);
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    if (!isConfigured) {
      setLoading(false);
      return undefined;
    }
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session ?? null);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next ?? null);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const loadProfileAndDevice = useCallback(async (user) => {
    if (!user) {
      setProfile(null);
      setDevice(null);
      return;
    }
    setProfileError('');

    const { data: prof, error: profErr } = await supabase
      .from('profiles')
      .select('id, email, full_name, created_at')
      .eq('id', user.id)
      .maybeSingle();
    if (profErr) {
      setProfileError(
        `Could not read your profile (${profErr.message}). Has supabase/migrations/001_init.sql been applied to this project?`,
      );
      return;
    }
    if (!prof) {
      setProfileError('No profile found for this account. Apply supabase/migrations/001_init.sql, then sign out and in again.');
      return;
    }
    setProfile(prof);

    const deviceId = getDeviceId();
    const findDevice = () =>
      supabase
        .from('devices')
        .select('*')
        .eq('user_id', user.id)
        .eq('device_id', deviceId)
        .limit(1)
        .then(({ data, error }) => ({ row: data && data.length ? data[0] : null, error }));

    let { row, error: findErr } = await findDevice();
    if (findErr) {
      setProfileError(findErr.message);
      return;
    }
    if (!row) {
      const { data: inserted, error: insErr } = await supabase
        .from('devices')
        .insert({ user_id: user.id, device_id: deviceId, label: deviceLabel() })
        .select('*')
        .single();
      if (insErr) {
        // Another tab may have inserted it at the same moment — read it back.
        const retry = await findDevice();
        if (retry.row) {
          row = retry.row;
        } else {
          setProfileError(insErr.message);
          return;
        }
      } else {
        row = inserted;
      }
    }
    setDevice(row);
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setProfile(null);
      setDevice(null);
      setProfileError('');
      return;
    }
    loadProfileAndDevice(session.user);
  }, [session?.user?.id, loadProfileAndDevice]);

  const refreshDevice = useCallback(async () => {
    const user = session?.user;
    if (!user) return;
    const { data, error } = await supabase
      .from('devices')
      .select('*')
      .eq('user_id', user.id)
      .eq('device_id', getDeviceId())
      .limit(1);
    if (!error && data && data[0]) setDevice(data[0]);
  }, [session]);

  const refreshProfile = useCallback(async () => {
    if (session?.user) await loadProfileAndDevice(session.user);
  }, [session, loadProfileAndDevice]);

  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (email, password, fullName) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName || '' } },
    });
    if (error) throw error;
    return data;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const value = useMemo(
    () => ({
      configured: isConfigured,
      loading,
      session,
      profile,
      device,
      profileError,
      isAdmin: (profile?.email || '').toLowerCase() === ADMIN_EMAIL,
      adminEmail: ADMIN_EMAIL,
      refreshDevice,
      refreshProfile,
      signIn,
      signUp,
      signOut,
    }),
    [loading, session, profile, device, profileError, refreshDevice, refreshProfile, signIn, signUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
