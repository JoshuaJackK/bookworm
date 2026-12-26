"use client";

import { LanguageSwitch } from "../Language";
import { useLanguage } from "@/lib/client/i18n";
import { CircleHelp, Settings2, X } from "lucide-react";
import { ReactNode, useState } from "react";
import { FONTS, LIGHTS, PAPERS, ROOMS, Settings } from "@/lib/client/settings";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-[#c4a362]">{title}</h3>
      {children}
    </section>
  );
}

function Chips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([k, label]) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          className={`cursor-pointer rounded-full border px-3 py-1.5 text-[13px] transition ${
            value === k ? "border-[#d8bc7a] bg-[#d8bc7a]/20 text-[#f3d99a]" : "border-white/12 hover:bg-white/8"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Slider(p: { label: string; value: number; min: number; max: number; step: number; show?: string; onChange: (v: number) => void }) {
  return (
    <label className="mt-2 block text-[13px] text-white/70">
      <span className="flex justify-between">
        {p.label}
        <span className="text-white/40">{p.show ?? p.value}</span>
      </span>
      <input type="range" min={p.min} max={p.max} step={p.step} value={p.value} onChange={(e) => p.onChange(Number(e.target.value))} />
    </label>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="mt-2 flex w-full cursor-pointer items-center justify-between py-1 text-[13px] text-white/70" onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      {label}
      <span className={`relative h-5 w-9 rounded-full transition ${on ? "bg-[#c4a362]" : "bg-white/15"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-4.5" : "left-0.5"}`} />
      </span>
    </button>
  );
}

export function TypographyControls({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr } = useLanguage();
  return (
    <>
      <Chips value={s.font} options={Object.entries(FONTS).map(([k, f]) => [k as Settings["font"], tr(f.name)])} onChange={(font) => update({ font })} />
      <Slider label={tr("Размер шрифта")} min={14} max={34} step={1} value={s.fontSize} show={`${s.fontSize} px`} onChange={(fontSize) => update({ fontSize })} />
      <Slider label={tr("Межстрочный интервал")} min={1.2} max={2.2} step={0.05} value={s.lineHeight} show={s.lineHeight.toFixed(2)} onChange={(lineHeight) => update({ lineHeight })} />
      <Slider label={tr("Ширина колонки")} min={40} max={95} step={1} value={s.measure} show={tr("{0} зн.", s.measure)} onChange={(measure) => update({ measure })} />
      <Toggle label={tr("Выравнивание по ширине")} on={s.justify} onChange={(justify) => update({ justify })} />
    </>
  );
}

export function PaperSwatches({ s, update }: { s: Settings; update: (p: Partial<Settings>) => void }) {
  const { tr } = useLanguage();
  return (
    <div className="grid grid-cols-4 gap-2">
      {Object.entries(PAPERS).map(([k, p]) => (
        <button
          key={k}
          onClick={() => update({ paper: k as Settings["paper"] })}
          className="cursor-pointer text-center text-[11px] text-white/60"
        >
          <span
            className={`mb-1 flex h-12 items-center justify-center rounded-lg border-2 font-['Old_Standard_TT'] text-lg ${s.paper === k ? "border-[#f3d99a]" : "border-transparent"}`}
            style={{ background: p.paper, color: p.ink }}
          >
            {tr("Аа")}
          </span>
          {tr(p.name)}
        </button>
      ))}
    </div>
  );
}

const GESTURES = [
  ["↔", "Свайп, клик по краю или потяните страницу за край"],
  ["◉", "Клик в центре — скрыть или показать кнопки"],
  ["⤢", "Колесо, щипок или двойной клик — приблизить"],
  ["𝐀", "Для выделения текста выберите маркер или подчёркивание на нижней панели"],
  ["✋", "Коснитесь летящей страницы — и она остановится"],
  ["⚑", "Клик по флажку сбоку — переход к закладке"],
  ["✎", "Повторный клик по инструменту — цвет и толщина"],
];

const KEYS = [
  ["← →", "Листать"],
  ["Esc", "Закрыть"],
  ["H U P G E N V", "Инструменты"],
  ["Ctrl F", "Поиск"],
  ["Ctrl Z", "Отменить; с Shift — вернуть"],
  ["B", "Закладка"],
  ["R", "Вернуться, где были"],
  ["+ − 0", "Масштаб"],
  ["T", "Режим чтения"],
  ["L", "Сменить свет"],
];

