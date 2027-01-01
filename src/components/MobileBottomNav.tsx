import React, { useEffect } from 'react';
import { Ellipsis } from 'pulsoicon-react/icons/ellipsis';
import { FileText } from 'pulsoicon-react/icons/file-text';
import { House } from 'pulsoicon-react/icons/house';
import { Layers } from 'pulsoicon-react/icons/layers';
import { Map as MapIcon } from 'pulsoicon-react/icons/map';
import { MessageCircle } from 'pulsoicon-react/icons/message-circle';
import { Mic } from 'pulsoicon-react/icons/mic';
import { ShieldCheck } from 'pulsoicon-react/icons/shield-check';
import { SlidersHorizontal } from 'pulsoicon-react/icons/sliders-horizontal';
import { X } from 'pulsoicon-react/icons/x';
import { getPileMapUrl, openPileMapFromGas } from '../utils/gasApi';
import type { PortalLang } from '../utils/portalLang';

export interface MobileBottomNavProps {
  lang: PortalLang;
  mainTab: 'home' | 'daily' | 'blowcount' | 'schedule' | 'docs' | 'preborecalc';
  isReadOnly: boolean;
  isColleagueMode: boolean;
  fontScale: 'auto' | 'large' | 'xlarge';
  pendingColleagueCount: number;
  moreOpen: boolean;
  setMoreOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onSelectTab: (tab: 'home' | 'daily' | 'blowcount' | 'schedule' | 'docs' | 'preborecalc') => void;
  onCycleFontScale: () => void;
  onSetLang: (next: PortalLang) => void;
  onOpenColleagueInbox: () => void;
}

