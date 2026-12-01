import { lazy, Suspense, useState, useEffect } from 'react';
import { Language, translations } from './translations';
import { User, Group } from './types';
import { supabase } from './lib/supabase';
import { fetchProfileFromApi } from './lib/authApi';
import { LoadingProvider } from './lib/LoadingContext';
import Navbar from './components/Navbar';
import LoadingBar from './components/LoadingBar';

const Splash = lazy(() => import('./components/Splash'));
const Auth = lazy(() => import('./components/Auth'));
const HomeView = lazy(() => import('./components/HomeView'));
const LibraryView = lazy(() => import('./components/LibraryView'));
const GroupsView = lazy(() => import('./components/GroupsView'));
const GCMView = lazy(() => import('./components/GCMView'));
const AdminPanelView = lazy(() => import('./components/AdminPanelView'));

function hasPasswordRecoveryRedirect() {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const queryParams = new URLSearchParams(window.location.search);
  return hashParams.get('type') === 'recovery' || queryParams.get('type') === 'recovery';
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [lang, setLang] = useState<Language>('ar');
  const [user, setUser] = useState<User | null>(null);
  const [restoredAdmin, setRestoredAdmin] = useState<User | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(hasPasswordRecoveryRedirect);
  const [groups, setGroups] = useState<Group[]>([]);
  const [currentTab, setCurrentTab] = useState('home');

  // One-step back for phone/tablet/laptop: tab changes push history so hardware back goes one tab back, not exit app - stays on same page
  const navigateTab = (tab: string) => {
    if (tab === currentTab) return;
    try { window.history.pushState({ tab }, '', `?tab=${tab}`); } catch {}
    setCurrentTab(tab);
  };

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const isAuthCallback = hasPasswordRecoveryRedirect() || searchParams.has('code');
    if (isAuthCallback) return;
    // On fresh load, ensure history has current tab so back from modal stays on same page, not home
    try { window.history.replaceState({ tab: currentTab }, '', `?tab=${currentTab}`); } catch {}
  }, []);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const tab = (e.state as any)?.tab;
      if (tab && typeof tab === 'string' && tab !== currentTab) {
        setCurrentTab(tab);
      } else if (!tab && !e.state?.modal) {
        // No tab in state and not a modal pop - stay on same page (don't go home)
        try { window.history.pushState({ tab: currentTab }, '', `?tab=${currentTab}`); } catch {}
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [currentTab]);

  const t = translations[lang];
  const screenFallback = (
    <div className="grid min-h-[55vh] place-items-center text-sm text-slate-500" role="status" aria-live="polite">
      {t.splashLoading}
    </div>
  );

  // Always start on home when site/app is closed and reopened (not last tab)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    if (hasPasswordRecoveryRedirect() || searchParams.has('code')) return;
    try { localStorage.removeItem('gcm_current_tab'); } catch {}
    // Clear any stale ?tab= query param on fresh load
    if (window.location.search.includes('tab=')) {
      try { window.history.replaceState({}, '', window.location.pathname); } catch {}
    }
  }, []);

  // Set HTML dir/lang attribute based on language
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  // On mount: check for existing Supabase session (no passwords in localStorage)
  useEffect(() => {
    const initSession = async () => {
      try {
        if (isPasswordRecovery || hasPasswordRecoveryRedirect()) {
          setIsPasswordRecovery(true);
          return;
        }
        const { data: { session } } = await supabase.auth.getSession();

        if (session?.access_token) {
          const authenticatedUser = await fetchProfileFromApi(session.access_token);

          if (authenticatedUser.status === 'approved') {
            if (authenticatedUser.role === 'admin' || authenticatedUser.role === 'super_admin') {
              // Never render an admin view from a restored AAL1 session. Auth
              // will challenge (or enroll) MFA before passing this user back.
              setRestoredAdmin(authenticatedUser);
            } else {
              setUser(authenticatedUser);
            }
          } else {
            await supabase.auth.signOut();
          }
        }
      } catch (err) {
        console.error('Session init error:', err);
        await supabase.auth.signOut();
      } finally {
        // We let the Splash component timer handle hiding the splash screen
      }
    };

    initSession();
  }, [isPasswordRecovery]);

  const handleAuthSuccess = (authenticatedUser: User) => {
    setRestoredAdmin(null);
    setUser(authenticatedUser);
    setCurrentTab('home');
  };

  const handleUserUpdate = (updatedUser: User) => {
    setUser(updatedUser);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setCurrentTab('home');
    setGroups([]);
  };

  if (showSplash) {
    return (
      <Suspense fallback={screenFallback}>
        <Splash
          lang={lang}
          setLang={setLang}
          onComplete={() => setShowSplash(false)}
        />
      </Suspense>
    );
  }

  if (isPasswordRecovery) {
    return (
      <Suspense fallback={screenFallback}>
        <Auth
          lang={lang}
          setLang={setLang}
          onAuthSuccess={handleAuthSuccess}
          passwordRecovery
          onPasswordRecoveryComplete={() => {
            setIsPasswordRecovery(false);
            setUser(null);
          }}
        />
      </Suspense>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={screenFallback}>
        <Auth lang={lang} setLang={setLang} onAuthSuccess={handleAuthSuccess} restoredUser={restoredAdmin} />
      </Suspense>
    );
  }

  return (
    <LoadingProvider>
      <div className="app-shell min-h-screen text-slate-900 flex flex-col font-sans">
        <Navbar
          currentTab={currentTab}
          setCurrentTab={navigateTab}
          lang={lang}
          setLang={setLang}
          user={user}
          onLogout={handleLogout}
        />
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-24 md:pb-12">
          <div key={currentTab} className="view-transition">
              <Suspense fallback={(
                <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3 text-sm text-slate-500" role="status" aria-live="polite">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
                  <span>{t.splashLoading}</span>
                </div>
              )}>
                {currentTab === 'home' && (
                  <HomeView lang={lang} user={user} groups={groups} setGroups={setGroups} onNavigate={navigateTab} />
                )}
                {currentTab === 'library' && <LibraryView lang={lang} user={user} />}
                {currentTab === 'groups' && (
                  <GroupsView lang={lang} user={user} groups={groups} setGroups={setGroups} onNavigate={navigateTab} />
                )}
                {currentTab === 'gcm' && (
                  <GCMView lang={lang} user={user} onUserUpdate={handleUserUpdate} />
                )}
                {currentTab === 'admin' && <AdminPanelView lang={lang} user={user} />}
              </Suspense>
          </div>
        </main>
        <LoadingBar />
        <footer className="border-t border-slate-200 bg-white py-8 pb-28 md:pb-8 text-center text-xs text-slate-500">
          <div>{t.footerCopyright}</div>
          <div className="mt-1">
            {t.footerDeveloperLabel}{' — '}
            <a href="https://afraim-porfolio.afraimfarag7.workers.dev/" target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline font-semibold">
              {t.footerDeveloperLink}
            </a>
          </div>
        </footer>
      </div>
    </LoadingProvider>
  );
}
