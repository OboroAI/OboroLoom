import type { Tab } from "../types/tui"

export const navigationKeys = [
  ["1–6", "Open tab"],
  ["Tab / ⇧Tab", "Next / previous tab"],
  ["← →", "Switch tabs"],
  ["/", "Focus search"],
  ["Esc", "Back / cancel"],
  ["?", "Keyboard shortcuts"],
  ["q / Ctrl+C", "Quit"],
] as const

export const tabKeys = {
  Discovery: [
    ["↑ ↓ / j k", "Select"], ["Enter", "Open selection"], ["PgUp/Dn", "Page"],
    ["o", "Search options"], ["x / r", "Cancel / reset search"], ["p / e", "Play / credits"],
    ["l / d / n", "Like / dislike / known"],
  ],
  Library: [
    ["↑ ↓ / j k", "Select"], ["Enter", "Track details"], ["PgUp/Dn", "Page"],
    ["p / e", "Play / credits"], ["s / f", "Similar / fragment"], ["g", "Change category"],
    ["a / i", "Add track / import folder"], ["b", "Build audio index"], ["y", "Create smart queue"],
  ],
  Memory: [
    ["↑ ↓ / j k", "Select"], ["PgUp/Dn", "Page"], ["Enter", "Replay search / play queue track"],
    ["o", "Edit search"], ["p / d", "Play / remove like"], ["y", "Play queue"],
  ],
  Model: [
    ["m / c / u", "Metadata / CLAP / Music-CLAP"], ["s / x", "MERT / MERT Mixed"],
    ["n / h", "MuQ / Hybrid"], ["d", "Search depth"], ["e", "Audio runtime"],
    ["p / v", "Download / check model"], ["t", "Russian weights"],
  ],
  Providers: [
    ["l", "Toggle ListenBrainz"], ["t", "Test ListenBrainz"], ["c", "Provider settings"],
    ["v", "Check source"],
  ],
  Settings: [
    ["c / r / d", "Connect / reload / default catalog"], ["a / i", "Add track / import folder"],
    ["m", "Demo library"], ["b", "Build audio index"], ["l", "Language"],
    ["s / x / k", "Hide seen / library / known"],
  ],
} as const satisfies Record<Tab, readonly (readonly [string, string])[]>

export const shellRussian: Record<string, string> = {
  "Open tab": "Открыть вкладку", "Next / previous tab": "Следующая / предыдущая",
  "Switch tabs": "Сменить вкладку", "Focus search": "Ввести запрос", "Back / cancel": "Назад / отменить",
  "Quit": "Выход", "Select": "Выбор", "Open selection": "Открыть выбранное", "Page": "Листать",
  "Search options": "Параметры поиска", "Cancel / reset search": "Отменить / сбросить поиск",
  "Play / credits": "Слушать / сведения", "Like / dislike / known": "Нравится / не нравится / знакомо",
  "Similar / fragment": "Похожие / фрагмент", "Change category": "Сменить категорию",
  "Add track / import folder": "Добавить трек / папку", "Create smart queue": "Собрать очередь",
  "Replay search / play queue track": "Повторить поиск / слушать трек",
  "Edit search": "Изменить запрос", "Play / remove like": "Слушать / снять оценку",
  "Metadata / CLAP / Music-CLAP": "Метаданные / CLAP / Music-CLAP", "Search depth": "Глубина поиска",
  "Download / check model": "Скачать / проверить модель", "Russian weights": "Веса переводчика",
  "Toggle ListenBrainz": "Вкл. / выкл. ListenBrainz", "Test ListenBrainz": "Проверить ListenBrainz",
  "Connect / reload / default catalog": "Подключить / обновить / сбросить каталог",
  "Hide seen / library / known": "Скрыть виденное / свои / знакомое",
  "Language": "Язык", "Navigation": "Навигация", "Keys": "Клавиши", "Next field": "Дальше",
  "Details": "Карточка", "Next": "Дальше", "Previous": "Назад", "Resize terminal": "Увеличьте терминал",
}