const FONT_SCALE_LABELS: Record<'auto' | 'large' | 'xlarge', { zh: string; en: string }> = {
  auto: { zh: '自動', en: 'Auto' },
  large: { zh: '大', en: 'Large' },
  xlarge: { zh: '特大', en: 'X-Large' },
};

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  lang,
  mainTab,
  isReadOnly,
  isColleagueMode,
  fontScale,
  pendingColleagueCount,
  moreOpen,
  setMoreOpen,
  onSelectTab,
  onCycleFontScale,
  onSetLang,
  onOpenColleagueInbox,
}) => {
  const isEn = lang === 'en';
  const mapUrl = getPileMapUrl();
  const isPrivateBuild =
    import.meta.env.VITE_READONLY_PORTAL !== '1' &&
    import.meta.env.VITE_COLLEAGUE_DRAFT !== '1';
  const showPrivateTools = isPrivateBuild && !isReadOnly && !isColleagueMode;
  const moreTabActive =
    moreOpen || mainTab === 'docs' || mainTab === 'blowcount' || mainTab === 'preborecalc';

  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreOpen, setMoreOpen]);

  const handleTabClick = (
    tab: 'home' | 'daily' | 'blowcount' | 'schedule' | 'docs' | 'preborecalc'
  ) => {
    setMoreOpen(false);
    onSelectTab(tab);
  };

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={isEn ? 'More options' : '更多選項'}>
          <button
            type="button"
            aria-label={isEn ? 'Close menu' : '關閉選單'}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 bg-[#0D253D]/45 backdrop-blur-[1px]"
          />
          <div className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-lg rounded-t-2xl border border-b-0 border-[#D2D9D4] bg-white shadow-2xl pb-safe">
            <div className="flex items-center justify-between rounded-t-2xl border-b border-[#1B3856] bg-[#0D253D] px-4 py-3 text-white">
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#08872B] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-white">
                  SITE 2
                </span>
                <span className="text-sm font-extrabold">
                  {isEn ? 'Tools & Display Settings' : '更多工具及顯示設定'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label={isEn ? 'Close' : '關閉'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white transition hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[72vh] space-y-2.5 overflow-y-auto p-3.5">
              <button
                type="button"
                onClick={() => handleTabClick('docs')}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                  mainTab === 'docs'
                    ? 'border-[#08872B] bg-[#EBF9F4] text-[#0D6731]'
                    : 'border-[#E4EBE6] bg-[#F9FBF9] text-[#1F2328] hover:border-[#0D253D]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 text-sm font-extrabold">
                  <FileText className="h-4 w-4 text-[#0D253D]" />
                  {isEn ? 'Drawings PDF' : '圖紙 PDF'}
                </span>
                <span className="rounded-md border border-[#D2D9D4] bg-white px-2 py-0.5 text-[11px] font-bold text-[#58635B]">
                  {isEn ? 'Open' : '開啟'}
                </span>
              </button>

              <button
                type="button"
                onClick={onCycleFontScale}
                className="flex w-full items-center justify-between rounded-xl border border-[#E4EBE6] bg-[#F9FBF9] px-3.5 py-2.5 text-left text-[#1F2328] transition hover:border-[#0D253D] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 text-sm font-extrabold">
                  <SlidersHorizontal className="h-4 w-4 text-[#0D253D]" />
                  {isEn ? 'Font Size' : '字體大小'}
                </span>
                <span className="rounded-md border border-[#B6D8C8] bg-[#EBF9F4] px-2.5 py-0.5 text-xs font-extrabold text-[#0D6731]">
                  {isEn ? FONT_SCALE_LABELS[fontScale].en : FONT_SCALE_LABELS[fontScale].zh}
                </span>
              </button>

              <div className="flex items-center justify-between rounded-xl border border-[#E4EBE6] bg-[#F9FBF9] px-3.5 py-2.5">
                <span className="text-sm font-extrabold text-[#1F2328]">
                  {isEn ? 'Language · 繁/EN' : '介面語言 · 繁/EN'}
                </span>
                <div
                  role="group"
                  aria-label={isEn ? 'Switch language' : '切換語言'}
                  className="inline-flex rounded-lg border border-[#D2D9D4] bg-white p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => onSetLang('zh')}
                    className={`rounded-md px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                      !isEn
                        ? 'bg-[#08872B] text-white'
                        : 'text-[#58635B] hover:text-[#1F2328]'
                    }`}
                  >
                    繁體中文
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetLang('en')}
                    className={`rounded-md px-2.5 py-1 text-xs font-extrabold transition cursor-pointer ${
                      isEn
                        ? 'bg-[#08872B] text-white'
                        : 'text-[#58635B] hover:text-[#1F2328]'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              {showPrivateTools && (
                <div className="space-y-2 border-t border-[#E4EBE6] pt-2.5">
                  <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-[#58635B]">
                    {isEn ? 'Site Engineering Tools' : '地盤專用工具'}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleTabClick('blowcount')}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                      mainTab === 'blowcount'
                        ? 'border-[#08872B] bg-[#EBF9F4] text-[#0D6731]'
                        : 'border-[#E4EBE6] bg-[#F9FBF9] text-[#1F2328] hover:border-[#0055D5]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-extrabold">
                      <Mic className="h-4 w-4 text-[#0055D5]" />
                      {isEn ? 'Blow Count' : '數錘'}
                    </span>
                    <span className="rounded-md bg-[#DEEBF4] px-2 py-0.5 text-[11px] font-bold text-[#0055D5]">
                      H04
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTabClick('preborecalc')}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                      mainTab === 'preborecalc'
                        ? 'border-[#08872B] bg-[#EBF9F4] text-[#0D6731]'
                        : 'border-[#E4EBE6] bg-[#F9FBF9] text-[#1F2328] hover:border-[#08872B]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-extrabold">
                      <SlidersHorizontal className="h-4 w-4 text-[#0D6731]" />
                      {isEn ? 'Pre-bore Calc' : '預鑽計數'}
                    </span>
                    <span className="rounded-md bg-[#EBF9F4] px-2 py-0.5 text-[11px] font-bold text-[#0D6731]">
                      14-Col
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenColleagueInbox();
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-[#E4EBE6] bg-[#F9FBF9] px-3.5 py-2.5 text-left text-[#1F2328] transition hover:border-[#0D253D] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-extrabold">
                      <ShieldCheck className="h-4 w-4 text-[#0D253D]" />
                      {isEn ? 'Submissions' : '同事投稿'}
                    </span>
                    <span
                      className={`tabular-nums rounded-full px-2 py-0.5 text-xs font-extrabold ${
                        pendingColleagueCount > 0
                          ? 'bg-[#B91C1C] text-white'
                          : 'border border-[#D2D9D4] bg-white text-[#58635B]'
                      }`}
                    >
                      {pendingColleagueCount}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label={isEn ? 'Mobile navigation' : '手機底部導覽列'}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#D2D9D4] bg-white/95 pb-safe backdrop-blur lg:hidden"
      >
        <div className="grid w-full grid-cols-5 items-stretch">
          <button
            type="button"
            onClick={() => handleTabClick('home')}
            className={`min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
              mainTab === 'home' && !moreOpen
                ? 'text-[#08872B]'
                : 'text-[#58635B] hover:text-[#1F2328]'
            }`}
          >
            <House className="h-4 w-4 shrink-0" />
            <span className="max-w-full truncate leading-none">
              {isEn ? 'Home' : '主頁'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabClick('daily')}
            className={`min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
              mainTab === 'daily' && !moreOpen
                ? 'text-[#08872B]'
                : 'text-[#58635B] hover:text-[#1F2328]'
            }`}
          >
            <MessageCircle className="h-4 w-4 shrink-0" />
            <span className="max-w-full truncate leading-none">
              {isEn ? 'Daily' : '日報'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabClick('schedule')}
            className={`min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
              mainTab === 'schedule' && !moreOpen
                ? 'text-[#08872B]'
                : 'text-[#58635B] hover:text-[#1F2328]'
            }`}
          >
            <Layers className="h-4 w-4 shrink-0" />
            <span className="max-w-full truncate leading-none">
              {isEn ? 'Schedules' : '總表'}
            </span>
          </button>

          <a
            href={mapUrl}
            onClick={(e) => {
              setMoreOpen(false);
              openPileMapFromGas(e);
            }}
            className="min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] font-bold whitespace-nowrap text-[#0055D5] transition hover:text-[#0D253D]"
          >
            <MapIcon className="h-4 w-4 shrink-0" />
            <span className="max-w-full truncate leading-none">
              {isEn ? 'Map' : '地圖'}
            </span>
          </a>

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
              moreTabActive
                ? 'text-[#08872B]'
                : 'text-[#58635B] hover:text-[#1F2328]'
            }`}
          >
            <span className="relative inline-flex">
              <Ellipsis className="h-4 w-4 shrink-0" />
              {showPrivateTools && pendingColleagueCount > 0 && (
                <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-[#B91C1C]" />
              )}
            </span>
            <span className="max-w-full truncate leading-none">
              {isEn ? 'More' : '更多'}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};

export default MobileBottomNav;
