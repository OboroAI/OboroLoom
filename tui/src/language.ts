import { russian, onboardingRussian } from "./constants/language"

export function translate(text: string, language?: string): string {
  if (language !== "ru") return text
  const direct = russian[text] ?? onboardingRussian[text]
  if (direct) return direct
  if (text.startsWith("Playing · "))
    return `Сейчас играет · ${text.slice("Playing · ".length)}`
  const diagnostic = /^([^:]+): (.+)$/.exec(text)
  if (diagnostic && onboardingRussian[diagnostic[2]]) {
    return `${diagnostic[1]}: ${onboardingRussian[diagnostic[2]]}`
  }
  if (text.startsWith("Required field · ")) {
    const field = text.slice("Required field · ".length)
    return `${onboardingRussian["Required field"]} · ${onboardingRussian[field] ?? field}`
  }

  const count = /^(\d+) (tracks?|match(?:es)?|candidates?)(.*)$/.exec(text)
  if (count) {
    const label = count[2].startsWith("track")
      ? "Записей"
      : count[2].startsWith("match")
        ? "Найдено"
        : "Кандидатов"
    return `${label}: ${count[1]}${count[3]}`
  }

  return text
}
