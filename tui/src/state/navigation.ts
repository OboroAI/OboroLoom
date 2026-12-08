import type { ScrollBoxRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createSignal } from "solid-js"
import {
  navigationGroups,
  navigationLayout,
  navigationSymbols,
  navigationTabs,
} from "../constants/navigation"
import type { NavigationOptions } from "../types/navigation"
import type { Tab } from "../types/tui"

export function createNavigationState(options: NavigationOptions) {
  const size = useTerminalDimensions()
  const [collapsed, setCollapsed] = createSignal(false)
  const [menuOpen, setMenuOpen] = createSignal(false)
  const [highlighted, setHighlighted] = createSignal<Tab>(options.tab())
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const width = () => size().width
  const height = () => size().height
  const canDock = () =>
    width() >= navigationLayout.expandedWidth &&
    height() >= navigationLayout.expandedHeight
  const docked = () => canDock() && !collapsed()
  const chromeHeight = () =>
    height() >= navigationLayout.separatorHeight ? 2 : 1
  const footerHeight = () => chromeHeight() + options.extraFooterRows()
  const contentHeight = () => height() - chromeHeight() - footerHeight()

  createEffect(() => setHighlighted(options.tab()))

  createEffect(() => {
    if (docked() || options.blocked()) setMenuOpen(false)
  })

  function revealSelection() {
    scroll()?.scrollChildIntoView(
      `navigation-${menuOpen() ? highlighted() : options.tab()}`,
      { align: "nearest" },
    )
  }

  createEffect(revealSelection)

  function openMenu() {
    if (options.blocked()) return

    options.leaveInput()
    setHighlighted(options.tab())
    setMenuOpen(true)
  }

  function toggle() {
    if (options.blocked()) return

    if (canDock()) {
      setMenuOpen(false)
      setCollapsed((value) => !value)
    } else if (menuOpen()) setMenuOpen(false)
    else openMenu()
  }

  function selectTab(tab: Tab) {
    if (options.blocked()) return

    options.navigate(tab)
    setMenuOpen(false)
  }

  function move(offset: number) {
    const index = navigationTabs.indexOf(highlighted())

    setHighlighted(
      navigationTabs[
        (index + offset + navigationTabs.length) % navigationTabs.length
      ],
    )
  }

  function switchGroup() {
    const group = navigationGroups.find(
      (group) => !group.tabs.some((tab) => tab === highlighted()),
    )!

    setHighlighted(group.tabs[0])
  }

  return {
    width,
    height,
    docked,
    menuOpen,
    highlighted,
    toggle,
    selectTab,
    setScroll,
    revealSelection,
    blocked: options.blocked,
    toggleSymbol: () =>
      docked() || menuOpen()
        ? navigationSymbols.collapse
        : navigationSymbols.expand,
    openMenu,
    closeMenu: () => setMenuOpen(false),
    move,
    switchGroup,
    confirm: () => selectTab(highlighted()),
    chromeHeight,
    footerHeight,
    contentWidth: () => width() - (docked() ? navigationLayout.panelWidth : 0),
    contentHeight,
    menuWidth: () => Math.min(navigationLayout.panelWidth, width()),
    menuHeight: () => Math.min(navigationLayout.menuHeight, contentHeight()),
  }
}
