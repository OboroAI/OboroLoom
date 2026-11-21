import { russian, onboardingRussian, countLabels } from "./constants/language"
import { shellRussian } from "./constants/shortcuts"
import { setupCopy } from "./constants/setup-copy"
import { searchRussian } from "./constants/search-language"
import { memoryCopy } from "./constants/memory-copy"

const labels = { ...russian, ...onboardingRussian, ...shellRussian, ...setupCopy, ...searchRussian, ...memoryCopy }

export function translate(text: string, language?: string): string {
  if (language !== "ru") return text
  const direct = labels[text]
  if (direct) return direct
  const connection = /^Connected · (\d+) sample match(?:es)?$/.exec(text)
  if (connection) return `Подключено · найдено ${connection[1]}`
  const testing = /^Testing (.+)…$/.exec(text)
  if (testing) return `Проверка ${testing[1]}…`
  const weights = /^(.+) weights ready$/.exec(text)
  if (weights) return `Веса готовы · ${weights[1]}`
  const count = /^(\d+) (track|match|candidate|album|artist)(?:es|s)?\b(.*)$/.exec(text)
  if (count) return `${countLabels[count[2]]}: ${count[1]}${count[3]}`
  return text
}
