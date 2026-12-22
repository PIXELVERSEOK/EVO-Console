import { useEffect, useState } from 'react';
import { Gamepad2, Radio, Vibrate } from 'lucide-react';
import { Dictionary } from '../data/i18n';
import { Language } from '../types/evo';
import { ConsolePageHeader } from '../components/ConsolePrimitives';

interface ControllerLabViewProps {
  language: Language;
  dict: Dictionary;
}

function readGamepads(): Gamepad[] {
  if (typeof navigator.getGamepads !== 'function') return [];
  return Array.from(navigator.getGamepads()).filter((pad): pad is Gamepad => Boolean(pad));
}

function buttonLabel(index: number, language: Language): string {
  const es = language === 'es';
  const labels = es
    ? ['A / Cruz', 'B / Círculo', 'X / Cuadrado', 'Y / Triángulo', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2', 'Ver', 'Menú', 'LS', 'RS', '↑', '↓', '←', '→', 'Guía']
    : ['A / Cross', 'B / Circle', 'X / Square', 'Y / Triangle', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Guide'];
  return labels[index] ?? `B${index}`;
}

export function ControllerLabView({ language, dict }: ControllerLabViewProps) {
  const [gamepads, setGamepads] = useState<Gamepad[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hapticMessage, setHapticMessage] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => {
      const next = readGamepads();
      setGamepads(next);
      setActiveIndex((current) => (next.some((pad) => pad.index === current) ? current : next[0]?.index ?? 0));
    };
    window.addEventListener('gamepadconnected', refresh);
    window.addEventListener('gamepaddisconnected', refresh);
    refresh();
    const timer = window.setInterval(refresh, 100);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('gamepadconnected', refresh);
      window.removeEventListener('gamepaddisconnected', refresh);
    };
  }, []);

  const pad = gamepads.find((candidate) => candidate.index === activeIndex) ?? gamepads[0];
  const vibrationActuator = pad?.vibrationActuator;
  const labels = dict.controllerLab;
  const stickGroups = pad
    ? Array.from({ length: Math.ceil(pad.axes.length / 2) }, (_, index) => ({
        index,
        x: pad.axes[index * 2] ?? 0,
        y: pad.axes[index * 2 + 1] ?? 0,
      }))
    : [];

  const testVibration = async () => {
    if (!vibrationActuator || !pad) return;
    try {
      await vibrationActuator.playEffect('dual-rumble', {
        duration: 180,
        strongMagnitude: 0.55,
        weakMagnitude: 0.35,
      });
      setHapticMessage(language === 'es' ? 'Pulso háptico enviado.' : 'Haptic pulse sent.');
    } catch {
      setHapticMessage(
        language === 'es'
          ? 'El mando rechazó la prueba de vibración.'
          : 'The controller rejected the vibration test.'
      );
    }
    window.setTimeout(() => setHapticMessage(null), 2400);
  };

  return (
    <div className="evo-view-enter">
      <div className="mx-auto max-w-[1960px] space-y-8 px-4 pt-6 pb-12 sm:px-6 lg:px-10 2xl:px-14">
        <ConsolePageHeader
          kicker="INPUT / DIAGNOSTICS"
          title={labels.title}
          subtitle={labels.subtitle}
        />

        <section className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
          <div className="evo-panel-strong rounded-[28px] p-6 sm:p-8">
            <div className="flex items-start justify-between gap-5">
              <div>
                <p className="font-mono-tabular text-[11px] font-bold tracking-[0.16em] text-[#A1A1AA]">
                  {pad ? labels.connected : labels.disconnected}
                </p>
                <h2 className="mt-3 break-words text-xl font-bold text-white">
                  {pad?.id ?? labels.noController}
                </h2>
                {pad && (
                  <p className="mt-2 text-sm text-[#A1A1AA]">
                    {pad.mapping || (language === 'es' ? 'Asignación genérica' : 'Generic mapping')}
                    {' · '}
                    {pad.buttons.length} {labels.buttons.toLowerCase()}
                    {' · '}
                    {pad.axes.length} {language === 'es' ? 'ejes' : 'axes'}
                  </p>
                )}
              </div>
              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${
                  pad ? 'bg-[#087EFF]/15 text-[#087EFF]' : 'bg-white/[0.05] text-[#71717A]'
                }`}
              >
                {pad ? <Gamepad2 className="h-7 w-7" /> : <Radio className="h-7 w-7" />}
              </div>
            </div>

            {gamepads.length > 1 && (
              <label className="mt-6 block space-y-2 text-sm">
                <span className="text-[#A1A1AA]">
                  {language === 'es' ? 'Mando activo' : 'Active controller'}
                </span>
                <select
                  value={pad?.index ?? activeIndex}
                  onChange={(event) => setActiveIndex(Number(event.target.value))}
                  className="w-full rounded-xl border border-[#252A30] bg-[#0D0F12] px-4 py-3 text-white"
                >
                  {gamepads.map((item) => (
                    <option key={item.index} value={item.index}>
                      {item.index + 1}. {item.id}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {pad && (
              <div className="mt-7 border-t border-[#252A30] pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{labels.vibration}</p>
                    <p className="mt-1 text-xs text-[#A1A1AA]">
                      {vibrationActuator ? labels.vibrationAvailable : labels.vibrationUnavailable}
                    </p>
                  </div>
                  {vibrationActuator && (
                    <button
                      type="button"
                      onClick={() => void testVibration()}
                      className="inline-flex items-center gap-2 rounded-full bg-[#F5D400] px-4 py-2.5 text-xs font-bold text-[#050607] transition-colors hover:bg-[#FFE54D]"
                    >
                      <Vibrate className="h-4 w-4" aria-hidden="true" />
                      {labels.testVibration}
                    </button>
                  )}
                </div>
                {hapticMessage && <p role="status" className="mt-3 text-xs text-[#087EFF]">{hapticMessage}</p>}
              </div>
            )}

            <p className="mt-6 rounded-xl border border-[#252A30] bg-[#0D0F12] p-4 text-xs leading-relaxed text-[#A1A1AA]">
              {labels.browserNote}
            </p>
          </div>

          <div className="space-y-5">
            <section className="evo-panel rounded-[28px] p-6 sm:p-8" aria-labelledby="controller-buttons-title">
              <div className="mb-5 flex items-center justify-between">
                <h2 id="controller-buttons-title" className="font-display text-2xl font-bold text-white">
                  {labels.buttons}
                </h2>
                <span className="font-mono-tabular text-xs text-[#A1A1AA]">
                  {pad ? `${pad.buttons.filter((button) => button.pressed).length} / ${pad.buttons.length}` : '—'}
                </span>
              </div>
              {pad ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {pad.buttons.map((button, index) => (
                    <div
                      key={index}
                      className={`rounded-xl border px-3 py-3 transition-colors ${
                        button.pressed
                          ? 'border-[#F5D400] bg-[#F5D400]/10 text-[#F5D400]'
                          : 'border-[#252A30] bg-[#0D0F12] text-[#A1A1AA]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span>{buttonLabel(index, language)}</span>
                        <span className="font-mono-tabular text-[10px]">{Math.round(button.value * 100)}%</span>
                      </div>
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-current transition-[width]"
                          style={{ width: `${Math.min(100, Math.max(0, button.value * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-[#252A30] p-8 text-center text-sm text-[#A1A1AA]">
                  {labels.noController}
                </p>
              )}
            </section>

            <section className="evo-panel rounded-[28px] p-6 sm:p-8" aria-labelledby="controller-axes-title">
              <h2 id="controller-axes-title" className="font-display mb-5 text-2xl font-bold text-white">
                {labels.axes}
              </h2>
              {stickGroups.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {stickGroups.map(({ index, x, y }) => {
                    const offCenter = Math.hypot(x, y) > 0.14;
                    return (
                      <div key={index} className="rounded-2xl border border-[#252A30] bg-[#0D0F12] p-4">
                        <div className="mb-3 flex items-center justify-between text-xs">
                          <span className="font-semibold text-white">
                            {language === 'es' ? `Stick ${index + 1}` : `Stick ${index + 1}`}
                          </span>
                          <span className="font-mono-tabular text-[#A1A1AA]">
                            X {x.toFixed(2)} · Y {y.toFixed(2)}
                          </span>
                        </div>
                        <div className="relative mx-auto aspect-square max-w-48 rounded-full border border-[#252A30] bg-[#050607]">
                          <span className="absolute top-1/2 left-0 h-px w-full bg-[#252A30]" />
                          <span className="absolute top-0 left-1/2 h-full w-px bg-[#252A30]" />
                          <span
                            className="absolute h-4 w-4 rounded-full border-2 border-[#050607] bg-[#087EFF] shadow-[0_0_0_2px_#087EFF]"
                            style={{
                              left: `${50 + x * 44}%`,
                              top: `${50 + y * 44}%`,
                              transform: 'translate(-50%, -50%)',
                            }}
                          />
                        </div>
                        <p className={`mt-3 text-[11px] ${offCenter ? 'text-[#F5D400]' : 'text-[#A1A1AA]'}`}>
                          {offCenter
                            ? language === 'es'
                              ? 'Señal fuera del centro; prueba con el stick suelto.'
                              : 'Off-center signal; check with the stick untouched.'
                            : language === 'es'
                              ? 'Señal centrada.'
                              : 'Signal centered.'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-[#A1A1AA]">
                  {language === 'es' ? 'No hay lecturas de ejes disponibles.' : 'No axis readings available.'}
                </p>
              )}
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}