export default function SettingsPanel({
  s,
  update,
  onClose,
}: {
  s: Settings;
  update: (p: Partial<Settings>) => void;
  onClose: () => void;
}) {
  const { tr } = useLanguage();
  const [tab, setTab] = useState<"set" | "help">("set");
  return (
    <aside className="glass slidein absolute bottom-3 right-3 top-3 z-30 flex w-[min(340px,calc(100vw-24px))] flex-col rounded-3xl">
      <div className="flex items-center justify-between px-5 pt-3">
        <h2 className="text-lg font-bold">{tr("Настройки")}</h2>
        <button className="icon-btn" onClick={onClose} aria-label={tr("Закрыть")}>
          <X size={20} />
        </button>
      </div>
      <div className="mx-5 my-2 grid grid-cols-2 rounded-xl bg-white/5 p-1">
        {(["set", "help"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            aria-label={t === "set" ? tr("Параметры") : tr("Справка")}
            className={`flex cursor-pointer justify-center rounded-lg py-2 ${tab === t ? "bg-white/15" : ""}`}
          >
            {t === "set" ? <Settings2 size={18} /> : <CircleHelp size={18} />}
          </button>
        ))}
      </div>
      <div className="thin-scroll flex-1 overflow-y-auto px-5 pb-6 pt-2">
        {tab === "set" ? (
          <>
            <Section title={tr("Язык")}><LanguageSwitch /></Section>
            <Section title={tr("Освещение")}>
              <Chips value={s.light} options={Object.entries(LIGHTS).map(([k, l]) => [k as Settings["light"], tr(l.name)])} onChange={(light) => update({ light })} />
              <Slider label={tr("Яркость")} min={0.35} max={1.6} step={0.05} value={s.brightness} show={`${Math.round(s.brightness * 100)}%`} onChange={(brightness) => update({ brightness })} />
              <Slider label={tr("Теплота")} min={-1} max={1} step={0.05} value={s.warmth} show={s.warmth > 0.02 ? tr("теплее") : s.warmth < -0.02 ? tr("холоднее") : tr("нейтрально")} onChange={(warmth) => update({ warmth })} />
              <Toggle label={tr("Лампа следует за курсором")} on={s.followLamp} onChange={(followLamp) => update({ followLamp })} />
            </Section>
            <Section title={tr("Бумага")}>
              <PaperSwatches s={s} update={update} />
            </Section>
            <Section title={tr("Стол")}>
              <Chips value={s.room} options={Object.entries(ROOMS).map(([k, r]) => [k as Settings["room"], tr(r.name)])} onChange={(room) => update({ room })} />
              <Slider label={tr("Наклон книги")} min={0} max={38} step={1} value={s.tilt} show={`${s.tilt}°`} onChange={(tilt) => update({ tilt })} />
              <Slider label={tr("Скорость перелистывания")} min={0.5} max={2} step={0.1} value={s.flipSpeed} show={`×${s.flipSpeed.toFixed(1)}`} onChange={(flipSpeed) => update({ flipSpeed })} />
            </Section>
            <Section title={tr("Звук и отклик")}>
              <Toggle label={tr("Шелест страниц")} on={s.sound} onChange={(sound) => update({ sound })} />
              <Toggle label={tr("Звук инструментов")} on={s.toolSound} onChange={(toolSound) => update({ toolSound })} />
              {typeof navigator !== "undefined" && "vibrate" in navigator && navigator.maxTouchPoints > 0 && (
                <Toggle label={tr("Вибрация при касании")} on={s.haptics} onChange={(haptics) => update({ haptics })} />
              )}
              <div className="mt-2">
                <Chips
                  value={s.ambience}
                  options={[
                    ["none", tr("Тишина")],
                    ["rain", tr("Дождь")],
                    ["fire", tr("Камин")],
                  ]}
                  onChange={(ambience) => update({ ambience })}
                />
              </div>
              <Slider label={tr("Громкость")} min={0} max={1} step={0.05} value={s.volume} show={`${Math.round(s.volume * 100)}%`} onChange={(volume) => update({ volume })} />
            </Section>
            <Section title={tr("Шрифт режима чтения")}>
              <TypographyControls s={s} update={update} />
            </Section>
          </>
        ) : (
          <>
            <ul className="space-y-3">
              {GESTURES.map(([icon, text]) => (
                <li key={tr(text)} className="flex items-center gap-3 text-[13px]">
                  <span className="flex h-9 w-14 flex-none items-center justify-center rounded-md border border-white/25 text-base">{icon}</span>
                  {tr(text)}
                </li>
              ))}
            </ul>
            <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
              {KEYS.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-white/40">{k}</dt>
                  <dd>{tr(v)}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
    </aside>
  );
}
