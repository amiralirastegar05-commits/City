import { useCallback, useEffect, useRef, useState } from 'react';
import { Footprints, X } from 'lucide-react';
import { BankModal } from './components/BankModal';
import { BoundaryEditor } from './components/BoundaryEditor';
import { BuildMenu } from './components/BuildMenu';
import { CityNameModal } from './components/CityNameModal';
import { CitySelectionOverlay } from './components/CitySelectionOverlay';
import { GuideModal } from './components/GuideModal';
import { InspectorPanel } from './components/InspectorPanel';
import { SettingsModal } from './components/SettingsModal';
import { TopHud } from './components/TopHud';
import { CityEngine } from './game/CityEngine';
import { generateAllPreviews } from './game/previews';
import { sound } from './game/sound';
import { loadSettings, saveSettings } from './game/storage';
import {
  ActivePlacement,
  FloatingPopup,
  GameSettings,
  HudSnapshot,
  ToastMessage,
} from './game/types';

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CityEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [snap, setSnap] = useState<HudSnapshot | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [activePlacement, setActivePlacement] = useState<ActivePlacement | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [suggestCrosswalk, setSuggestCrosswalk] = useState(false);

  const [bankOpen, setBankOpen] = useState(false);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const pushToast = useCallback((toast: ToastMessage) => {
    setToasts((prev) => [...prev.slice(-2), toast]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toast.id));
    }, 3400);
  }, []);

  const pushPopup = useCallback((popup: FloatingPopup) => {
    setPopups((prev) => [...prev.slice(-14), popup]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== popup.id));
    }, 1700);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const initialSettings = loadSettings();
    const engine = new CityEngine(el, initialSettings, {
      onSnapshot: (next) => setSnap(next),
      onToast: pushToast,
      onPopup: pushPopup,
      onSpeedBumpPlaced: () => {
        setSuggestCrosswalk(true);
      },
      onOpenBank: () => setBankOpen(true),
      onPlacementCleared: () => setActivePlacement(null),
    });
    engineRef.current = engine;

    // Generate crisp real 3D thumbnails for every construction card right after first paint
    const previewTimer = window.setTimeout(() => {
      const rendered = generateAllPreviews();
      setPreviews(rendered);
    }, 120);

    return () => {
      window.clearTimeout(previewTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, [pushPopup, pushToast]);

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  };

  const handleToggleMute = () => {
    const next = { ...settings, muted: !settings.muted };
    handleUpdateSettings(next);
    if (!next.muted) sound.click();
  };

  const handleStartPlacement = (category: ActivePlacement['category'], kind: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    sound.click();
    eng.startPlacement(category, kind);
    setActivePlacement(eng.getActivePlacement() ? { ...eng.getActivePlacement()! } : null);
    if (kind === 'crosswalk') setSuggestCrosswalk(false);
  };

  const handleRotate = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.rotatePlacement();
    setActivePlacement(eng.getActivePlacement() ? { ...eng.getActivePlacement()! } : null);
  };

  const handleCancelPlacement = () => {
    engineRef.current?.clearPlacement(true);
    setActivePlacement(null);
  };

  const handleConfirmBoundaryClick = () => {
    if (!snap?.boundaryDraft?.isValid) return;
    sound.click();
    setNameModalOpen(true);
  };

  const handleSaveCityName = (cityName: string) => {
    const ok = engineRef.current?.confirmBoundaryWithName(cityName);
    if (ok) {
      setNameModalOpen(false);
    }
  };

  const handleSaveNow = () => {
    const ok = engineRef.current?.persistPlayerCity();
    if (ok) {
      sound.confirm();
      pushToast({ id: `sv_${Date.now()}`, text: 'شهر با موفقیت ذخیره شد.', tone: 'success' });
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950" dir="rtl">
      {/* Live 3D Three.js Canvas */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* Subtle Floating 3D-Projected Economy Popups */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {popups.map((p) => (
          <div
            key={p.id}
            style={{ left: `${p.x}px`, top: `${p.y}px` }}
            className={`fixed az-float-popup text-sm sm:text-base font-extrabold drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] ${
              p.tone === 'gain'
                ? 'text-emerald-300'
                : p.tone === 'spend'
                  ? 'text-amber-300'
                  : 'text-sky-200'
            }`}
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* Mode 1: City Selection Overlay */}
      {snap && snap.mode === 'select' && (
        <CitySelectionOverlay
          snap={snap}
          muted={settings.muted}
          onEnterPlayer={() => {
            setSuggestCrosswalk(false);
            engineRef.current?.enterPlayerCity();
          }}
          onEnterSample={() => {
            setSuggestCrosswalk(false);
            engineRef.current?.enterSampleCity();
          }}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenGuide={() => setGuideOpen(true)}
        />
      )}

      {/* Mode 2 & 3: Play (Editable) or Sample (Read-Only) */}
      {snap && (snap.mode === 'play' || snap.mode === 'sample') && (
        <>
          <TopHud
            snap={snap}
            muted={settings.muted}
            onBackToSelect={() => {
              setBankOpen(false);
              setNameModalOpen(false);
              setSuggestCrosswalk(false);
              setActivePlacement(null);
              engineRef.current?.enterSelectionMode(true);
            }}
            onSwitchToPlayer={() => {
              setSuggestCrosswalk(false);
              engineRef.current?.enterPlayerCity();
            }}
            onSetTimeScale={(sc) => {
              sound.click();
              engineRef.current?.setTimeScale(sc);
            }}
            onToggleMute={handleToggleMute}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenGuide={() => setGuideOpen(true)}
            onFocusCenter={() => engineRef.current?.focusCameraCenter()}
          />

          {/* Selected Building / Road / Prop Inspector */}
          {snap.selected && !snap.boundaryDraft && !activePlacement && (
            <InspectorPanel
              info={snap.selected}
              isSample={snap.mode === 'sample'}
              onClose={() => engineRef.current?.clearSelection()}
              onDemolish={() => engineRef.current?.demolishSelected()}
              onOpenBank={() => {
                if (snap.mode === 'play') {
                  sound.click();
                  setBankOpen(true);
                }
              }}
            />
          )}

          {/* Post-Speed-Bump Suggestion: «خط عابر پیاده» */}
          {snap.mode === 'play' && suggestCrosswalk && !snap.boundaryDraft && (
            <div className="pointer-events-auto fixed right-3 bottom-28 sm:bottom-32 sm:right-4 z-30 az-glass az-enter border-sky-400/50 rounded-2xl p-3 max-w-xs space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                  <Footprints className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>پیشنهاد تکمیلی: خط عابر پیاده</span>
                </div>
                <button
                  onClick={() => setSuggestCrosswalk(false)}
                  className="text-slate-400 hover:text-white"
                  aria-label="بستن پیشنهاد"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                پس از قرار دادن سرعت‌گیر، می‌توانید برای عبور ایمن شهروندان یک «خط عابر پیاده» رایگان در نزدیکی آن قرار دهید.
              </p>
              <button
                onClick={() => handleStartPlacement('road_object', 'crosswalk')}
                className="w-full bg-sky-400 hover:bg-sky-300 text-slate-950 font-extrabold py-1.5 rounded-xl text-xs transition"
              >
                قرار دادن خط عابر پیاده (رایگان)
              </button>
            </div>
          )}

          {/* Construction Dock & Tray (strictly hidden in Sample City & Boundary Editor) */}
          {snap.mode === 'play' && !snap.boundaryDraft && (
            <BuildMenu
              snap={snap}
              previews={previews}
              activePlacement={activePlacement}
              onStartPlacement={handleStartPlacement}
              onRotate={handleRotate}
              onCancelPlacement={handleCancelPlacement}
              onConfirmTouch={() => engineRef.current?.confirmTouchPlacement()}
              onStartBoundary={() => {
                sound.click();
                setSuggestCrosswalk(false);
                engineRef.current?.startBoundaryEditor();
              }}
              onOpenBank={() => engineRef.current?.openBankIfExists()}
            />
          )}

          {/* City Boundary Editor Overlay */}
          {snap.mode === 'play' && snap.boundaryDraft && (
            <BoundaryEditor
              draft={snap.boundaryDraft}
              onUpdate={(patch) => engineRef.current?.updateBoundaryDraft(patch)}
              onUndoPoint={() => engineRef.current?.undoCustomBoundaryPoint()}
              onClearPoints={() => engineRef.current?.clearCustomBoundaryPoints()}
              onConfirm={handleConfirmBoundaryClick}
              onCancel={() => {
                sound.click();
                engineRef.current?.cancelBoundaryEditor();
              }}
            />
          )}
        </>
      )}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed top-20 sm:top-20 inset-x-0 z-40 flex flex-col items-center gap-1.5 px-3">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`az-glass az-enter rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold max-w-md text-center border ${
                t.tone === 'success'
                  ? 'border-emerald-400/55 text-emerald-100'
                  : t.tone === 'error'
                    ? 'border-rose-500/60 text-rose-100'
                    : t.tone === 'warning'
                      ? 'border-amber-400/55 text-amber-100'
                      : 'border-sky-400/40 text-slate-100'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {bankOpen && snap && snap.mode === 'play' && (
        <BankModal
          coins={snap.coins}
          stats={snap.bankStats}
          onChargeSpin={() => engineRef.current?.chargeSlotSpin() ?? false}
          onAwardWin={() => engineRef.current?.awardSlotWin()}
          onClose={() => setBankOpen(false)}
        />
      )}

      {nameModalOpen && snap && (
        <CityNameModal
          initialName={snap.cityName}
          onConfirm={handleSaveCityName}
          onClose={() => setNameModalOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          canSave={snap?.mode === 'play'}
          onChange={handleUpdateSettings}
          onSaveNow={handleSaveNow}
          onResetCity={() => engineRef.current?.resetPlayerCity()}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {guideOpen && <GuideModal onClose={() => setGuideOpen(false)} />}
    </div>
  );
}

export default App;
