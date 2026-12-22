import { ChevronLeft, ChevronRight, SlidersHorizontal, X } from 'lucide-react';
import { SectionId } from '../types/evo';
import { Dictionary } from '../data/i18n';
import { EvoBrandMark, EvoNavGlyph } from './EvoIdentity';
import { ConsoleKbd } from './ConsolePrimitives';

export type NavGroupId = 'home' | 'play' | 'manage' | 'system';

export interface NavGroupDefinition {
  id: NavGroupId;
  sections: SectionId[];
}

export const NAV_GROUPS: NavGroupDefinition[] = [
  { id: 'home', sections: ['home'] },
  { id: 'play', sections: ['library', 'pc-games', 'consoles'] },
  { id: 'manage', sections: ['emulators', 'captures', 'controller-lab'] },
  { id: 'system', sections: ['performance', 'settings'] },
];

export function findGroupForSection(section: SectionId): NavGroupId {
  return NAV_GROUPS.find((g) => g.sections.includes(section))?.id ?? 'home';
}

interface SideRailProps {
  activeSection: SectionId;
  collapsed: boolean;
  mobileOpen: boolean;
  quickMenuKey: string;
  dict: Dictionary;
  onSelectSection: (section: SectionId) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenQuickMenu: () => void;
}

function NavigationItems({
  activeSection,
  collapsed,
  dict,
  onSelectSection,
}: Pick<SideRailProps, 'activeSection' | 'collapsed' | 'dict' | 'onSelectSection'>) {
  return (
    <nav aria-label="EVO" className="no-scrollbar flex-1 space-y-5 overflow-y-auto p-3">
      {NAV_GROUPS.map((group) => (
        <div key={group.id} className="space-y-1.5">
          {!collapsed && (
            <p className="font-mono-tabular px-3 text-[10px] font-bold tracking-[0.18em] text-[#71717A] uppercase">
              {dict.sidebar.groups[group.id]}
            </p>
          )}
          <div className="space-y-1">
            {group.sections.map((section) => {
              const active = activeSection === section;
              return (
                <button
                  key={section}
                  type="button"
                  onClick={() => onSelectSection(section)}
                  aria-current={active ? 'page' : undefined}
                  title={collapsed ? dict.nav[section] : undefined}
                  className={`group relative flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-xs font-semibold transition-all duration-150 ${
                    active
                      ? 'bg-[#F5D400] text-[#050607] shadow-[0_8px_24px_rgba(245,212,0,0.22)]'
                      : 'text-[#A1A1AA] hover:bg-white/[0.05] hover:text-white'
                  } ${collapsed ? 'justify-center px-0' : ''}`}
                >
                  {active && <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-[#087EFF]" />}
                  <EvoNavGlyph section={section} active={active} className="h-5 w-5 shrink-0" />
                  {!collapsed && <span className="truncate tracking-[0.01em]">{dict.nav[section]}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function QuickMenuButton({
  collapsed,
  quickMenuKey,
  label,
  onOpenQuickMenu,
}: {
  collapsed: boolean;
  quickMenuKey: string;
  label: string;
  onOpenQuickMenu: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpenQuickMenu}
      title={label}
      aria-label={label}
      className={`flex h-11 w-full items-center justify-between rounded-xl bg-white/[0.05] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#FFE54D]/[0.1] ${
        collapsed ? 'justify-center px-0' : ''
      }`}
    >
      <span className="flex items-center gap-3">
        <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#F5D400]" aria-hidden="true" />
        {!collapsed && <span>{label}</span>}
      </span>
      {!collapsed && (
        <ConsoleKbd>{quickMenuKey === 'Backquote' ? '`' : quickMenuKey.toUpperCase()}</ConsoleKbd>
      )}
    </button>
  );
}

export function SideRail({
  activeSection,
  collapsed,
  mobileOpen,
  quickMenuKey,
  dict,
  onSelectSection,
  onToggleCollapse,
  onCloseMobile,
  onOpenQuickMenu,
}: SideRailProps) {
  return (
    <>
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[#252A30] bg-[#050607] transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-[76px]' : 'w-[248px]'
        }`}
      >
        <div className={`flex h-[76px] items-center border-b border-[#252A30] px-4 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          <button
            type="button"
            onClick={() => onSelectSection('home')}
            aria-label="EVO Console home"
            className="rounded-lg"
          >
            <EvoBrandMark compact={collapsed} showTagline={!collapsed} />
          </button>
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={dict.sidebar.collapse}
              className="rounded-lg p-2 text-[#A1A1AA] hover:bg-[#FFE54D]/[0.07] hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <NavigationItems
          activeSection={activeSection}
          collapsed={collapsed}
          dict={dict}
          onSelectSection={onSelectSection}
        />
        <div className="border-t border-[#252A30] p-3">
          {collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={dict.sidebar.expand}
              className="mb-2 flex h-10 w-full items-center justify-center rounded-xl text-[#A1A1AA] hover:bg-[#FFE54D]/[0.07] hover:text-white"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <QuickMenuButton
            collapsed={collapsed}
            quickMenuKey={quickMenuKey}
            label={dict.sidebar.quickMenu}
            onOpenQuickMenu={onOpenQuickMenu}
          />
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="EVO Navigation">
          <button
            type="button"
            aria-label={dict.modal.close}
            className="fixed inset-0 bg-black/75 backdrop-blur-md"
            onClick={onCloseMobile}
          />
          <aside className="evo-modal-enter relative z-10 m-3 flex h-[calc(100%-1.5rem)] w-[300px] max-w-[85vw] flex-col overflow-hidden rounded-3xl border border-[#252A30] bg-[#0D0F12] shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-[#252A30] px-5 py-4">
              <EvoBrandMark showTagline />
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label={dict.modal.close}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.07] text-white hover:bg-[#F5D400] hover:text-[#050607]"
              >
                <X className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </div>
            <NavigationItems
              activeSection={activeSection}
              collapsed={false}
              dict={dict}
              onSelectSection={(section) => {
                onSelectSection(section);
                onCloseMobile();
              }}
            />
            <div className="border-t border-[#252A30] p-4">
              <QuickMenuButton
                collapsed={false}
                quickMenuKey={quickMenuKey}
                label={dict.sidebar.quickMenu}
                onOpenQuickMenu={() => {
                  onCloseMobile();
                  onOpenQuickMenu();
                }}
              />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
